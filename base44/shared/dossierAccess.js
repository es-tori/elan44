import { HttpError } from './authGuard.js';

export function textField(value, max = 200, name = 'paramètre') {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new HttpError(400, `Champ ${name} invalide`);
  }
  return value.trim();
}

export function equalToken(value, expected) {
  if (typeof value !== 'string' || typeof expected !== 'string' || value.length < 16 || value.length > 200 || value.length !== expected.length) return false;
  const a = new TextEncoder().encode(value), b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ (b[i] || 0);
  return difference === 0;
}

export async function requireDossierAccess(svc, body, { emailRequired = true } = {}) {
  const reference = textField(body.reference, 64, 'référence');
  const email = emailRequired ? textField(body.email, 254, 'email') : null;
  // Never query private data with missing or object-valued credentials.
  if (typeof body.access_token !== 'string' || body.access_token.length < 16 || body.access_token.length > 200) {
    throw new HttpError(403, 'Lien de suivi requis : ouvrez le lien reçu par email.');
  }
  const query = emailRequired ? { reference, email } : { reference };
  const rows = await svc.entities.Inscription.filter(query, '-created_date', 1);
  const inscription = (Array.isArray(rows) ? rows : rows?.items || [])[0];
  if (!inscription || inscription.deleted_at || !equalToken(body.access_token, inscription.access_token)) {
    throw new HttpError(403, 'Accès au dossier refusé');
  }
  return inscription;
}
