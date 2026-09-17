export const isAdmin = (user) => user?.role === 'admin';
export const isBureau = (user) => user?.role === 'admin';

export const BUSINESS_ROLES = [
  { value: 'formateur', label: 'Formateur / Formatrice' },
  { value: 'directeur', label: 'Directeur / Directrice' },
  { value: 'permanent', label: 'Bureau / Permanent' },
];

export const businessRoleLabel = (r) =>
  BUSINESS_ROLES.find((b) => b.value === r)?.label || r || '';

// Rôles métier accessibles selon le type de compte :
// - un compte bureau (admin) est toujours « permanent »
// - un compte membre (user) choisit entre formateur et directeur
export const rolesForUser = (user) =>
  isAdmin(user)
    ? [{ value: 'permanent', label: 'Bureau / Permanent' }]
    : [
        { value: 'formateur', label: 'Formateur / Formatrice' },
        { value: 'directeur', label: 'Directeur / Directrice' },
      ];