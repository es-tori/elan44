import { editApplicationProfile } from '../../shared/memberDossier.js';
import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireApplicant } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';

const SELF_FIELDS = ['first_name', 'last_name', 'phone', 'parcours', 'avatar_url', 'civility'];
const SELF_ROLES = ['formateur', 'directeur'];

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const { user, profile } = await requireApplicant(base44);

    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;

    const fields = {};
    if (body.fields && typeof body.fields === 'object') {
      for (const k of SELF_FIELDS) {
        if (body.fields[k] !== undefined) fields[k] = body.fields[k];
      }
    }

    if (profile) {
      if(!hasAdminAccess(user)&&body.fields?.business_role!==undefined){
        if(!SELF_ROLES.includes(body.fields.business_role)) return Response.json({error:'Profil invalide'},{status:400});
        fields.business_role=body.fields.business_role;
      }
      const updated = await editApplicationProfile(svc,profile,user,fields);
      return Response.json({ ok: true, profile: updated });
    }

    if (!body.fields || !body.fields.first_name || !body.fields.last_name) {
      return Response.json({ error: 'Prénom et nom requis' }, { status: 400 });
    }
    const isAdmin = hasAdminAccess(user);
    const role = isAdmin
      ? 'permanent'
      : (SELF_ROLES.includes(body.fields.business_role) ? body.fields.business_role : 'formateur');
    const created = await svc.entities.Profile.create({
      ...fields,
      owner_user_id: user.id,
      email: user.email,
      business_role: role,
      status: isAdmin ? 'active' : 'pending',
    });
    return Response.json({ ok: true, profile: created });
  } catch (error) {
    return errorResponse(error, 'updateMyProfile');
  }
}