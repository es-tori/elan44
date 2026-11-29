import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireAdmin } from '../../shared/authGuard.js';
import { adminRole, canAccountAction } from '../../shared/accessRoles.js';
import { allowedAdminAssignment, profileAccount } from '../../shared/accountPermissions.js';
import { errorResponse } from '../../shared/publicError.js';

const list = r => Array.isArray(r) ? r : r?.items || [];
const fail = (status, error) => Response.json({ error }, { status });
const summary = u => ({ id: u.id, email: u.email, full_name: u.full_name, access_role: adminRole(u), role: u.role, created_date: u.created_date });
export default async function(req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const actor = await requireAdmin(base44);
    const body = await req.json().catch(() => ({}));
    if (!canAccountAction(actor, body.action)) return fail(403, 'Action non autorisée');
    const svc = base44.asServiceRole;
    if (body.action === 'list_admins') {
      const users = [];
      for (let skip = 0; ; skip += 200) {
        const page = list(await svc.entities.User.filter({}, '-created_date', 200, skip));
        users.push(...page.filter(u => adminRole(u) || u.role === 'admin').map(summary));
        if (page.length < 200) break;
      }
      return Response.json({ users });
    }
    if (body.action === 'set_admin_role') {
      if (typeof body.user_id !== 'string' && typeof body.email !== 'string') return fail(400, 'Compte requis');
      const target = body.user_id ? await svc.entities.User.get(body.user_id) : list(await svc.entities.User.filter({ email: body.email.trim().toLowerCase() }, '-created_date', 2))[0];
      if (!target) return fail(404, 'Le compte doit être créé avant de lui attribuer un rôle');
      if (!allowedAdminAssignment(actor, target, body.access_role)) return fail(403, 'Attribution non autorisée');
      // Technical admin would bypass the application policy through User/invite
      // APIs. Both subordinate levels must remain technical users.
      const updated = await svc.entities.User.update(target.id, { role: 'user', access_role: body.access_role });
      if (updated.role !== 'user') return fail(409, 'Un droit administrateur hérité doit être retiré dans Base44');
      return Response.json({ ok: true, user: summary(updated) });
    }
    if (body.action === 'invite_admin') {
      if (!['administrateur_bureau', 'administrateur_membre'].includes(body.access_role) || typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return fail(400, 'Invitation invalide');
      const email = body.email.trim().toLowerCase();
      const existing = list(await svc.entities.User.filter({ email }, '-created_date', 2));
      if (existing.length) return fail(409, 'Compte existant : utilisez son identifiant pour attribuer le rôle');
      await svc.users.inviteUser(email, 'user');
      // The invitation alone grants no administration rights. Once the account
      // exists the super administrator explicitly assigns bureau or membre.
      return Response.json({ ok: true, role_assignment_required: true });
    }
    if (body.action === 'delete_profile') {
      if (typeof body.profile_id !== 'string') return fail(400, 'Profil requis');
      const profile = await svc.entities.Profile.get(body.profile_id);
      const target = await profileAccount(svc, profile);
      if (adminRole(target) || target?.role === 'admin' || profile.business_role === 'permanent' || profile.status !== 'rejected') return fail(403, 'Suppression non autorisée');
      if(profile.application_history?.length) return fail(409,'Ce dossier possède un historique de décisions à conserver. Sa suppression nécessite un traitement distinct.');
      await svc.entities.Profile.delete(profile.id);
      return Response.json({ ok: true });
    }
    return fail(403, 'Action non autorisée');
  } catch (error) { return errorResponse(error, 'manageAccounts'); }
}
