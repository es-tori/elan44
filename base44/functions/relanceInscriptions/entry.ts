import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';

const THRESHOLD_HOURS = 48;

export default async function (req) {
  try {
    // Protect: shared secret required — prevents strangers from triggering mass emails
    const expectedSecret = secrets.get('RELANCE_CRON_SECRET');
    const providedSecret = req.headers.get('x-cron-secret') || new URL(req.url).searchParams.get('secret');
    if (!expectedSecret || providedSecret !== expectedSecret) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;

    const now = new Date();
    const threshold = new Date(now.getTime() - THRESHOLD_HOURS * 60 * 60 * 1000);

    const origin = req.headers.get('origin') || req.headers.get('referer') || 'https://ofac.app';

    // Dossiers en attente (incomplets)
    const inscriptions = await svc.entities.Inscription.filter({ status: 'pending' }, '-created_date', 500);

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

      const link = `${origin}/inscription/suivi`;
      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
          <h2 style="color: #b45309;">Rappel : votre dossier d'inscription est incomplet</h2>
          <p>Bonjour ${ins.first_name || ''},</p>
          <p>Votre dossier d'inscription <strong>${ins.reference || ''}</strong> est toujours en attente de finalisation. Il semble que vous n'ayez pas terminé votre inscription.</p>
          <p>Pensez à compléter votre dossier dès que possible afin de ne pas perdre votre place.</p>
          <p style="margin: 24px 0;">
            <a href="${link}" style="display: inline-block; background: #b45309; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Suivre mon dossier</a>
          </p>
          <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : ${link}</p>
          <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
        </div>
      `;

      try {
        await svc.integrations.Core.SendEmail({
          to: ins.email,
          subject: 'Rappel : votre dossier d\'inscription est incomplet',
          html,
        });
        await svc.entities.Relance.create({
          inscription_id: ins.id,
          sent_date: now.toISOString(),
          method: 'email',
          status: 'sent',
        });
        sent++;
      } catch (e) {
        await svc.entities.Relance.create({
          inscription_id: ins.id,
          sent_date: now.toISOString(),
          method: 'email',
          status: 'failed',
        });
        failed++;
      }
    }

    return Response.json({ sent, skipped, failed, total: inscriptions.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}