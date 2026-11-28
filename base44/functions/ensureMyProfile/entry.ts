import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { requireUser } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { findOwnProfile } from '../../shared/profileIdentity.js';
import { errorResponse } from '../../shared/publicError.js';

// Garantit qu'un compte possède toujours exactement une fiche qui lui
// appartient (owner_user_id). Un membre sans fiche reçoit une demande « en
// attente » visible dans « Formateurs » ; un compte bureau reçoit une fiche
// « permanent » active, gérée dans « Comptes ».
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);

    const svc = base44.asServiceRole;
    const existing = await findOwnProfile(svc, user);
    if (existing) return Response.json({ created: false, profile: existing });

    const isAdmin = hasAdminAccess(user);
    const parts = String(user.full_name || '').trim().split(/\s+/).filter(Boolean);
    const created = await svc.entities.Profile.create({
      first_name: parts[0] || String(user.email || '').split('@')[0] || 'Compte',
      last_name: parts.slice(1).join(' ') || '—',
      email: user.email,
      owner_user_id: user.id,
      business_role: isAdmin ? 'permanent' : 'formateur',
      status: isAdmin ? 'active' : 'pending',
    });
    return Response.json({ created: true, profile: created });
  } catch (error) {
    return errorResponse(error, 'ensureMyProfile');
  }
}