// Shared rules for stage expense proofs (justificatifs de frais).
// The server (base44/functions/stageFraisJustificatif) is authoritative; these
// helpers only drive labels and a friendly pre-check in the browser.

export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 Mo
export const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg'];
export const ACCEPTED_MIME = ['application/pdf', 'image/png', 'image/jpeg'];
export const ACCEPT_ATTR = 'application/pdf,image/png,image/jpeg';

export const FRAIS_STATUS = {
  a_verifier: { label: 'À vérifier', className: 'bg-amber-100 text-amber-700' },
  valide: { label: 'Validé', className: 'bg-green-100 text-green-700' },
  refuse: { label: 'Refusé', className: 'bg-red-100 text-red-700' },
  // Legacy value kept for records written before the "Refusé" status existed.
  remplacement_demande: { label: 'Refusé', className: 'bg-red-100 text-red-700' },
};

// A frais only counts as validated when a Permanent actually reviewed it,
// so a status set outside the review flow can never pass as validated.
export function effectiveFraisStatus(frais) {
  if (!frais) return 'a_verifier';
  if (frais.status === 'valide' && frais.reviewed_at) return 'valide';
  if (frais.status === 'refuse' || frais.status === 'remplacement_demande') return 'refuse';
  return 'a_verifier';
}

export const isRefused = (frais) => effectiveFraisStatus(frais) === 'refuse';

export function fraisStatusMeta(frais) {
  const key = effectiveFraisStatus(frais);
  return { key, ...FRAIS_STATUS[key] };
}

export function hasJustificatif(frais) {
  return !!(frais && (frais.justificatif_uri || (frais.justificatif_url && !String(frais.justificatif_url).startsWith('http'))));
}

// Client-side pre-check: returns an error message or null.
export function validateJustificatifFile(file) {
  if (!file) return 'Aucun fichier sélectionné.';
  const name = (file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() : '';
  if (!ALLOWED_EXTENSIONS.includes(ext)) return 'Seuls les formats PDF, PNG et JPEG sont acceptés.';
  if (!ACCEPTED_MIME.includes(file.type)) return 'Le type du fichier n’est pas autorisé (PDF, PNG ou JPEG).';
  if (file.size <= 0) return 'Le fichier est vide.';
  if (file.size > MAX_FILE_SIZE) return 'Le fichier dépasse la taille maximale de 5 Mo.';
  return null;
}