import { updatePaymentWithRegistration } from './inscriptionPaymentDates.js';
// base44/shared/stripeHandlers.js
// CommonJS module — imported by backend function (Deno default import) and tests (require)
// Dependency injection: handlers accept { svc, fetchFn, key } so tests can mock fetch + datastore

const STRIPE_API = 'https://api.stripe.com/v1';
const API_VERSION = '2024-04-10';
const CONSENT_VERSION = 'card3x-v1';
const CONSENT_TEXT = "J'autorise OFAC a debiter automatiquement ma carte pour les echeances 2 et 3 aux dates prevues (a +1 et +2 mois).";
const CARD3X_READY = true; // 3× activé — échéances 2 et 3 prélevées via subscription schedule après le 1er paiement Checkout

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

async function verifyStripeEvent(rawBody, sig, secret, cryptoSubtle) {
  if (typeof sig !== 'string' || sig.length > 2048 || typeof secret !== 'string' || !secret) return null;
  const parts = sig.split(',').map(p => p.trim().split('='));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  if (!/^\d{1,12}$/.test(timestamp || '')) return null;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return null;
  const signatures = parts.filter(([key, value]) => key === 'v1' && /^[0-9a-f]{64}$/i.test(value || '')).map(([, value]) => value);
  if (!signatures.length) return null;
  const cs = cryptoSubtle || crypto.subtle;
  const encoder = new TextEncoder();
  const key = await cs.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const signature of signatures) {
    const bytes = Uint8Array.from(signature.match(/../g), hex => parseInt(hex, 16));
    if (await cs.verify('HMAC', key, bytes, encoder.encode(`${timestamp}.${rawBody}`))) {
      try { return JSON.parse(rawBody); } catch { return null; }
    }
  }
  return null;
}

