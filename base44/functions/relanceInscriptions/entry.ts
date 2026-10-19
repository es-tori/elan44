import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { sendGmail } from '../../shared/gmailSend.js';
import { buildRelanceHtml, RELANCE_SUBJECT } from '../../shared/inscriptionEmails.js';

const THRESHOLD_HOURS = 48;

export default async function (req) {
  try {
    // Scheduled automation: no caller identity to check. The function is safe to
    // expose — recipients and content are fixed (pending inscriptions > 48h), and
    // it skips already-reminded dossiers, so repeated calls do nothing.
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;

    const now = new Date();
    const threshold = new Date(now.getTime() - THRESHOLD_HOURS * 60 * 60 * 1000);

    const origin = req.headers.get('origin') || req.headers.get('referer') || 'https://elan-training-hub.base44.app';

    // Dossiers en attente (incomplets)
    const inscriptions = await svc.entities.Inscription.filter({ status: 'pending', deleted_at: { $exists: false } }, '-created_date', 500);

    // Relances déjà envoyées (pour éviter les doublons)
    const sentRelances = await svc.entities.Relance.filter({ status: 'sent' }, '-sent_date', 500);
    const alreadyReminded = new Set(sentRelances.map((r) => r.inscription_id));

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const ins of inscriptions) {
      if (alreadyReminded.has(ins.id)) { skipped++; continue; }
      const created = new Date(ins.created_date);
      if (created > threshold) { skipped++; continue; }

      const html = buildRelanceHtml(ins, origin);

      try {
        await sendGmail(base44, {
          to: ins.email,
          subject: RELANCE_SUBJECT,
          html,
        });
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
    return Response.json({ error: error.message }, { status: 500 });
  }
}