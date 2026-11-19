import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';
import { resolveAppOrigin } from '../../shared/appOrigin.js';
import { errorResponse } from '../../shared/publicError.js';
import {
  handleStripeEvent, verifyStripeEvent,
  splitAmount, calculateInstallmentDates,
  stripeFetch, stripeGet, createInstallmentSchedule,
  STRIPE_API, API_VERSION, CONSENT_VERSION, CONSENT_TEXT, CARD3X_READY,
} from '../../shared/stripeHandlers.js';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { sendPaidInvoice } from '../../shared/invoice.js';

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

      // Facture acquittée : envoyée dès que le dossier est entièrement réglé
      const onPaid = async (inscriptionId) => {
        await sendPaidInvoice({ svc, inscriptionId, trigger: 'paiement' });
      };

      // Fix 4: return 500 if handler signals failure (so Stripe retries and resumes missing schedule)
      const result = await handleStripeEvent({ svc, fetchFn: fetch, key, onPaid }, event);
      if (!result.ok) {
        return Response.json({ error: result.error }, { status: 500 });
      }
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
        const ipOk = await checkRateLimit(svc, getClientIp(req), 'pay_session', 10, 60 * 60 * 1000);
        if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes de paiement. Réessayez plus tard.' }, { status: 429 });
        if (!body.reference || !body.email) {
          return Response.json({ error: 'Référence et email requis' }, { status: 400 });
        }
        const list = await svc.entities.Inscription.filter(
          { reference: body.reference, email: body.email }, '-created_date', 1
        );
        ins = list[0];
        if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
        // La référence + l'e-mail ne suffisent pas : il faut le jeton du lien de suivi.
        if (!ins.access_token || String(body.access_token || '') !== ins.access_token) {
          return Response.json({ error: 'Lien de suivi requis : ouvrez le lien reçu par email.' }, { status: 403 });
        }
      } else {
        const user = await base44.auth.me();
        if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        if (!body.inscriptionId) return Response.json({ error: 'inscriptionId requis' }, { status: 400 });
        ins = await svc.entities.Inscription.get(body.inscriptionId);
        // Un membre ne peut payer que son propre dossier (le bureau peut tout)
        const ownsDossier = user.role === 'admin'
          || String(ins?.email || '').toLowerCase() === String(user.email || '').toLowerCase();
        if (!ownsDossier) return Response.json({ error: 'Dossier non autorisé' }, { status: 403 });
      }
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      // Guard: block payment sessions for rejected/cancelled dossiers
      if (ins.status === 'rejected' || ins.status === 'cancelled') {
        return Response.json({ error: 'Dossier non éligible au paiement' }, { status: 403 });
      }
      if (!key) return Response.json({ error: 'Stripe non configuré (clé serveur manquante).' }, { status: 503 });

      // Fix 2: Check pm.is_active and installments === 3 exactly
      const pmList = await svc.entities.PaymentMethod.filter({ key: ins.payment_method }, 'order', 1);
      const pm = pmList[0];
      const isInstallment = pm && pm.is_active === true && pm.type === 'stripe' && Number(pm.installments) === 3;

      // Fix: Block 3× server-side if not ready (never fallback to 1×)
      const wantsInstallment = pm && Number(pm.installments) >= 2;
      if (wantsInstallment && (!CARD3X_READY || !isInstallment)) {
        return Response.json({ error: '3× en préparation — validation Stripe test requise' }, { status: 403 });
      }

      const remaining = Math.max(0, Number(ins.contract_amount || 0) - Number(ins.amount_paid || 0));
      const totalCents = Math.round(remaining * 100);
      if (totalCents <= 0) return Response.json({ error: 'Solde déjà réglé' }, { status: 400 });

      // Fix 3: Server-side consent validation
      if (isInstallment) {
        if (body.consent !== true) {
          return Response.json({ error: 'Consentement requis pour le paiement en 3 fois.' }, { status: 400 });
        }
        if (body.consent_version !== CONSENT_VERSION) {
          return Response.json({ error: 'Version de consentement non valide.' }, { status: 400 });
        }
      }

      // Fix 6: Plan guard includes failed and completed; reuse open sessions
      let planToUse = null;
      if (isInstallment) {
        const existingPlans = await svc.entities.InstallmentPlan.filter({ inscription_id: ins.id }, '-created_date', 10);
        const activePlan = existingPlans.find(p => p.status !== 'cancelled');

        if (activePlan) {
          // Try to reuse an open checkout session
          const openAttempts = await svc.entities.PaymentAttempt.filter(
            { installment_plan_id: activePlan.id, status: 'created' }, '-created_date', 1
          );
          if (openAttempts.length > 0 && openAttempts[0].stripe_session_id) {
            try {
              const { ok: csOk, data: csData } = await stripeGet(fetch, key, `/checkout/sessions/${openAttempts[0].stripe_session_id}`);
              if (csOk && csData.url && csData.status === 'open') {
                return Response.json({ url: csData.url, sessionId: csData.id });
              }
            } catch (e) { /* session expired */ }
            await svc.entities.PaymentAttempt.update(openAttempts[0].id, { status: 'expired' });
          }

          if (activePlan.status === 'pending') {
            // Reuse the pending plan (checkout expired) — create new session for same plan
            planToUse = activePlan;
          } else {
            // Fix 6: Block for active, first_paid, action_required, failed, completed
            return Response.json({ error: 'Un échéancier existe déjà pour ce dossier.' }, { status: 409 });
          }
        }
      }

      const origin = resolveAppOrigin(req);
      const label = ins.reference ? `Inscription ${ins.reference}` : 'Inscription formation';

      if (isInstallment) {
        // --- 3× : 1ère échéance immédiate via Checkout ---
        const amounts = splitAmount(totalCents, 3);
        const dates = calculateInstallmentDates(new Date(), 3);

        // Create or reuse plan
        let plan = planToUse;
        if (!plan) {
          plan = await svc.entities.InstallmentPlan.create({
            inscription_id: ins.id,
            total_amount_cents: totalCents,
            installment_amounts_cents: amounts,
            installment_count: 3,
            installments_paid: 0,
            installment_dates: dates.map(d => d.toISOString().split('T')[0]),
            status: 'pending',
            consent_version: body.consent_version,
            consent_date: new Date().toISOString(), // Fix 3: server date
            consent_text: CONSENT_TEXT, // Fix 3: server-side text
          });
        } else {
          // Update existing pending plan with new amounts/dates
          await svc.entities.InstallmentPlan.update(plan.id, {
            total_amount_cents: totalCents,
            installment_amounts_cents: amounts,
            installment_dates: dates.map(d => d.toISOString().split('T')[0]),
            status: 'pending',
            consent_version: body.consent_version,
            consent_date: new Date().toISOString(),
            consent_text: CONSENT_TEXT,
          });
        }

        // Create attempt first (unique idempotency key based on attempt ID)
        const existingAttempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 50);
        const nextNum = (existingAttempts.length || 0) + 1;
        const attempt = await svc.entities.PaymentAttempt.create({
          inscription_id: ins.id,
          attempt_number: nextNum,
          mode: key.startsWith('sk_live') ? 'live' : 'test',
          amount: amounts[0] / 100,
          currency: 'eur',
          status: 'created',
          installment_number: 1,
          total_installments: 3,
          installment_plan_id: plan.id,
        });

        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('customer_creation', 'always');
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference || '');
        params.append('metadata[installment_plan]', 'true');
        params.append('metadata[installment_number]', '1');
        params.append('metadata[total_installments]', '3');
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(amounts[0]));
        params.append('line_items[0][price_data][product_data][name]', `${label} — Échéance 1/3`);
        params.append('payment_intent_data[setup_future_usage]', 'off_session');
        // Fix 7: Use {CHECKOUT_SESSION_ID} placeholder instead of ins_id
        params.append('success_url', `${origin}/paiement/retour?success=true&session_id={CHECKOUT_SESSION_ID}`);
        params.append('cancel_url', `${origin}/paiement/retour?cancelled=true`);

        // Fix: common idempotency key for same inscription (not plan ID — prevents concurrent double Checkout when 2 plans created)
        const idempKey = `elan_ins_${ins.id}_checkout_3x`;
        const { ok, data } = await stripeFetch(fetch, key, '/checkout/sessions', params, idempKey);
        if (!ok) {
          await svc.entities.PaymentAttempt.update(attempt.id, { status: 'failed', error: data.error?.message || 'Erreur Stripe' });
          return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });
        }

        await svc.entities.PaymentAttempt.update(attempt.id, {
          stripe_session_id: data.id,
          idempotency_key: `cs_${data.id}`,
        });

        return Response.json({ url: data.url, sessionId: data.id });
      } else {
        // --- 1× : paiement solde (préservé) ---
        // Fix 6: Reuse open session for 1× too
        const openAttempts = await svc.entities.PaymentAttempt.filter(
          { inscription_id: ins.id, status: 'created', installment_plan_id: { $exists: false } }, '-created_date', 1
        );
        if (openAttempts.length > 0 && openAttempts[0].stripe_session_id) {
          try {
            const { ok: csOk, data: csData } = await stripeGet(fetch, key, `/checkout/sessions/${openAttempts[0].stripe_session_id}`);
            if (csOk && csData.url && csData.status === 'open') {
              return Response.json({ url: csData.url, sessionId: csData.id });
            }
          } catch (e) { /* expired */ }
          await svc.entities.PaymentAttempt.update(openAttempts[0].id, { status: 'expired' });
        }

        const existingAttempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 50);
        const nextNum = (existingAttempts.length || 0) + 1;
        const attempt = await svc.entities.PaymentAttempt.create({
          inscription_id: ins.id,
          attempt_number: nextNum,
          mode: key.startsWith('sk_live') ? 'live' : 'test',
          amount: totalCents / 100,
          currency: 'eur',
          status: 'created',
          installment_number: 1,
          total_installments: 1,
        });

        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference || '');
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(totalCents));
        params.append('line_items[0][price_data][product_data][name]', label);
        params.append('success_url', `${origin}/paiement/retour?success=true&session_id={CHECKOUT_SESSION_ID}`);
        params.append('cancel_url', `${origin}/paiement/retour?cancelled=true`);

        // Fix: common idempotency key for same inscription/generation (not attempt ID)
        const expiredCount = existingAttempts.filter(a => a.status !== 'created').length;
        const idempKey = `elan_ins_${ins.id}_checkout_onex_gen${expiredCount + 1}`;
        const { ok, data } = await stripeFetch(fetch, key, '/checkout/sessions', params, idempKey);
        if (!ok) {
          await svc.entities.PaymentAttempt.update(attempt.id, { status: 'failed', error: data.error?.message || 'Erreur Stripe' });
          return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });
        }

        await svc.entities.PaymentAttempt.update(attempt.id, {
          stripe_session_id: data.id,
          idempotency_key: `cs_${data.id}`,
        });

        return Response.json({ url: data.url, sessionId: data.id });
      }
    }

    if (action === 'status') {
      const base44 = createClientFromRequest(req);
      const user = await base44.auth.me();
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      if (!body.inscriptionId) return Response.json({ error: 'inscriptionId requis' }, { status: 400 });
      // Un membre ne voit que les paiements de son propre dossier
      const dossier = await base44.asServiceRole.entities.Inscription.get(body.inscriptionId).catch(() => null);
      if (!dossier) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      const ownsDossier = user.role === 'admin'
        || String(dossier.email || '').toLowerCase() === String(user.email || '').toLowerCase();
      if (!ownsDossier) return Response.json({ error: 'Dossier non autorisé' }, { status: 403 });
      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: body.inscriptionId }, '-created_date', 10
      );
      return Response.json({ attempts });
    }

    if (action === 'public_status') {
      const base44 = createClientFromRequest(req);
      const ipOk = await checkRateLimit(base44.asServiceRole, getClientIp(req), 'pay_status', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de recherches. Réessayez plus tard.' }, { status: 429 });
      if (!body.reference || !body.email) return Response.json({ error: 'Référence et email requis' }, { status: 400 });
      const list = await base44.asServiceRole.entities.Inscription.filter(
        { reference: body.reference, email: body.email }, '-created_date', 1
      );
      const ins = list[0];
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      // Le jeton du lien de suivi est exigé, comme pour la consultation du dossier.
      if (!ins.access_token || String(body.access_token || '') !== ins.access_token) {
        return Response.json({ error: 'Lien de suivi requis : ouvrez le lien reçu par email.' }, { status: 403 });
      }
      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: ins.id }, '-created_date', 10
      );
      const plans = await base44.asServiceRole.entities.InstallmentPlan.filter(
        { inscription_id: ins.id }, '-created_date', 1
      );
      const plan = plans[0];
      // Réponse publique réduite : aucun identifiant Stripe, aucune clé d'idempotence
      const publicAttempts = attempts.map((a) => ({
        amount: a.amount,
        currency: a.currency,
        status: a.status,
        mode: a.mode,
        created_date: a.created_date,
        installment_number: a.installment_number ?? null,
        total_installments: a.total_installments ?? null,
      }));
      return Response.json({
        attempts: publicAttempts,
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

    // Fix 7: Replace public_status_by_id with public_status_by_session (validates Checkout session server-side)
    if (action === 'public_status_by_session') {
      const base44 = createClientFromRequest(req);
      const ipOk = await checkRateLimit(base44.asServiceRole, getClientIp(req), 'pay_status', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de recherches. Réessayez plus tard.' }, { status: 429 });
      if (!body.session_id) return Response.json({ error: 'session_id requis' }, { status: 400 });
      // Format strict : empêche toute injection de chemin dans l'URL de l'API Stripe.
      if (!/^cs_(test|live)_[A-Za-z0-9_]{8,200}$/.test(String(body.session_id))) {
        return Response.json({ error: 'session_id invalide' }, { status: 400 });
      }
      if (!key) return Response.json({ error: 'Stripe non configuré' }, { status: 503 });

      // Fetch the checkout session from Stripe to validate (secure — session_id is non-guessable)
      const { ok: csOk, data: session } = await stripeGet(fetch, key, `/checkout/sessions/${body.session_id}`);
      if (!csOk) return Response.json({ error: 'Session invalide' }, { status: 404 });

      const insId = session.client_reference_id;
      if (!insId) return Response.json({ error: 'Session sans dossier' }, { status: 400 });

      const attempts = await base44.asServiceRole.entities.PaymentAttempt.filter(
        { inscription_id: insId }, '-created_date', 10
      );
      const plans = await base44.asServiceRole.entities.InstallmentPlan.filter(
        { inscription_id: insId }, '-created_date', 1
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
        const schedule = await createInstallmentSchedule({ svc: base44.asServiceRole, fetchFn: fetch, key }, plan, ins);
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
    return errorResponse(error, 'stripePayment');
  }
}