async function stripeFetch(fetchFn, key, path, params, idempKey) {
  const res = await fetchFn(`${STRIPE_API}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Stripe-Version': API_VERSION,
      ...(idempKey ? { 'Idempotency-Key': idempKey } : {}),
    },
    body: typeof params === 'string' ? params : params.toString(),
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

async function stripeGet(fetchFn, key, path) {
  const res = await fetchFn(`${STRIPE_API}${path}`, {
    headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': API_VERSION },
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

// Fix 1: Create recurring Price objects via POST /v1/prices, then reference them in the schedule
async function createRecurringPrices(deps, plan, ins) {
  const { fetchFn, key } = deps;
  const amounts = plan.installment_amounts_cents;
  const prices = [];

  for (let i = 1; i < amounts.length; i++) {
    const installmentNum = i + 1;
    const params = new URLSearchParams();
    params.append('currency', 'eur');
    params.append('unit_amount', String(amounts[i]));
    params.append('recurring[interval]', 'month');
    params.append('recurring[interval_count]', '1');
    params.append('product_data[name]', `Echeance ${installmentNum}/${amounts.length} - ${ins.reference || ''}`);

    const idempKey = `elan_ins_${ins.id}_price_${installmentNum}`;
    const { ok, data } = await stripeFetch(fetchFn, key, '/prices', params, idempKey);
    if (!ok) throw new Error(data.error?.message || 'Erreur creation prix Stripe');
    prices.push({ id: data.id, installment_number: installmentNum });
  }

  return prices;
}

// Fix 1: Create schedule with Price IDs (not price_data), fixed API version, stable idempotency
async function createInstallmentSchedule(deps, plan, ins) {
  const { fetchFn, key } = deps;
  const dates = plan.installment_dates;

  // Create recurring prices first
  const prices = await createRecurringPrices(deps, plan, ins);

  const params = new URLSearchParams();
  params.append('customer', plan.stripe_customer_id);
  params.append('end_behavior', 'cancel');
  params.append('proration_behavior', 'none'); // Fix: no proration for gap between phases
  params.append('metadata[installment_plan_id]', plan.id);
  params.append('metadata[inscription_id]', ins.id);

  if (plan.stripe_payment_method_id) {
    params.append('default_settings[default_payment_method]', plan.stripe_payment_method_id);
  }

  // Phase 0: installment 2 — explicit start_date from plan dates (month-clamped)
  const phase0Start = Math.floor(new Date(dates[1]).getTime() / 1000);
  params.append('phases[0][items][0][price]', prices[0].id);
  params.append('phases[0][items][0][quantity]', '1');
  params.append('phases[0][items][0][metadata][installment_number]', '2');
  params.append('phases[0][items][0][metadata][installment_plan_id]', plan.id);
  params.append('phases[0][start_date]', String(phase0Start));
  params.append('phases[0][iterations]', '1');

  // Phase 1: installment 3 — explicit start_date (not following phase 0 end) for exact date
  const phase1Start = Math.floor(new Date(dates[2]).getTime() / 1000);
  params.append('phases[1][items][0][price]', prices[1].id);
  params.append('phases[1][items][0][quantity]', '1');
  params.append('phases[1][items][0][metadata][installment_number]', '3');
  params.append('phases[1][items][0][metadata][installment_plan_id]', plan.id);
  params.append('phases[1][start_date]', String(phase1Start)); // Fix: explicit start_date for exact date
  params.append('phases[1][iterations]', '1');

  const idempKey = `elan_ins_${ins.id}_schedule`;
  const { ok, data } = await stripeFetch(fetchFn, key, '/subscription_schedules', params, idempKey);
  if (!ok) throw new Error(data.error?.message || 'Erreur creation echeancier Stripe');
  return data;
}

// Fix 9: Idempotent recalculation of amount_paid from succeeded PaymentAttempts
// Preserves manual payments: takes max(current_amount_paid, stripePaid), capped at contract_amount
async function recalcAmountPaid(svc, insId) {
  const ins = await svc.entities.Inscription.get(insId);
  if (!ins) return;
  const succeeded = await svc.entities.PaymentAttempt.filter({ inscription_id: insId, status: 'succeeded' }, '-created_date', 100);
  const stripePaid = succeeded.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const newPaid = Math.min(Number(ins.contract_amount || 0), Math.max(Number(ins.amount_paid || 0), stripePaid));
  if (newPaid !== Number(ins.amount_paid || 0)) {
    await updatePaymentWithRegistration(svc, ins, { amount_paid: newPaid });
  }
  return newPaid;
}

// Facture acquittée : prévient le module appelant sans jamais faire échouer le webhook
async function notifyPaid(deps, insId) {
  if (!deps || typeof deps.onPaid !== 'function' || !insId) return;
  try { await deps.onPaid(insId); } catch (e) { /* un e-mail ne doit pas casser le webhook */ }
}

// Fix 5: Find plan by subscription ID, with metadata fallback
async function findPlanBySubscription(deps, subscriptionId) {
  const { svc, fetchFn, key } = deps;

  let plans = await svc.entities.InstallmentPlan.filter({ stripe_subscription_id: subscriptionId }, '-created_date', 1);
  if (plans[0]) return plans[0];

  try {
    const { ok, data } = await stripeGet(fetchFn, key, `/subscriptions/${subscriptionId}`);
    if (ok) {
      const planId = data.metadata?.installment_plan_id;
      if (planId) {
        const plan = await svc.entities.InstallmentPlan.get(planId);
        if (plan) {
          await svc.entities.InstallmentPlan.update(planId, { stripe_subscription_id: subscriptionId });
          return plan;
        }
      }
    }
  } catch (e) { /* ignore */ }

  return null;
}

// Fix 5: Get installment number from invoice subscription_details (API 2024-04-10)
function getInstallmentNumberFromInvoice(invoice) {
  // Fix: API 2024 uses subscription_details.metadata, not items[0].metadata
  if (invoice.subscription_details?.metadata?.installment_number) {
    return Number(invoice.subscription_details.metadata.installment_number);
  }
  if (invoice.subscription_details?.items?.[0]?.metadata?.installment_number) {
    return Number(invoice.subscription_details.items[0].metadata.installment_number);
  }
  return null;
}

function getPlanIdFromInvoice(invoice) {
  // Fix: API 2024 uses subscription_details.metadata, not items[0].metadata
  if (invoice.subscription_details?.metadata?.installment_plan_id) {
    return invoice.subscription_details.metadata.installment_plan_id;
  }
  if (invoice.subscription_details?.items?.[0]?.metadata?.installment_plan_id) {
    return invoice.subscription_details.items[0].metadata.installment_plan_id;
  }
  return null;
}

// Main event handler — returns { ok: true } or { ok: false, error: '...' }
// Fix 4: returns { ok: false } when schedule creation fails so the webhook returns 500 (Stripe retries)
async function handleStripeEvent(deps, event) {
  const { svc, fetchFn, key } = deps;
  const obj = event.data?.object || event.data;

  // === checkout.session.completed ===
  if (event.type === 'checkout.session.completed') {
    const insId = obj.client_reference_id || obj.metadata?.inscription_id;
    if (!insId) return { ok: true };

    const attempts = await svc.entities.PaymentAttempt.filter({ stripe_session_id: obj.id }, '-created_date', 10);
    const attempt = attempts[0];
    if (!attempt) return { ok: true };
    if (obj.payment_status !== 'paid') return { ok: true };

    // Validate amount
    const expectedCents = Math.round(Number(attempt.amount) * 100);
    const receivedCents = Number(obj.amount_total || obj.amount_received || 0);
    if (receivedCents !== expectedCents) return { ok: true };

    // Mark attempt as succeeded (idempotent)
    if (attempt.status !== 'succeeded') {
      await svc.entities.PaymentAttempt.update(attempt.id, {
        status: 'succeeded',
        stripe_payment_intent: obj.payment_intent || '',
      });
    }

    // Fix 9: Idempotent recalculation (crash-safe)
    await recalcAmountPaid(svc, insId);
    await notifyPaid(deps, insId);

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'payment.succeeded',
      resource: `inscription:${insId}`, result: 'ok',
      context: `amount=${attempt.amount}, attempt=${attempt.id}, event=${event.id}`,
    });

    // If installment plan, create/retry the subscription schedule
    const isInstallment = obj.metadata?.installment_plan === 'true';
    if (isInstallment && attempt.installment_plan_id) {
      const plan = await svc.entities.InstallmentPlan.get(attempt.installment_plan_id);
      if (!plan) return { ok: true };

      // Fix 4: If schedule already created, skip (idempotent replay)
      if (plan.status === 'active' && plan.stripe_subscription_schedule_id) {
        return { ok: true };
      }

      const customerId = obj.customer;
      let paymentMethodId = plan.stripe_payment_method_id;
      if (!paymentMethodId && obj.payment_intent) {
        try {
          const { ok: piOk, data: piData } = await stripeGet(fetchFn, key, `/payment_intents/${obj.payment_intent}`);
          if (piOk) paymentMethodId = piData.payment_method;
        } catch (e) { /* ignore */ }
      }

      if (plan.status !== 'first_paid' && plan.status !== 'active') {
        await svc.entities.InstallmentPlan.update(plan.id, {
          status: 'first_paid',
          stripe_customer_id: customerId || plan.stripe_customer_id,
          stripe_payment_method_id: paymentMethodId || plan.stripe_payment_method_id,
          installments_paid: 1,
        });
      }

      // Fix 4: Try to create schedule; return 500 if fails (so Stripe retries and resumes)
      try {
        const ins = await svc.entities.Inscription.get(insId);
        const schedule = await createInstallmentSchedule(deps, {
          ...plan,
          stripe_customer_id: customerId || plan.stripe_customer_id,
          stripe_payment_method_id: paymentMethodId || plan.stripe_payment_method_id,
        }, ins);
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
        return { ok: false, error: e.message };
      }
    }
    return { ok: true };
  }

  // === payment_intent.succeeded ===
  if (event.type === 'payment_intent.succeeded') {
    if (obj.invoice) return { ok: true }; // subscription invoice — handled by invoice.paid

    const insId = obj.metadata?.inscription_id;
    if (!insId) return { ok: true };

    // Fix 9: No fallback by amount — match by payment_intent ID only
    const attempts = await svc.entities.PaymentAttempt.filter({ stripe_payment_intent: obj.id }, '-created_date', 10);
    const attempt = attempts[0];
    if (!attempt) return { ok: true };
    if (attempt.status === 'succeeded') return { ok: true };

    const expectedCents = Math.round(Number(attempt.amount) * 100);
    const receivedCents = Number(obj.amount_received || 0);
    if (receivedCents !== expectedCents) return { ok: true };

    await svc.entities.PaymentAttempt.update(attempt.id, {
      status: 'succeeded',
      stripe_payment_intent: obj.id,
    });

    await recalcAmountPaid(svc, insId);
    await notifyPaid(deps, insId);

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'payment.succeeded',
      resource: `inscription:${insId}`, result: 'ok',
      context: `amount=${attempt.amount}, attempt=${attempt.id}, pi=${obj.id}, event=${event.id}`,
    });
    return { ok: true };
  }

  // === invoice.paid (installments 2 and 3) ===
  if (event.type === 'invoice.paid') {
    const invoice = obj;
    if (!invoice.subscription) return { ok: true };

    // Fix: Get plan from invoice metadata (subscription_details.metadata, not items[0])
    let plan = null;
    const planIdFromInvoice = getPlanIdFromInvoice(invoice);
    if (planIdFromInvoice) plan = await svc.entities.InstallmentPlan.get(planIdFromInvoice);
    if (!plan) plan = await findPlanBySubscription(deps, invoice.subscription);
    if (!plan) return { ok: true };

    // Fix: Strict matching — validate customer AND subscription
    if (invoice.customer && plan.stripe_customer_id && invoice.customer !== plan.stripe_customer_id) {
      return { ok: true };
    }
    if (plan.stripe_subscription_id && invoice.subscription !== plan.stripe_subscription_id) {
      return { ok: true };
    }

    // Fix: Frozen installment number — use stored number from existing attempt for this invoice
    let installmentNumber = null;
    const existingAttempts = await svc.entities.PaymentAttempt.filter({ stripe_invoice_id: invoice.id }, '-created_date', 1);

    if (existingAttempts.length > 0 && existingAttempts[0].installment_number) {
      installmentNumber = existingAttempts[0].installment_number; // frozen per invoice
    } else {
      installmentNumber = getInstallmentNumberFromInvoice(invoice);
      if (!installmentNumber) {
        try {
          const { ok, data } = await stripeGet(fetchFn, key, `/subscriptions/${invoice.subscription}`);
          if (ok) {
            const num = data.metadata?.installment_number;
            if (num) installmentNumber = Number(num);
          }
        } catch (e) { /* ignore */ }
      }
    }
    if (!installmentNumber) return { ok: true };
    if (installmentNumber > plan.installment_count) return { ok: true };

    // Idempotence: check if this invoice was already counted
    if (existingAttempts.length > 0) {
      const existing = existingAttempts[0];
      if (existing.status === 'succeeded') return { ok: true }; // already counted

      // Fix: Update existing failed attempt to succeeded (don't create a 2nd)
      await svc.entities.PaymentAttempt.update(existing.id, {
        status: 'succeeded',
        stripe_payment_intent: invoice.payment_intent || '',
        error: '', // clear old error after success
      });
    } else {
      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: plan.inscription_id }, '-created_date', 50);
      const nextNum = (attempts.length || 0) + 1;
      await svc.entities.PaymentAttempt.create({
        inscription_id: plan.inscription_id,
        attempt_number: nextNum,
        mode: 'live',
        amount: (plan.installment_amounts_cents[installmentNumber - 1] || 0) / 100,
        currency: 'eur',
        stripe_payment_intent: invoice.payment_intent || '',
        stripe_invoice_id: invoice.id,
        status: 'succeeded',
        installment_number: installmentNumber,
        total_installments: plan.installment_count,
        installment_plan_id: plan.id,
      });
    }

    // Fix: Count distinct paid installments (not max(installmentNumber))
    const allSucceeded = await svc.entities.PaymentAttempt.filter({ inscription_id: plan.inscription_id, status: 'succeeded' }, '-created_date', 100);
    const distinctNumbers = new Set();
    for (const a of allSucceeded) {
      if (a.installment_plan_id === plan.id && a.installment_number) {
        distinctNumbers.add(a.installment_number);
      }
    }
    const newInstallmentsPaid = distinctNumbers.size;
    const newStatus = newInstallmentsPaid >= plan.installment_count ? 'completed' : 'active';
    await svc.entities.InstallmentPlan.update(plan.id, {
      installments_paid: newInstallmentsPaid,
      status: newStatus,
    });

    await recalcAmountPaid(svc, plan.inscription_id);
    await notifyPaid(deps, plan.inscription_id);

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.paid',
      resource: `inscription:${plan.inscription_id}`, result: 'ok',
      context: `installment=${installmentNumber}/${plan.installment_count}, invoice=${invoice.id}, event=${event.id}`,
    });
    return { ok: true };
  }

  // === invoice.payment_action_required (3DS) ===
  if (event.type === 'invoice.payment_action_required') {
    const invoice = obj;
    if (!invoice.subscription) return { ok: true };

    let plan = null;
    const planIdFromInvoice = getPlanIdFromInvoice(invoice);
    if (planIdFromInvoice) plan = await svc.entities.InstallmentPlan.get(planIdFromInvoice);
    if (!plan) plan = await findPlanBySubscription(deps, invoice.subscription);
    if (!plan) return { ok: true };

    // Fix: Strict matching — validate customer AND subscription
    if (invoice.customer && plan.stripe_customer_id && invoice.customer !== plan.stripe_customer_id) {
      return { ok: true };
    }
    if (plan.stripe_subscription_id && invoice.subscription !== plan.stripe_subscription_id) {
      return { ok: true };
    }

    // Fix 8: Use hosted_invoice_url (signed Stripe URL) — always present, unlike next_action redirect
    const nextActionUrl = invoice.hosted_invoice_url || '';

    await svc.entities.InstallmentPlan.update(plan.id, {
      status: 'action_required',
      next_action_url: nextActionUrl,
    });

    // Fix: Frozen installment number — check existing attempt for this invoice
    const existing = await svc.entities.PaymentAttempt.filter({ stripe_invoice_id: invoice.id }, '-created_date', 1);
    let installmentNumber = null;
    if (existing.length > 0 && existing[0].installment_number) {
      installmentNumber = existing[0].installment_number;
    } else {
      installmentNumber = getInstallmentNumberFromInvoice(invoice) || (plan.installments_paid + 1);
    }
    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.action_required',
      resource: `inscription:${plan.inscription_id}`, result: 'ok',
      context: `installment=${installmentNumber}, invoice=${invoice.id}, event=${event.id}`,
    });
    return { ok: true };
  }

  // === invoice.payment_failed ===
  if (event.type === 'invoice.payment_failed') {
    const invoice = obj;
    if (!invoice.subscription) return { ok: true };

    let plan = null;
    const planIdFromInvoice = getPlanIdFromInvoice(invoice);
    if (planIdFromInvoice) plan = await svc.entities.InstallmentPlan.get(planIdFromInvoice);
    if (!plan) plan = await findPlanBySubscription(deps, invoice.subscription);
    if (!plan) return { ok: true };

    // Fix: Strict matching — validate customer AND subscription
    if (invoice.customer && plan.stripe_customer_id && invoice.customer !== plan.stripe_customer_id) {
      return { ok: true };
    }
    if (plan.stripe_subscription_id && invoice.subscription !== plan.stripe_subscription_id) {
      return { ok: true };
    }

    if (plan.status === 'action_required') return { ok: true };

    await svc.entities.InstallmentPlan.update(plan.id, { status: 'failed' });

    // Fix: Frozen installment number — check existing attempt for this invoice
    const existing = await svc.entities.PaymentAttempt.filter({ stripe_invoice_id: invoice.id }, '-created_date', 1);
    let installmentNumber = null;
    if (existing.length > 0 && existing[0].installment_number) {
      installmentNumber = existing[0].installment_number;
    } else {
      installmentNumber = getInstallmentNumberFromInvoice(invoice) || (plan.installments_paid + 1);
    }
    const expectedCents = plan.installment_amounts_cents[installmentNumber - 1] || 0;

    // Fix: Update existing attempt instead of creating a 2nd
    if (existing.length === 0) {
      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: plan.inscription_id }, '-created_date', 50);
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
        error: 'Paiement echoue',
      });
    } else if (existing[0].status !== 'succeeded') {
      await svc.entities.PaymentAttempt.update(existing[0].id, {
        status: 'failed',
        error: 'Paiement echoue',
      });
    }

    await svc.entities.AuditLog.create({
      actor_id: 'stripe', action: 'installment.failed',
      resource: `inscription:${plan.inscription_id}`, result: 'error',
      context: `installment=${installmentNumber}, invoice=${invoice.id}, event=${event.id}`,
    });
    return { ok: true };
  }

  // === checkout.session.expired ===
  if (event.type === 'checkout.session.expired') {
    const attempts = await svc.entities.PaymentAttempt.filter({ stripe_session_id: obj.id, status: 'created' }, '-created_date', 10);
    for (const a of attempts) {
      await svc.entities.PaymentAttempt.update(a.id, { status: 'expired' });
    }
    if (attempts.length > 0 && attempts[0].installment_plan_id) {
      const plan = await svc.entities.InstallmentPlan.get(attempts[0].installment_plan_id);
      if (plan && plan.status === 'pending') {
        await svc.entities.InstallmentPlan.update(plan.id, { status: 'cancelled' });
      }
    }
    return { ok: true };
  }

  // === payment_intent.payment_failed ===
  if (event.type === 'payment_intent.payment_failed') {
    if (obj.invoice) return { ok: true }; // subscription invoice — handled by invoice.payment_failed

    const attempts = await svc.entities.PaymentAttempt.filter({ stripe_payment_intent: obj.id }, '-created_date', 10);
    for (const a of attempts) {
      if (a.status !== 'succeeded') {
        await svc.entities.PaymentAttempt.update(a.id, { status: 'failed' });
      }
    }
    return { ok: true };
  }

  return { ok: true };
}

export {
  STRIPE_API, API_VERSION, CONSENT_VERSION, CONSENT_TEXT, CARD3X_READY,
  splitAmount, addMonthsWithClamping, calculateInstallmentDates,
  verifyStripeEvent, stripeFetch, stripeGet,
  createRecurringPrices, createInstallmentSchedule, recalcAmountPaid,
  findPlanBySubscription, getInstallmentNumberFromInvoice, getPlanIdFromInvoice,
  handleStripeEvent,
};