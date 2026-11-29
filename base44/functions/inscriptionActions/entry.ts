import { previewConvocations, sendConvocations } from '../../shared/convocations.js';
import { updatePaymentWithRegistration } from '../../shared/inscriptionPaymentDates.js';
import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';
import { sendGmail } from '../../shared/gmailSend.js';
import { templateAttachments } from '../../shared/emailAttachments.js';
import { loadTemplate, renderTemplate, buildVars, DEFAULT_TEMPLATES } from '../../shared/inscriptionEmails.js';
import { resolveAppOrigin } from '../../shared/appOrigin.js';
import { sendPaidInvoice } from '../../shared/invoice.js';
import { buildFichePdfBase64 } from '../../shared/fichePdf.js';

async function sendTemplateEmail(base44, svc, key, ins, origin, stage) {
  const vars = buildVars(ins, origin, stage);
  const tpl = await loadTemplate(svc, key, stage?.subtype) || DEFAULT_TEMPLATES[key];
  if (!tpl) throw new Error(`Modèle d'email introuvable: ${key}`);
  const { subject, html } = renderTemplate(tpl, vars);
  // La confirmation de pré-inscription porte la fiche d'inscription en PDF.
  // Un échec de génération n'empêche jamais l'envoi du message.
  const attachments = [];
  if (key === 'validation') {
    try {
      const base64 = await buildFichePdfBase64(svc, ins, stage);
      attachments.push({ filename: `fiche-inscription-${ins.reference}.pdf`, contentType: 'application/pdf', base64 });
    } catch (e) {
      console.error('[inscriptionActions] fiche PDF non générée');
    }
  }
  // Documents déposés sur le modèle (ils varient selon le type de stage).
  attachments.push(...(await templateAttachments(svc, tpl)));
  await sendGmail(base44, { to: ins.email, subject, html, attachments });
}

const KIND_BY_ACTION = { validate: 'validation', relance: 'relance', convocation: 'convocation' };

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);
    const body = await req.json();
    const { action, inscription_id } = body;
    if (!inscription_id || !action) {
      return Response.json({ error: 'Paramètres manquants' }, { status: 400 });
    }
    const known = KIND_BY_ACTION[action] || ['encaisser', 'facture'].includes(action);
    if (!known) {
      return Response.json({ error: 'Action inconnue' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    let ins;
    try {
      ins = await svc.entities.Inscription.get(inscription_id);
    } catch (e) {
      return Response.json({ error: 'Introuvable' }, { status: 404 });
    }
    if (ins.deleted_at) return Response.json({ error: 'Dossier supprimé' }, { status: 410 });

    const origin = resolveAppOrigin(req);
    if (action === 'convocation') {
      const preview = await previewConvocations(base44, ins.stage_id, inscription_id);
      const batch = await sendConvocations(base44, { stageId: ins.stage_id, inscriptionIds: [inscription_id], version: preview.version }, origin);
      const result = batch.results[0];
      return Response.json({ ok: result?.status === 'sent', status: result?.status || 'skipped', convocation: result });
    }
    const now = new Date().toISOString();

    // --- Encaissement hors ligne : le moyen de paiement est choisi par le bureau,
    // puis la facture acquittée est générée/mise à jour et envoyée ---
    if (action === 'encaisser') {
      const contract = Number(ins.contract_amount || 0);
      const asked = body.amount != null ? Number(body.amount) : contract;
      if (!Number.isFinite(asked) || asked < 0) {
        return Response.json({ error: 'Montant invalide' }, { status: 400 });
      }
      const amountPaid = contract > 0 ? Math.min(asked, contract) : asked;
      const patch = { amount_paid: amountPaid };
      if (body.payment_method) patch.payment_method = String(body.payment_method).slice(0, 60);
      await updatePaymentWithRegistration(svc, ins, patch);

      await svc.entities.AuditLog.create({
        actor_id: user.id,
        actor_email: user.email,
        action: 'inscription.payment_recorded',
        resource: `inscription:${inscription_id}`,
        result: 'ok',
        context: `montant=${amountPaid}, moyen=${patch.payment_method || ins.payment_method || ''}`,
      }).catch(() => null);

      const invoice = await sendPaidInvoice({ svc, inscriptionId: inscription_id, trigger: 'encaissement' });
      return Response.json({ ok: true, amount_paid: amountPaid, invoice });
    }

    // --- Renvoi / mise à jour manuelle de la facture acquittée ---
    if (action === 'facture') {
      const invoice = await sendPaidInvoice({ svc, inscriptionId: inscription_id, trigger: 'bureau', force: true });
      return Response.json({ ok: invoice.sent, invoice });
    }

    const templateKey = KIND_BY_ACTION[action];

    let stage = null;
    if (ins.stage_id) {
      try { stage = await svc.entities.Stage.get(ins.stage_id); } catch (e) { stage = null; }
    }

    let invoice = null;
    if (action === 'validate') {
      await svc.entities.Inscription.update(inscription_id, { status: 'validated' });
      // Si le dossier est déjà entièrement réglé, la facture part avec la validation
      invoice = await sendPaidInvoice({ svc, inscriptionId: inscription_id, trigger: 'validation' });
    }

    let status = 'sent';
    try {
      await sendTemplateEmail(base44, svc, templateKey, ins, origin, stage);
    } catch (e) {
      status = 'failed';
    }

    const relance = await svc.entities.Relance.create({
      inscription_id,
      sent_date: now,
      method: 'email',
      status,
      kind: templateKey,
      trigger: 'manual',
    });

    return Response.json({ ok: true, status, relance, invoice });
  } catch (error) {
    return errorResponse(error, 'inscriptionActions');
  }
}