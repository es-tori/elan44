import { editApplicationProfile, memberDossier } from '../../shared/memberDossier.js';
import { allowedProfileChange, allowedValidation, profileAccount } from '../../shared/accountPermissions.js';
import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { errorResponse } from '../../shared/publicError.js';

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const body = await req.json().catch(() => ({}));
    const { profile_id, fields, notify_title, notify_body } = body || {};
    if (!profile_id || !fields || typeof fields !== 'object') {
      return Response.json({ error: 'Paramètres invalides' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    const current = await svc.entities.Profile.get(profile_id).catch(e => e.status === 404 ? null : Promise.reject(e));
    if (!current) return Response.json({ error: 'Profil introuvable' }, { status: 404 });
    const target = await profileAccount(svc, current);
    let updated;
    if (body.action === 'validate' || body.action === 'invalidate') {
      if (Object.keys(fields).length || !allowedValidation(user, target, current)) {
        return Response.json({ error: 'Validation non autorisée' }, { status: 403 });
      }
      await memberDossier(base44,{...body,action:body.action==='validate'?'approve':'refuse'});
      updated = await svc.entities.Profile.get(profile_id);
    } else {
    if (body.action && body.action !== 'edit') return Response.json({ error: 'Action inconnue' }, { status: 400 });
    if (!allowedProfileChange(user, target, current, fields)) {
      return Response.json({ error: 'Modification non autorisée' }, { status: 403 });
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

    if(['formateur','directeur'].includes(current.business_role)) {
      if(clean.status && ['active','rejected'].includes(clean.status) && clean.status!==current.status && !(clean.status==='active'&&current.status==='suspended'&&(current.validation_status==='validated'||current.validation_status==null))) return Response.json({error:'Utilisez la décision commentée sur la demande.'},{status:400});
      if(clean.business_role && clean.business_role!==current.business_role) return Response.json({error:'Le changement de profil nécessite une nouvelle demande avec les diplômes requis.'},{status:400});
    }
    updated = await editApplicationProfile(svc,current,user,clean);
    }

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
