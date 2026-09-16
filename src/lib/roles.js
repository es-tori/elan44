export const isAdmin = (user) => user?.role === 'admin';

export const BUSINESS_ROLES = [
  { value: 'formateur', label: 'Formateur / Formatrice' },
  { value: 'directeur', label: 'Directeur / Directrice' },
  { value: 'permanent', label: 'Bureau / Permanent' },
];

export const businessRoleLabel = (r) =>
  BUSINESS_ROLES.find((b) => b.value === r)?.label || r || '';