import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';

const STRIPE_API = 'https://api.stripe.com/v1';

export default async function (req) {
  try {
    const sig = req.headers.get('stripe-signature');
    const rawBody = await req.text();

    // --- Webhook Stripe (POST signé, sans champ action) ---
    if (sig) {
      const whSecret = secrets.get('STRIPE_WEBHOOK_SECRET');
      if (!whSecret) return Response.json({ error: 'webhook secret manquant' }, { status: 503 });
      const event = await verifyStripeEvent(rawBody, sig, whSecret);
      if (!event) return Response.json({ error: 'signature invalide' }, { status: 400 });

      const base44 = createClientFromRequest(req);
      const svc = base44.asServiceRole;
      await handleStripeEvent(svc, event);
      return Response.json({ received: true });
    }

    // --- Actions API (JSON) ---
    const body = JSON.parse(rawBody || '{}');
    const action = body.action;
    const key = secrets.get('STRIPE_SECRET_KEY');

    if (action === 'create_session' || action === 'public_create_session') {
      const base44 = createClientFromRequest(req);
      const svc = base44.asServiceRole;

      let ins;
      if (action === 'public_create_session') {
        // Paiement public : on valide par référence + email (pas d'auth requis)
        if (!body.reference || !body.email) {
          return Response.json({ error: 'Référence et email requis' }, { status: 400 });
        }
        const list = await svc.entities.Inscription.filter(
          { reference: body.reference, email: body.email }, '-created_date', 1
        );
        ins = list[0];
        if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      } else {
        const user = await base44.auth.me();
        if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        if (!body.inscriptionId) return Response.json({ error: 'inscriptionId requis' }, { status: 400 });
        ins = await svc.entities.Inscription.get(body.inscriptionId);
      }
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      if (!key) return Response.json({ error: 'Stripe non configuré (clé serveur manquante).' }, { status: 503 });

      const remaining = Math.max(0, Number(ins.contract_amount || 0) - Number(ins.amount_paid || 0));
      const amount = Math.round(remaining * 100);
      if (amount <= 0) return Response.json({ error: 'Solde déjà réglé' }, { status: 400 });

      const origin = req.headers.get('origin') || req.headers.get('referer') || 'https://elan-training-hub.base44.app';
      const label = ins.reference ? `Inscription ${ins.reference}` : 'Inscription formation';
      const params = new URLSearchParams();
      params.append('mode', 'payment');
      params.append('client_reference_id', ins.id);
      params.append('metadata[inscription_id]', ins.id);
      params.append('metadata[reference]', ins.reference || '');
      params.append('line_items[0][quantity]', '1');
      params.append('line_items[0][price_data][currency]', 'eur');
      params.append('line_items[0][price_data][unit_amount]', String(amount));
      params.append('line_items[0][price_data][product_data][name]', label);
      params.append('success_url', `${origin}/paiement/retour?success=true&ins=${ins.id}`);
      params.append('cancel_url', `${origin}/paiement/retour?cancelled=true&ins=${ins.id}`);

      const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = await res.json();
      if (!res.ok) return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });

      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 50);
      const nextNum = (attempts.length || 0) + 1;
      await svc.entities.PaymentAttempt.create({
        inscription_id: ins.id,
        attempt_number: nextNum,
        mode: key.startsWith('sk_live') ? 'live' : 'test',
        amount: remaining,
        currency: 'eur',
        idempotency_key: `cs_${data.id}`,
        stripe_session_id: data.id,
        status: 'created',
      });

      return Response.json({ url: data.url, sessionId: data.id });
    }

    if (action === 'status') {
      const base44 = createClientFromRequest(req);
      const user = await base44.auth.me();
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: body.inscriptionId }, '-created_date', 10
      );
      return Response.json({ attempts });
    }

    if (action === 'public_status') {
      const base44 = createClientFromRequest(req);
      if (!body.reference || !body.email) return Response.json({ error: 'Référence et email requis' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Inscription.filter(
        { reference: body.reference, email: body.email }, '-created_date', 1
      );
      const ins = list[0];
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: ins.id }, '-created_date', 10
      );
      return Response.json({ attempts, amount_paid: ins.amount_paid, contract_amount: ins.contract_amount });
    }

    return Response.json({ error: 'action inconnue' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

async function verifyStripeEvent(rawBody, sig, secret) {
  const parts = sig.split(',').reduce((acc, p) => {
    const idx = p.indexOf('=');
    if (idx > 0) acc[p.slice(0, idx)] = p.slice(idx + 1);
    return acc;
  }, {});
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return null;
  const signed = `${t}.${rawBody}`;
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(signed));
  const computed = [...new Uint8Array(sigBytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (computed !== v1) return null;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return null;
  try { return JSON.parse(rawBody); } catch { return null; }
}

async function handleStripeEvent(svc, event) {
  const obj = event.data.object;

  if (event.type === 'checkout.session.completed') {
    const insId = obj.client_reference_id || obj.metadata?.inscription_id;
    if (!insId) return;

    const attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_session_id: obj.id }, '-created_date', 10
    );
    const attempt = attempts[0];
    if (!attempt) return;
    if (attempt.status === 'succeeded') return;
    if (obj.payment_status !== 'paid') return;

    const expectedCents = Math.round(Number(attempt.amount) * 100);
    const receivedCents = Number(obj.amount_total || obj.amount_received || 0);
    if (receivedCents !== expectedCents) {
      console.log(`[stripePayment] Amount mismatch: expected ${expectedCents}c, got ${receivedCents}c`);
      return;
    }
    if (obj.currency && attempt.currency && String(obj.currency).toLowerCase() !== String(attempt.currency).toLowerCase()) return;

    await svc.entities.PaymentAttempt.update(attempt.id, {
      status: 'succeeded',
      stripe_payment_intent: obj.payment_intent || '',
    });

    const ins = await svc.entities.Inscription.get(insId);
    if (ins) {
      const newPaid = Math.min(Number(ins.contract_amount || 0), Number(ins.amount_paid || 0) + Number(attempt.amount));
      await svc.entities.Inscription.update(insId, { amount_paid: newPaid });
    }

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'payment.succeeded',
      resource: `inscription:${insId}`, result: 'ok',
      context: `amount=${attempt.amount}, attempt=${attempt.id}, event=${event.id}`,
    });
    return;
  }

  if (event.type === 'payment_intent.succeeded') {
    const insId = obj.metadata?.inscription_id;
    if (!insId) return;

    let attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_payment_intent: obj.id }, '-created_date', 10
    );
    let attempt = attempts[0];

    if (!attempt) {
      const allAttempts = await svc.entities.PaymentAttempt.filter(
        { inscription_id: insId }, '-created_date', 50
      );
      const receivedCents = Number(obj.amount_received || 0);
      attempt = allAttempts.find(a =>
        a.status !== 'succeeded' && a.status !== 'failed' &&
        Math.round(Number(a.amount) * 100) === receivedCents
      );
    }

    if (!attempt) return;
    if (attempt.status === 'succeeded') return;

    const expectedCents = Math.round(Number(attempt.amount) * 100);
    const receivedCents = Number(obj.amount_received || 0);
    if (receivedCents !== expectedCents) return;

    await svc.entities.PaymentAttempt.update(attempt.id, {
      status: 'succeeded',
      stripe_payment_intent: obj.id,
    });

    const ins = await svc.entities.Inscription.get(insId);
    if (ins) {
      const newPaid = Math.min(Number(ins.contract_amount || 0), Number(ins.amount_paid || 0) + Number(attempt.amount));
      await svc.entities.Inscription.update(insId, { amount_paid: newPaid });
    }

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'payment.succeeded',
      resource: `inscription:${insId}`, result: 'ok',
      context: `amount=${attempt.amount}, attempt=${attempt.id}, pi=${obj.id}, event=${event.id}`,
    });
    return;
  }

  if (event.type === 'checkout.session.expired') {
    const attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_session_id: obj.id, status: 'created' }, '-created_date', 10
    );
    for (const a of attempts) {
      await svc.entities.PaymentAttempt.update(a.id, { status: 'expired' });
    }
    return;
  }

  if (event.type === 'payment_intent.payment_failed') {
    let attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_payment_intent: obj.id }, '-created_date', 10
    );
    if (!attempts.length) {
      const insId = obj.metadata?.inscription_id;
      if (insId) {
        attempts = await svc.entities.PaymentAttempt.filter(
          { inscription_id: insId, status: 'created' }, '-created_date', 10
        );
      }
    }
    for (const a of attempts) {
      if (a.status !== 'succeeded') {
        await svc.entities.PaymentAttempt.update(a.id, { status: 'failed' });
      }
    }
    return;
  }
}