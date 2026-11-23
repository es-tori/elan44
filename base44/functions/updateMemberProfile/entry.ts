import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { errorResponse } from '../../shared/publicError.js';

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const body = await req.json();
    const { profile_id, fields, notify_title, notify_body } = body || {};
    if (!profile_id || !fields || typeof fields !== 'object') {
      return Response.json({ error: 'Paramètres invalides' }, { status: 400 });
    }

    // Champs modifiables depuis la fiche. L'appartenance du profil
    // (owner_user_id), l'identifiant et les marqueurs d'audit ne sont jamais
    // acceptés depuis l'appelant : sinon une fiche pourrait être réattribuée à
    // un autre compte.
    const EDITABLE = ['first_name', 'last_name', 'email', 'phone', 'civility', 'business_role', 'status', 'parcours', 'avatar_url', 'change_password_required'];
    const clean = {};
    for (const k of EDITABLE) {
      if (fields[k] !== undefined) clean[k] = fields[k];
    }
    if (!Object.keys(clean).length) {
      return Response.json({ error: 'Aucun champ modifiable fourni' }, { status: 400 });
    }
    if (clean.status !== undefined && !['pending', 'active', 'rejected', 'suspended'].includes(clean.status)) {
      return Response.json({ error: 'Statut invalide' }, { status: 400 });
    }
    if (clean.business_role !== undefined && !['formateur', 'directeur', 'permanent'].includes(clean.business_role)) {
      return Response.json({ error: 'Rôle invalide' }, { status: 400 });
    }

    const updated = await base44.entities.Profile.update(profile_id, clean);

    const recipientId = updated.owner_user_id || null;
    const shouldNotify = !!notify_title && (!!recipientId || !!updated.email);
    if (shouldNotify) {
      const tasks = [];
      if (recipientId) {
        tasks.push(base44.entities.Notification.create({
          recipient_id: recipientId,
          sender_id: user.id,
          type: 'profile_change',
          title: notify_title,
          body: notify_body || '',
          is_read: false,
        }));
      }
      if (updated.email) {
        tasks.push(base44.asServiceRole.integrations.Core.SendEmail({
          to: updated.email,
          subject: notify_title,
          body: (notify_body || '') + "\n\n— L'équipe Élan",
        }));
      }
      await Promise.allSettled(tasks);
    }

    return Response.json({ ok: true, profile: { id: updated.id, status: updated.status } });
  } catch (error) {
    return errorResponse(error, 'updateMemberProfile');
  }
}