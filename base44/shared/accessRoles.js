// Rôles d'administration explicites. Le champ User.access_role est verrouillé.
// Un ancien admin non migré conserve le niveau le moins privilégié, jamais super.
export const ADMIN_ROLES = ['super_administrateur', 'administrateur_membre', 'administrateur_bureau'];
export function adminRole(user) {
  if (!user?.id) return null;
  if (ADMIN_ROLES.includes(user.access_role)) return user.access_role;
  return !user.access_role && user.role === 'admin' ? 'administrateur_bureau' : null;
}
export const isAdministrator = (user) => adminRole(user) !== null;
export const canManageAdminRoles = (user) => adminRole(user) === 'super_administrateur';
export const canSuspendAccounts = (user) => ['super_administrateur', 'administrateur_membre'].includes(adminRole(user));
export function canAccountAction(user, action) {
  switch (action) {
    case 'list_admins': return isAdministrator(user);
    case 'set_admin_role':
    case 'invite_admin': return canManageAdminRoles(user);
    case 'suspend':
    case 'delete_profile': return canSuspendAccounts(user);
    case 'validate':
    case 'invalidate':
    case 'edit_member': return isAdministrator(user);
    default: return false;
  }
}
