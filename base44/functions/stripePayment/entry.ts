import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';

const STRIPE_API = 'https://api.stripe.com/v1';

function splitAmount(totalCents, count) {
  count = count || 3;
  const base = Math.floor(totalCents / count);
  const remainder = totalCents % count;
  const amounts = [];
  for (let i = 0; i < count; i++) amounts.push(i < remainder ? base + 1 : base);
  return amounts;
}

function addMonthsWithClamping(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

function calculateInstallmentDates(startDate, count) {
  count = count || 3;
  const dates = [];
  for (let i = 0; i < count; i++) dates.push(addMonthsWithClamping(startDate, i));
  return dates;
}

export default async function (req) {
  try {
    const sig = req.headers.get('stripe-signature');
    const rawBody = await req.text();

    // --- Webhook Stripe (POST signé) ---
    if (sig) {
      const whSecret = secrets.get('STRIPE_WEBHOOK_SECRET');
      if (!whSecret) return Response.json({ error: 'webhook secret manquant' }, { status: 503 });
      const event = await verifyStripeEvent(rawBody, sig, whSecret);
      if (!event) return Response.json({ error: 'signature invalide' }, { status: 400 });

      const base44 = createClientFromRequest(req);
      const svc = base44.asServiceRole;
      const key = secrets.get('STRIPE_SECRET_KEY');
      await handleStripeEvent(svc, event, key);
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

      // Lire le moyen de paiement depuis le serveur
      const pmList = await svc.entities.PaymentMethod.filter({ key: ins.payment_method }, 'order', 1);
      const pm = pmList[0];
      const isInstallment = pm && pm.type === 'stripe' && Number(pm.installments || 1) > 1;
      const installmentCount = isInstallment ? Number(pm.installments) : 1;

      const remaining = Math.max(0, Number(ins.contract_amount || 0) - Number(ins.amount_paid || 0));
      const totalCents = Math.round(remaining * 100);
      if (totalCents <= 0) return Response.json({ error: 'Solde déjà réglé' }, { status: 400 });

      // Anti double-clic / plan concurrent
      if (isInstallment) {
        const existingPlans = await svc.entities.InstallmentPlan.filter(
          { inscription_id: ins.id }, '-created_date', 10
        );
        const activePlan = existingPlans.find(p =>
          ['pending', 'first_paid', 'active', 'action_required'].includes(p.status)
        );
        if (activePlan) {
          // Réutiliser une session Checkout ouverte
          const openAttempts = await svc.entities.PaymentAttempt.filter(
            { installment_plan_id: activePlan.id, status: 'created' }, '-created_date', 1
          );
          if (openAttempts.length > 0 && openAttempts[0].stripe_session_id) {
            try {
              const csRes = await fetch(`${STRIPE_API}/checkout/sessions/${openAttempts[0].stripe_session_id}`, {
                headers: { Authorization: `Bearer ${key}` },
              });
              const csData = await csRes.json();
              if (csRes.ok && csData.url && csData.status === 'open') {
                return Response.json({ url: csData.url, sessionId: csData.id });
              }
            } catch (e) { /* session expirée */ }
            await svc.entities.PaymentAttempt.update(openAttempts[0].id, { status: 'expired' });
          }
          if (['active', 'first_paid', 'action_required'].includes(activePlan.status)) {
            return Response.json({ error: 'Un échéancier est déjà en cours pour ce dossier.' }, { status: 409 });
          }
        }
      }

      const origin = req.headers.get('origin') || req.headers.get('referer') || 'https://elan-training-hub.base44.app';
      const label = ins.reference ? `Inscription ${ins.reference}` : 'Inscription formation';

      if (isInstallment) {
        // --- 3× : 1ère échéance immédiate via Checkout ---
        const amounts = splitAmount(totalCents, installmentCount);
        const dates = calculateInstallmentDates(new Date(), installmentCount);

        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('customer_creation', 'always');
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference || '');
        params.append('metadata[installment_plan]', 'true');
        params.append('metadata[installment_number]', '1');
        params.append('metadata[total_installments]', String(installmentCount));
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(amounts[0]));
        params.append('line_items[0][price_data][product_data][name]', `${label} — Échéance 1/${installmentCount}`);
        params.append('payment_intent_data[setup_future_usage]', 'off_session');
        params.append('success_url', `${origin}/paiement/retour?success=true&ins=${ins.id}`);
        params.append('cancel_url', `${origin}/paiement/retour?cancelled=true&ins=${ins.id}`);

        const idempKey = `elan_ins_${ins.id}_checkout_3x`;
        const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': idempKey },
          body: params.toString(),
        });
        const data = await res.json();
        if (!res.ok) return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });

        const plan = await svc.entities.InstallmentPlan.create({
          inscription_id: ins.id,
          total_amount_cents: totalCents,
          installment_amounts_cents: amounts,
          installment_count: installmentCount,
          installments_paid: 0,
          installment_dates: dates.map(d => d.toISOString().split('T')[0]),
          status: 'pending',
          consent_version: body.consent_version || 'card3x-v1',
          consent_date: body.consent_date || new Date().toISOString(),
          consent_text: body.consent_text || '',
        });

        const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 50);
        const nextNum = (attempts.length || 0) + 1;
        await svc.entities.PaymentAttempt.create({
          inscription_id: ins.id,
          attempt_number: nextNum,
          mode: key.startsWith('sk_live') ? 'live' : 'test',
          amount: amounts[0] / 100,
          currency: 'eur',
          idempotency_key: `cs_${data.id}`,
          stripe_session_id: data.id,
          status: 'created',
          installment_number: 1,
          total_installments: installmentCount,
          installment_plan_id: plan.id,
        });

        return Response.json({ url: data.url, sessionId: data.id });
      } else {
        // --- 1× : paiement solde (préservé) ---
        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference || '');
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(totalCents));
        params.append('line_items[0][price_data][product_data][name]', label);
        params.append('success_url', `${origin}/paiement/retour?success=true&ins=${ins.id}`);
        params.append('cancel_url', `${origin}/paiement/retour?cancelled=true&ins=${ins.id}`);

        const idempKey = `elan_ins_${ins.id}_checkout_1x`;
        const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': idempKey },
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
          amount: totalCents / 100,
          currency: 'eur',
          idempotency_key: `cs_${data.id}`,
          stripe_session_id: data.id,
          status: 'created',
          installment_number: 1,
          total_installments: 1,
        });

        return Response.json({ url: data.url, sessionId: data.id });
      }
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
      const plans = await base44.asServiceRole.entities.InstallmentPlan.filter(
        { inscription_id: ins.id }, '-created_date', 1
      );
      const plan = plans[0];
      return Response.json({
        attempts,
        amount_paid: ins.amount_paid,
        contract_amount: ins.contract_amount,
        installment_plan: plan ? {
          installment_count: plan.installment_count,
          installments_paid: plan.installments_paid,
          installment_amounts: (plan.installment_amounts_cents || []).map(c => c / 100),
          installment_dates: plan.installment_dates || [],
          status: plan.status,
          next_action_url: plan.next_action_url || '',
        } : null,
      });
    }

    if (action === 'public_status_by_id') {
      const base44 = createClientFromRequest(req);
      if (!body.inscriptionId) return Response.json({ error: 'inscriptionId requis' }, { status: 400 });
      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: body.inscriptionId }, '-created_date', 10
      );
      const plans = await base44.asServiceRole.entities.InstallmentPlan.filter(
        { inscription_id: body.inscriptionId }, '-created_date', 1
      );
      const plan = plans[0];
      return Response.json({
        latest: attempts[0] ? attempts[0].status : null,
        installment_plan: plan ? {
          installment_count: plan.installment_count,
          installments_paid: plan.installments_paid,
          status: plan.status,
          next_action_url: plan.next_action_url || '',
        } : null,
      });
    }

    if (action === 'retry_schedule') {
      const base44 = createClientFromRequest(req);
      const user = await base44.auth.me();
      if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
      if (!body.plan_id) return Response.json({ error: 'plan_id requis' }, { status: 400 });
      const plan = await base44.asServiceRole.entities.InstallmentPlan.get(body.plan_id);
      if (!plan) return Response.json({ error: 'Échéancier introuvable' }, { status: 404 });
      if (plan.status !== 'first_paid') return Response.json({ error: 'Échéancier non éligible au retry' }, { status: 400 });
      const ins = await base44.asServiceRole.entities.Inscription.get(plan.inscription_id);
      try {
        const schedule = await createInstallmentSchedule(key, plan, ins);
        await base44.asServiceRole.entities.InstallmentPlan.update(plan.id, {
          status: 'active',
          stripe_subscription_schedule_id: schedule.id,
          stripe_subscription_id: schedule.subscription || '',
          schedule_error: '',
        });
        return Response.json({ success: true, schedule_id: schedule.id });
      } catch (e) {
        await base44.asServiceRole.entities.InstallmentPlan.update(plan.id, {
          schedule_error: e.message,
          schedule_retry_count: (plan.schedule_retry_count || 0) + 1,
        });
        return Response.json({ error: e.message }, { status: 502 });
      }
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

async function createInstallmentSchedule(key, plan, ins) {
  const amounts = plan.installment_amounts_cents;
  const dates = plan.installment_dates;
  const idempKey = `elan_ins_${ins.id}_schedule`;

  const params = new URLSearchParams();
  params.append('customer', plan.stripe_customer_id);
  params.append('end_behavior', 'cancel');
  params.append('metadata[installment_plan_id]', plan.id);
  params.append('metadata[inscription_id]', ins.id);

  if (plan.stripe_payment_method_id) {
    params.append('default_settings[default_payment_method]', plan.stripe_payment_method_id);
  }

  // Phase 1 : +1 mois, 1 itération (échéance 2)
  const phase1Start = Math.floor(new Date(dates[1]).getTime() / 1000);
  params.append('phases[0][items][0][price_data][currency]', 'eur');
  params.append('phases[0][items][0][price_data][unit_amount]', String(amounts[1]));
  params.append('phases[0][items][0][price_data][recurring][interval]', 'month');
  params.append('phases[0][items][0][price_data][recurring][interval_count]', '1');
  params.append('phases[0][items][0][price_data][product_data][name]', `Échéance 2/${amounts.length} — ${ins.reference || ''}`);
  params.append('phases[0][items][0][quantity]', '1');
  params.append('phases[0][start_date]', String(phase1Start));
  params.append('phases[0][iterations]', '1');
  params.append('phases[0][metadata][installment_number]', '2');
  params.append('phases[0][metadata][installment_plan_id]', plan.id);

  // Phase 2 : suit phase 1, 1 itération (échéance 3)
  params.append('phases[1][items][0][price_data][currency]', 'eur');
  params.append('phases[1][items][0][price_data][unit_amount]', String(amounts[2]));
  params.append('phases[1][items][0][price_data][recurring][interval]', 'month');
  params.append('phases[1][items][0][price_data][recurring][interval_count]', '1');
  params.append('phases[1][items][0][price_data][product_data][name]', `Échéance 3/${amounts.length} — ${ins.reference || ''}`);
  params.append('phases[1][items][0][quantity]', '1');
  params.append('phases[1][iterations]', '1');
  params.append('phases[1][metadata][installment_number]', '3');
  params.append('phases[1][metadata][installment_plan_id]', plan.id);

  const res = await fetch(`${STRIPE_API}/subscription_schedules`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': idempKey },
    body: params.toString(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Erreur création échéancier Stripe');
  return data;
}

async function findPlanBySubscription(svc, key, subscriptionId) {
  let plans = await svc.entities.InstallmentPlan.filter(
    { stripe_subscription_id: subscriptionId }, '-created_date', 1
  );
  if (plans[0]) return plans[0];
  try {
    const subRes = await fetch(`${STRIPE_API}/subscriptions/${subscriptionId}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    const subData = await subRes.json();
    const planId = subData.metadata?.installment_plan_id;
    if (planId) {
      const plan = await svc.entities.InstallmentPlan.get(planId);
      await svc.entities.InstallmentPlan.update(planId, { stripe_subscription_id: subscriptionId });
      return plan;
    }
  } catch (e) { /* ignore */ }
  return null;
}

async function handleStripeEvent(svc, event, key) {
  const obj = event.data.object;

  // === checkout.session.completed ===
  if (event.type === 'checkout.session.completed') {
    const insId = obj.client_reference_id || obj.metadata?.inscription_id;
    if (!insId) return;

    const attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_session_id: obj.id }, '-created_date', 10
    );
    const attempt = attempts[0];
    if (!attempt) return;
    if (attempt.status === 'succeeded') return; // idempotence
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

    // Si plan 3×, créer le Subscription Schedule
    const isInstallment = obj.metadata?.installment_plan === 'true';
    if (isInstallment && attempt.installment_plan_id) {
      const plan = await svc.entities.InstallmentPlan.get(attempt.installment_plan_id);
      if (!plan) return;

      const customerId = obj.customer;
      let paymentMethodId = null;
      if (obj.payment_intent) {
        try {
          const piRes = await fetch(`${STRIPE_API}/payment_intents/${obj.payment_intent}`, {
            headers: { Authorization: `Bearer ${key}` },
          });
          const piData = await piRes.json();
          paymentMethodId = piData.payment_method;
        } catch (e) { /* ignore */ }
      }

      await svc.entities.InstallmentPlan.update(plan.id, {
        status: 'first_paid',
        stripe_customer_id: customerId,
        stripe_payment_method_id: paymentMethodId,
        installments_paid: 1,
      });

      try {
        const schedule = await createInstallmentSchedule(key, { ...plan, stripe_customer_id: customerId, stripe_payment_method_id: paymentMethodId }, ins);
        await svc.entities.InstallmentPlan.update(plan.id, {
          status: 'active',
          stripe_subscription_schedule_id: schedule.id,
          stripe_subscription_id: schedule.subscription || '',
          schedule_error: '',
        });
        await svc.entities.AuditLog.create({
          actor_id: 'stripe', action: 'installment_schedule.created',
          resource: `inscription:${insId}`, result: 'ok',
          context: `schedule=${schedule.id}, plan=${plan.id}`,
        });
      } catch (e) {
        // Échec création schedule — état récupérable, pas de succès définitif
        await svc.entities.InstallmentPlan.update(plan.id, {
          status: 'first_paid',
          schedule_error: e.message,
          schedule_retry_count: (plan.schedule_retry_count || 0) + 1,
        });
        await svc.entities.AuditLog.create({
          actor_id: 'stripe', action: 'installment_schedule.failed',
          resource: `inscription:${insId}`, result: 'error',
          context: `plan=${plan.id}, error=${e.message}`,
        });
      }
    }
    return;
  }

  // === payment_intent.succeeded ===
  if (event.type === 'payment_intent.succeeded') {
    // Skip les paiements de factures d'abonnement (gérés par invoice.paid)
    if (obj.invoice) return;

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
    if (attempt.status === 'succeeded') return; // idempotence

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

  // === invoice.paid (échéances 2 et 3) ===
  if (event.type === 'invoice.paid') {
    const invoice = obj;
    if (!invoice.subscription) return;

    const plan = await findPlanBySubscription(svc, key, invoice.subscription);
    if (!plan) return;

    // Idempotence : une seule comptabilisation par facture
    const existingAttempts = await svc.entities.PaymentAttempt.filter(
      { stripe_invoice_id: invoice.id }, '-created_date', 1
    );
    if (existingAttempts.length > 0 && existingAttempts[0].status === 'succeeded') return;

    // Déterminer le numéro d'échéance
    const installmentNumber = plan.installments_paid + 1;
    if (installmentNumber > plan.installment_count) return; // jamais plus de 3

    // Vérifier montant et devise
    const expectedCents = plan.installment_amounts_cents[installmentNumber - 1];
    const receivedCents = Number(invoice.amount_paid || 0);
    if (receivedCents !== expectedCents) return;
    if (String(invoice.currency || '').toLowerCase() !== 'eur') return;

    const attempts = await svc.entities.PaymentAttempt.filter(
      { inscription_id: plan.inscription_id }, '-created_date', 50
    );
    const nextNum = (attempts.length || 0) + 1;
    await svc.entities.PaymentAttempt.create({
      inscription_id: plan.inscription_id,
      attempt_number: nextNum,
      mode: 'live',
      amount: expectedCents / 100,
      currency: 'eur',
      stripe_payment_intent: invoice.payment_intent || '',
      stripe_invoice_id: invoice.id,
      status: 'succeeded',
      installment_number: installmentNumber,
      total_installments: plan.installment_count,
      installment_plan_id: plan.id,
    });

    const newInstallmentsPaid = plan.installments_paid + 1;
    const newStatus = newInstallmentsPaid >= plan.installment_count ? 'completed' : 'active';
    await svc.entities.InstallmentPlan.update(plan.id, {
      installments_paid: newInstallmentsPaid,
      status: newStatus,
    });

    const ins = await svc.entities.Inscription.get(plan.inscription_id);
    if (ins) {
      const newPaid = Math.min(Number(ins.contract_amount || 0), Number(ins.amount_paid || 0) + (expectedCents / 100));
      await svc.entities.Inscription.update(plan.inscription_id, { amount_paid: newPaid });
    }

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.paid',
      resource: `inscription:${plan.inscription_id}`, result: 'ok',
      context: `installment=${installmentNumber}/${plan.installment_count}, amount=${expectedCents / 100}, invoice=${invoice.id}, event=${event.id}`,
    });
    return;
  }

  // === invoice.payment_action_required (3DS) ===
  if (event.type === 'invoice.payment_action_required') {
    const invoice = obj;
    if (!invoice.subscription) return;

    const plan = await findPlanBySubscription(svc, key, invoice.subscription);
    if (!plan) return;

    let nextActionUrl = '';
    if (invoice.payment_intent) {
      try {
        const piRes = await fetch(`${STRIPE_API}/payment_intents/${invoice.payment_intent}`, {
          headers: { Authorization: `Bearer ${key}` },
        });
        const piData = await piRes.json();
        nextActionUrl = piData.next_action?.redirect_to_url?.url || '';
      } catch (e) { /* ignore */ }
    }

    await svc.entities.InstallmentPlan.update(plan.id, {
      status: 'action_required',
      next_action_url: nextActionUrl,
    });

    const installmentNumber = plan.installments_paid + 1;
    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.action_required',
      resource: `inscription:${plan.inscription_id}`, result: 'ok',
      context: `installment=${installmentNumber}, invoice=${invoice.id}, event=${event.id}`,
    });
    return;
  }

  // === invoice.payment_failed ===
  if (event.type === 'invoice.payment_failed') {
    const invoice = obj;
    if (!invoice.subscription) return;

    const plan = await findPlanBySubscription(svc, key, invoice.subscription);
    if (!plan) return;

    // Ne pas écraser action_required
    if (plan.status === 'action_required') return;

    await svc.entities.InstallmentPlan.update(plan.id, { status: 'failed' });

    const installmentNumber = plan.installments_paid + 1;
    const expectedCents = plan.installment_amounts_cents[installmentNumber - 1] || 0;

    const existing = await svc.entities.PaymentAttempt.filter(
      { stripe_invoice_id: invoice.id }, '-created_date', 1
    );
    if (existing.length === 0) {
      const attempts = await svc.entities.PaymentAttempt.filter(
        { inscription_id: plan.inscription_id }, '-created_date', 50
      );
      const nextNum = (attempts.length || 0) + 1;
      await svc.entities.PaymentAttempt.create({
        inscription_id: plan.inscription_id,
        attempt_number: nextNum,
        mode: 'live',
        amount: expectedCents / 100,
        currency: 'eur',
        stripe_payment_intent: invoice.payment_intent || '',
        stripe_invoice_id: invoice.id,
        status: 'failed',
        installment_number: installmentNumber,
        total_installments: plan.installment_count,
        installment_plan_id: plan.id,
        error: 'Paiement échoué',
      });
    }

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.failed',
      resource: `inscription:${plan.inscription_id}`, result: 'error',
      context: `installment=${installmentNumber}, invoice=${invoice.id}, event=${event.id}`,
    });
    return;
  }

  // === checkout.session.expired ===
  if (event.type === 'checkout.session.expired') {
    const attempts = await svc.entities.PaymentAttempt.filter(
      { stripe_session_id: obj.id, status: 'created' }, '-created_date', 10
    );
    for (const a of attempts) {
      await svc.entities.PaymentAttempt.update(a.id, { status: 'expired' });
    }
    if (attempts.length > 0 && attempts[0].installment_plan_id) {
      const plan = await svc.entities.InstallmentPlan.get(attempts[0].installment_plan_id);
      if (plan && plan.status === 'pending') {
        await svc.entities.InstallmentPlan.update(plan.id, { status: 'cancelled' });
      }
    }
    return;
  }

  // === payment_intent.payment_failed ===
  if (event.type === 'payment_intent.payment_failed') {
    // Skip les paiements de factures d'abonnement (gérés par invoice.payment_failed)
    if (obj.invoice) return;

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