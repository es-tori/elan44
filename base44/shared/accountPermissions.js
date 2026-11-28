import { isAdministrator, canManageAdminRoles, canSuspendAccounts } from './accessRoles.js';

export const MEMBER_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'civility', 'business_role', 'status', 'parcours', 'avatar_url', 'change_password_required'];
export function allowedProfileChange(actor, target, profile, fields) {
  if (!isAdministrator(actor) || !profile || !fields || Array.isArray(fields)) return false;
  if (Object.keys(fields).some(k => !MEMBER_FIELDS.includes(k))) return false;
  const adminTarget = (isAdministrator(target) || target?.role === 'admin') || profile.business_role === 'permanent';
  if (adminTarget && !canSuspendAccounts(actor)) return false;
  // Profile.business_role must never serve as a path to administrator access.
  if (fields.business_role !== undefined && fields.business_role !== profile.business_role &&
      (adminTarget || fields.business_role === 'permanent')) return false;
  if (fields.status !== undefined && fields.status !== profile.status && !canSuspendAccounts(actor)) return false;
  if (profile.deleted_at) return false;
  return true;
}
export function allowedValidation(actor, target, profile) {
  return isAdministrator(actor) && !!profile && !profile.deleted_at &&
    !isAdministrator(target) && target?.role !== 'admin' && ['formateur', 'directeur'].includes(profile.business_role) &&
    profile.status !== 'suspended';
}
export function allowedAdminAssignment(actor, target, role) {
  return canManageAdminRoles(actor) && !!target?.id && target.id !== actor.id &&
    target.access_role !== 'super_administrateur' &&
    ['administrateur_bureau', 'administrateur_membre'].includes(role);
}
export async function profileAccount(svc, profile) {
  // Unowned profiles are also checked by email: a detached admin profile must
  // never become a way for the bureau to suspend an administrator.
  const list = r => Array.isArray(r) ? r : r?.items || [];
  if (profile.owner_user_id) return svc.entities.User.get(profile.owner_user_id);
  if (!profile.email) return null;
  const users = list(await svc.entities.User.filter({ email: profile.email }, '-created_date', 50));
  return users.find(isAdministrator) || users[0] || null;
}
