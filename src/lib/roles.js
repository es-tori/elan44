export { isAdministrator as isAdmin, isAdministrator as isBureau, adminRole, canManageAdminRoles, canSuspendAccounts } from './accessRoles';
import { isAdministrator as isAdmin } from './accessRoles';

export const BUSINESS_ROLES = [
  { value: 'formateur', label: 'Formateur / Formatrice' },
  { value: 'directeur', label: 'Directeur / Directrice' },
  { value: 'permanent', label: 'Bureau / Permanent' },
];

// Civilités saisies dans l'application.
const FEMININE_CIVILITIES = ['Mme', 'Mme.', 'Madame', 'Mlle', 'Mlle.'];
const MASCULINE_CIVILITIES = ['M.', 'M', 'Monsieur'];

export const isFeminine = (civility) =>
  FEMININE_CIVILITIES.includes(String(civility || '').trim());

// Rôle accordé à la civilité : « Formatrice » / « Directrice » pour une femme,
// « Formateur » / « Directeur » pour un homme, libellé neutre si la civilité
// n'est pas renseignée.
const GENDERED_ROLES = {
  formateur: { masculine: 'Formateur', feminine: 'Formatrice' },
  directeur: { masculine: 'Directeur', feminine: 'Directrice' },
};

export const businessRoleLabel = (r, civility) => {
  const neutral = BUSINESS_ROLES.find((b) => b.value === r)?.label || r || '';
  const gendered = GENDERED_ROLES[r];
  if (!gendered) return neutral;
  const value = String(civility || '').trim();
  if (FEMININE_CIVILITIES.includes(value)) return gendered.feminine;
  if (MASCULINE_CIVILITIES.includes(value)) return gendered.masculine;
  return neutral;
};

// Rôles métier accessibles selon le type de compte :
// - un compte bureau (admin) est toujours « permanent »
// - un compte membre (user) choisit entre formateur et directeur
export const rolesForUser = (user, civility) =>
  isAdmin(user)
    ? [{ value: 'permanent', label: 'Bureau / Permanent' }]
    : [
        { value: 'formateur', label: businessRoleLabel('formateur', civility) },
        { value: 'directeur', label: businessRoleLabel('directeur', civility) },
      ];
