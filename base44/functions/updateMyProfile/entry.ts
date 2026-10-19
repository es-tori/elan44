import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const SELF_FIELDS = ['first_name', 'last_name', 'phone', 'parcours', 'avatar_url', 'civility'];
const SELF_ROLES = ['formateur', 'directeur'];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;
    const profiles = await svc.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1);
    const profile = profiles[0];

    const fields = {};
    if (body.fields && typeof body.fields === 'object') {
      for (const k of SELF_FIELDS) {
        if (body.fields[k] !== undefined) fields[k] = body.fields[k];
      }
    }

    if (profile) {
      const updated = await svc.entities.Profile.update(profile.id, fields);
      return Response.json({ ok: true, profile: updated });
    }

    if (!body.fields || !body.fields.first_name || !body.fields.last_name) {
      return Response.json({ error: 'Prénom et nom requis' }, { status: 400 });
    }
    const isAdmin = user.role === 'admin';
    const role = isAdmin
      ? 'permanent'
      : (SELF_ROLES.includes(body.fields.business_role) ? body.fields.business_role : 'formateur');
    const created = await svc.entities.Profile.create({
      ...fields,
      email: user.email,
      business_role: role,
      status: isAdmin ? 'active' : 'pending',
    });
    return Response.json({ ok: true, profile: created });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}