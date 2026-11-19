import { createClientFromRequest } from 'npm:@base44/sdk@0.8.49';
import { secrets } from 'base44:runtime';
import { resolveAppOrigin } from '../../shared/appOrigin.js';
import { errorResponse } from '../../shared/publicError.js';
import {
  handleStripeEvent, verifyStripeEvent,
  splitAmount, calculateInstallmentDates,
  stripeFetch, stripeGet,
  STRIPE_API, API_VERSION, CONSENT_VERSION, CONSENT_TEXT,
} from '../../shared/stripeHandlers.js';

const WEBHOOK_URL = 'https://elan-training-hub.base44.app/functions/stripePaymentTest';

export default async function (req) {
  try {
    const sig = req.headers.get('stripe-signature');
    const rawBody = await req.text();

    // --- Webhook Stripe TEST (POST signé) ---
    if (sig) {
      const whSecret = secrets.get('STRIPE_TEST_WEBHOOK_SECRET');
      if (!whSecret) return Response.json({ error: 'STRIPE_TEST_WEBHOOK_SECRET manquant' }, { status: 503 });
      const event = await verifyStripeEvent(rawBody, sig, whSecret);
      if (!event) return Response.json({ error: 'signature invalide' }, { status: 400 });

      // Refuse live events
      if (event.livemode === true) {
        return Response.json({ error: 'Live event refused in test endpoint' }, { status: 403 });
      }

      const base44 = createClientFromRequest(req);
      const svc = base44.asServiceRole;
      const key = secrets.get('STRIPE_TEST_SECRET_KEY');
      if (!key || !key.startsWith('sk_test')) {
        return Response.json({ error: 'STRIPE_TEST_SECRET_KEY manquant ou non sk_test' }, { status: 503 });
      }

      // Map svc to test entities — reuses REAL stripeHandlers
      const testSvc = {
        entities: {
          Inscription: svc.entities.TestInscription,
          InstallmentPlan: svc.entities.TestInstallmentPlan,
          PaymentAttempt: svc.entities.TestPaymentAttempt,
          AuditLog: svc.entities.AuditLog,
        }
      };

      const result = await handleStripeEvent({ svc: testSvc, fetchFn: fetch, key }, event);
      if (!result.ok) {
        return Response.json({ error: result.error }, { status: 500 });
      }
      return Response.json({ received: true });
    }

    // --- Actions API (JSON) — admin only ---
    const body = JSON.parse(rawBody || '{}');
    const action = body.action;

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const key = secrets.get('STRIPE_TEST_SECRET_KEY');
    if (!key || !key.startsWith('sk_test')) {
      return Response.json({ error: 'STRIPE_TEST_SECRET_KEY manquant ou non sk_test' }, { status: 503 });
    }

    const svc = base44.asServiceRole;

    // === create_test_session ===
    if (action === 'create_test_session') {
      const amount = Number(body.amount || 100);
      const startDate = body.start_date || new Date().toISOString().split('T')[0];
      const mode = body.mode === '1x' ? '1x' : '3x';

      // Create test clock
      const clockParams = new URLSearchParams();
      clockParams.append('frozen_time', String(Math.floor(new Date(startDate).getTime() / 1000)));
      clockParams.append('name', `elan-test-${Date.now()}`);
      const { ok: clockOk, data: clockData } = await stripeFetch(fetch, key, '/test_helpers/test_clocks', clockParams);
      if (!clockOk) return Response.json({ error: clockData.error?.message || 'Erreur création clock' }, { status: 502 });

      // Create test customer on clock
      const custParams = new URLSearchParams();
      custParams.append('email', `test-${Date.now()}@elan-test.example`);
      custParams.append('name', 'Test Elan');
      custParams.append('test_clock', clockData.id);
      const { ok: custOk, data: custData } = await stripeFetch(fetch, key, '/customers', custParams);
      if (!custOk) return Response.json({ error: custData.error?.message || 'Erreur création customer' }, { status: 502 });

      // Calculate installment dates (month-clamped)
      const dates = calculateInstallmentDates(new Date(startDate), 3);
      const dateStrings = dates.map(d => d.toISOString().split('T')[0]);

      // Create test inscription
      const testIns = await svc.entities.TestInscription.create({
        reference: `TEST-${Date.now()}`,
        stage_id: 'test-stage',
        first_name: 'Test',
        last_name: 'Elan',
        email: custData.email,
        payment_method: mode === '3x' ? 'card3x' : 'card',
        status: 'pending',
        contract_amount: amount,
        amount_paid: 0,
        test_session_id: '',
      });

      // Create test session
      const testSession = await svc.entities.TestSession.create({
        amount,
        start_date: startDate,
        mode,
        test_clock_id: clockData.id,
        test_customer_id: custData.id,
        test_inscription_id: testIns.id,
        status: 'created',
        installment_dates: dateStrings,
      });

      await svc.entities.TestInscription.update(testIns.id, { test_session_id: testSession.id });

      return Response.json({
        test_session_id: testSession.id,
        test_clock_id: clockData.id,
        test_customer_id: custData.id,
        test_inscription_id: testIns.id,
        installment_dates: dateStrings,
        webhook_url: WEBHOOK_URL,
      });
    }

    // === create_checkout ===
    if (action === 'create_checkout') {
      const session = await svc.entities.TestSession.get(body.test_session_id);
      if (!session) return Response.json({ error: 'Session test introuvable' }, { status: 404 });
      const ins = await svc.entities.TestInscription.get(session.test_inscription_id);
      if (!ins) return Response.json({ error: 'Inscription test introuvable' }, { status: 404 });

      const totalCents = Math.round(session.amount * 100);
      const origin = resolveAppOrigin(req);

      if (session.mode === '3x') {
        const amounts = splitAmount(totalCents, 3);
        const dates = session.installment_dates;

        const plan = await svc.entities.TestInstallmentPlan.create({
          inscription_id: ins.id,
          total_amount_cents: totalCents,
          installment_amounts_cents: amounts,
          installment_count: 3,
          installments_paid: 0,
          installment_dates: dates,
          status: 'pending',
          consent_version: CONSENT_VERSION,
          consent_date: new Date().toISOString(),
          consent_text: CONSENT_TEXT,
          test_session_id: session.id,
          test_clock_id: session.test_clock_id,
        });

        const attempt = await svc.entities.TestPaymentAttempt.create({
          inscription_id: ins.id,
          attempt_number: 1,
          mode: 'test',
          amount: amounts[0] / 100,
          currency: 'eur',
          status: 'created',
          installment_number: 1,
          total_installments: 3,
          installment_plan_id: plan.id,
          test_session_id: session.id,
        });

        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('customer', session.test_customer_id);
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference);
        params.append('metadata[installment_plan]', 'true');
        params.append('metadata[installment_number]', '1');
        params.append('metadata[total_installments]', '3');
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(amounts[0]));
        params.append('line_items[0][price_data][product_data][name]', `${ins.reference} — Echeance 1/3 (TEST)`);
        params.append('payment_intent_data[setup_future_usage]', 'off_session');
        params.append('success_url', `${origin}/test-stripe?session_id={CHECKOUT_SESSION_ID}&test_session=${session.id}`);
        params.append('cancel_url', `${origin}/test-stripe?cancelled=true&test_session=${session.id}`);

        // Fix: common idempotency key (not plan ID) to prevent concurrent double Checkout
        const idempKey = `elan_test_${ins.id}_checkout_3x`;
        const { ok, data } = await stripeFetch(fetch, key, '/checkout/sessions', params, idempKey);
        if (!ok) {
          await svc.entities.TestPaymentAttempt.update(attempt.id, { status: 'failed', error: data.error?.message || 'Erreur Stripe' });
          return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });
        }

        await svc.entities.TestPaymentAttempt.update(attempt.id, { stripe_session_id: data.id });
        await svc.entities.TestSession.update(session.id, { status: 'checkout_pending' });

        return Response.json({ url: data.url, sessionId: data.id });
      } else {
        const attempt = await svc.entities.TestPaymentAttempt.create({
          inscription_id: ins.id,
          attempt_number: 1,
          mode: 'test',
          amount: totalCents / 100,
          currency: 'eur',
          status: 'created',
          installment_number: 1,
          total_installments: 1,
          test_session_id: session.id,
        });

        const params = new URLSearchParams();
        params.append('mode', 'payment');
        params.append('customer', session.test_customer_id);
        params.append('client_reference_id', ins.id);
        params.append('metadata[inscription_id]', ins.id);
        params.append('metadata[reference]', ins.reference);
        params.append('line_items[0][quantity]', '1');
        params.append('line_items[0][price_data][currency]', 'eur');
        params.append('line_items[0][price_data][unit_amount]', String(totalCents));
        params.append('line_items[0][price_data][product_data][name]', `${ins.reference} (TEST)`);
        params.append('success_url', `${origin}/test-stripe?session_id={CHECKOUT_SESSION_ID}&test_session=${session.id}`);
        params.append('cancel_url', `${origin}/test-stripe?cancelled=true&test_session=${session.id}`);

        const idempKey = `elan_test_${ins.id}_checkout_1x`;
        const { ok, data } = await stripeFetch(fetch, key, '/checkout/sessions', params, idempKey);
        if (!ok) {
          await svc.entities.TestPaymentAttempt.update(attempt.id, { status: 'failed', error: data.error?.message || 'Erreur Stripe' });
          return Response.json({ error: data.error?.message || 'Erreur Stripe' }, { status: 502 });
        }

        await svc.entities.TestPaymentAttempt.update(attempt.id, { stripe_session_id: data.id });
        await svc.entities.TestSession.update(session.id, { status: 'checkout_pending' });

        return Response.json({ url: data.url, sessionId: data.id });
      }
    }

    // === advance_clock ===
    if (action === 'advance_clock') {
      const session = await svc.entities.TestSession.get(body.test_session_id);
      if (!session) return Response.json({ error: 'Session test introuvable' }, { status: 404 });

      const targetDate = body.target_date || session.installment_dates[1];
      const frozenTime = Math.floor(new Date(targetDate).getTime() / 1000);

      const params = new URLSearchParams();
      params.append('frozen_time', String(frozenTime));
      const { ok, data } = await stripeFetch(fetch, key, `/test_helpers/test_clocks/${session.test_clock_id}/advance`, params);
      if (!ok) return Response.json({ error: data.error?.message || 'Erreur advance clock' }, { status: 502 });

      return Response.json({ ok: true, frozen_time: targetDate });
    }

    // === get_status ===
    if (action === 'get_status') {
      const session = await svc.entities.TestSession.get(body.test_session_id);
      if (!session) return Response.json({ error: 'Session test introuvable' }, { status: 404 });

      const ins = await svc.entities.TestInscription.get(session.test_inscription_id);
      const plans = await svc.entities.TestInstallmentPlan.filter({ test_session_id: session.id }, '-created_date', 10);
      const attempts = await svc.entities.TestPaymentAttempt.filter({ test_session_id: session.id }, '-created_date', 50);

      const { ok: clockOk, data: clockData } = await stripeGet(fetch, key, `/test_helpers/test_clocks/${session.test_clock_id}`);

      return Response.json({
        session: {
          id: session.id,
          amount: session.amount,
          mode: session.mode,
          status: session.status,
          installment_dates: session.installment_dates,
        },
        inscription: ins ? {
          reference: ins.reference,
          contract_amount: ins.contract_amount,
          amount_paid: ins.amount_paid,
        } : null,
        plans: plans.map(p => ({
          status: p.status,
          installments_paid: p.installments_paid,
          installment_count: p.installment_count,
          installment_amounts_cents: p.installment_amounts_cents,
          installment_dates: p.installment_dates,
          stripe_subscription_id: p.stripe_subscription_id ? 'set' : null,
          stripe_subscription_schedule_id: p.stripe_subscription_schedule_id ? 'set' : null,
          schedule_error: p.schedule_error,
        })),
        attempts: attempts.map(a => ({
          attempt_number: a.attempt_number,
          amount: a.amount,
          status: a.status,
          installment_number: a.installment_number,
          stripe_session_id: a.stripe_session_id ? 'set' : null,
          stripe_invoice_id: a.stripe_invoice_id || null,
          error: a.error || null,
        })),
        clock: clockOk ? { frozen_time: new Date(clockData.frozen_time * 1000).toISOString() } : null,
        webhook_url: WEBHOOK_URL,
      });
    }

    // === list_sessions ===
    if (action === 'list_sessions') {
      const sessions = await svc.entities.TestSession.filter({}, '-created_date', 20);
      return Response.json({ sessions });
    }

    // === cleanup ===
    if (action === 'cleanup') {
      const session = await svc.entities.TestSession.get(body.test_session_id);
      if (!session) return Response.json({ error: 'Session introuvable' }, { status: 404 });

      // Delete Stripe test clock
      if (session.test_clock_id) {
        try {
          await fetch(`${STRIPE_API}/test_helpers/test_clocks/${session.test_clock_id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': API_VERSION },
          });
        } catch (e) { /* ignore */ }
      }

      // Delete test entities
      await svc.entities.TestPaymentAttempt.deleteMany({ test_session_id: session.id });
      await svc.entities.TestInstallmentPlan.deleteMany({ test_session_id: session.id });
      if (session.test_inscription_id) await svc.entities.TestInscription.delete(session.test_inscription_id);
      await svc.entities.TestSession.delete(session.id);

      return Response.json({ ok: true });
    }

    return Response.json({ error: 'action inconnue' }, { status: 400 });
  } catch (error) {
    return errorResponse(error, 'stripePaymentTest');
  }
}