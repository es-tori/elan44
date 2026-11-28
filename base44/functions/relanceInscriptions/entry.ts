import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { sendGmail } from '../../shared/gmailSend.js';
import { errorResponse } from '../../shared/publicError.js';
import { loadTemplate, renderTemplate, buildVars, DEFAULT_TEMPLATES } from '../../shared/inscriptionEmails.js';
import { resolveAppOrigin } from '../../shared/appOrigin.js';
import { templateAttachments } from '../../shared/emailAttachments.js';

const THRESHOLD_HOURS = 48;

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    // Maintenance job (sends reminders + retention purge): reserved to an admin
    // caller. The scheduled workflow runs it as an app admin, so an anonymous
    // HTTP call can no longer trigger mass emails or the purge.
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const svc = base44.asServiceRole;

    const now = new Date();
    const threshold = new Date(now.getTime() - THRESHOLD_HOURS * 60 * 60 * 1000);
    const origin = resolveAppOrigin(req);

    // Dossiers en attente (incomplets), non supprimés
    const inscriptions = await svc.entities.Inscription.filter({ status: 'pending', deleted_at: { $exists: false } }, '-created_date', 500);

    // Relances déjà envoyées (uniquement de kind relance, pour éviter les doublons)
    const sentRelances = await svc.entities.Relance.filter({ status: 'sent', kind: 'relance' }, '-sent_date', 500);
    const alreadyReminded = new Set(sentRelances.map((r) => r.inscription_id));

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const ins of inscriptions) {
      if (alreadyReminded.has(ins.id)) { skipped++; continue; }
      const created = new Date(ins.created_date);
      if (created > threshold) { skipped++; continue; }

      const stage = ins.stage_id ? await svc.entities.Stage.get(ins.stage_id).catch(() => null) : null;
      const tpl = await loadTemplate(svc, 'relance', stage?.subtype) || DEFAULT_TEMPLATES.relance;
      const vars = buildVars(ins, origin, stage);
      const { subject, html } = renderTemplate(tpl, vars);
      const attachments = await templateAttachments(svc, tpl);

      try {
        await sendGmail(base44, { to: ins.email, subject, html, attachments });
        await svc.entities.Relance.create({
          inscription_id: ins.id,
          sent_date: now.toISOString(),
          method: 'email',
          status: 'sent',
          kind: 'relance',
          trigger: 'auto',
        });
        sent++;
      } catch (e) {
        await svc.entities.Relance.create({
          inscription_id: ins.id,
          sent_date: now.toISOString(),
          method: 'email',
          status: 'failed',
          kind: 'relance',
          trigger: 'auto',
        });
        failed++;
      }
    }

    // Purge automatique : inscriptions supprimées depuis plus de 30 jours
    const purgeCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    try {
      await svc.entities.Inscription.deleteMany({ deleted_at: { $lt: purgeCutoff.toISOString() } });
    } catch (e) { /* ignore purge errors */ }

    return Response.json({ sent, skipped, failed, total: inscriptions.length });
  } catch (error) {
    return errorResponse(error, 'relanceInscriptions');
  }
}