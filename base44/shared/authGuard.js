import { isAdministrator as hasAdminAccess } from './accessRoles.js';
import { findOwnProfile } from './profileIdentity.js';
import { hasApprovedMemberAccess } from './memberApplicationPolicy.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    // Message de validation volontaire : peut être renvoyé à l'appelant.
    this.expose = true;
  }
}

/** Authentication failures are always denied before service-role access. */
export async function optionalUser(base44) {
  try {
    return await base44.auth.me();
  } catch (error) {
    if (error?.status === 401 || error?.status === 403 || error?.response?.status === 401 || error?.response?.status === 403) return null;
    throw error;
  }
}

export async function requireUser(base44) {
  const user = await optionalUser(base44);
  if (!user?.id) throw new HttpError(401, 'Authentification requise');
  return user;
}

export async function requireAdmin(base44) {
  const user = await requireUser(base44);
  if (!hasAdminAccess(user)) throw new HttpError(403, 'Accès réservé au bureau');
  const profile = await findOwnProfile(base44.asServiceRole, user);
  if (profile?.status === 'suspended' || profile?.deleted_at) throw new HttpError(403, 'Compte suspendu');
  return user;
}

/**
 * Verifies the caller is authenticated and, for non-admins, that their Profile
 * is not suspended or rejected. Always loads the caller's own Profile (or null).
 *
 * Ownership is resolved on owner_user_id only (see profileIdentity.js): the
 * profile an admin created for somebody else is never treated as the admin's.
 * Suspension takes effect server-side even if a stale tab remains open.
 */
export async function requireApplicant(base44) {
  const user = await requireUser(base44);
  const profile = await findOwnProfile(base44.asServiceRole, user);
  if(profile?.deleted_at || profile?.status === 'suspended') throw new HttpError(403, 'Compte suspendu');
  return {user, profile};
}

export async function requireActiveMember(base44) {
  const user = await requireUser(base44);

  const profile = await findOwnProfile(base44.asServiceRole, user);

  if ((!hasAdminAccess(user) && (!hasApprovedMemberAccess(profile) || user.member_access_approved === false)) || profile?.status === 'suspended' || profile?.deleted_at) {
    throw new HttpError(403, 'Compte suspendu ou refusé');
  }

  return { user, profile };
}
