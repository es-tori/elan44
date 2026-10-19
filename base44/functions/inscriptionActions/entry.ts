import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sendGmail } from '../../shared/gmailSend.js';
import { loadTemplate, renderTemplate, buildVars, DEFAULT_TEMPLATES } from '../../shared/inscriptionEmails.js';

async function sendTemplateEmail(base44, svc, key, ins, origin, stage) {
  const vars = buildVars(ins, origin, stage);
  const tpl = await loadTemplate(svc, key) || DEFAULT_TEMPLATES[key];
  if (!tpl) throw new Error(`Modèle d'email introuvable: ${key}`);
  const { subject, html } = renderTemplate(tpl, vars);
  await sendGmail(base44, { to: ins.email, subject, html });
}

const KIND_BY_ACTION = { validate: 'validation', relance: 'relance', convocation: 'convocation' };

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const body = await req.json();
    const { action, inscription_id } = body;
    if (!inscription_id || !action) {
      return Response.json({ error: 'Paramètres manquants' }, { status: 400 });
    }
    const templateKey = KIND_BY_ACTION[action];
    if (!templateKey) {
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

    const origin = req.headers.get('origin') || req.headers.get('referer') || 'https://elan-training-hub.base44.app';
    const now = new Date().toISOString();

    let stage = null;
    if (ins.stage_id) {
      try { stage = await svc.entities.Stage.get(ins.stage_id); } catch (e) { stage = null; }
    }

    if (action === 'validate') {
      await svc.entities.Inscription.update(inscription_id, { status: 'validated' });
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

    return Response.json({ ok: true, status, relance });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}