// Shared rules for stage expense proof files (justificatifs de frais).
// Used by the backend functions stageFrais (create) and stageFraisJustificatif
// (replace / sign). The server is authoritative: the file metadata is never
// trusted, the stored bytes are read back and sniffed.

export const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo

export const ALLOWED_MIME = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
};

export const CATEGORIES = ['Transport', 'Alimentation', 'Matériel pédagogique', 'Autres'];

export function normalizeExt(name) {
  const clean = String(name || '').toLowerCase();
  return clean.includes('.') ? clean.split('.').pop() : '';
}

export function sniffKind(buffer) {
  const b = new Uint8Array(buffer);
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
}

export function checkDeclared(fileName, mime, size) {
  if (!fileName) return 'Le justificatif est obligatoire (PDF, PNG ou JPEG, 5 Mo max).';
  const ext = normalizeExt(fileName);
  if (!ALLOWED_MIME[ext]) return 'Extension non autorisée : PDF, PNG ou JPEG uniquement.';
  if (!ALLOWED_MIME[ext].includes(String(mime || ''))) return 'Type MIME non autorisé pour cette extension.';
  const declared = Number(size);
  if (!Number.isFinite(declared) || declared <= 0) return 'Taille du fichier invalide.';
  if (declared > MAX_SIZE) return 'Le fichier dépasse 5 Mo.';
  return null;
}

/**
 * Verifies a private storage file is really a PDF/PNG/JPEG and returns its
 * real byte size. Returns { error } or { size }.
 */
export async function verifyStoredProof(svc, { file_uri, file_name, mime, size }) {
  if (!file_uri || typeof file_uri !== 'string') {
    return { error: 'Le justificatif est obligatoire (PDF, PNG ou JPEG, 5 Mo max).' };
  }
  if (String(file_uri).startsWith('http')) {
    return { error: 'Le stockage public est interdit pour un justificatif.' };
  }
  const declared = checkDeclared(file_name, mime, size);
  if (declared) return { error: declared };

  let buffer;
  try {
    const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 120 });
    const download = await fetch(signed_url, { signal: AbortSignal.timeout(15000) });
    if (!download.ok) return { error: 'Fichier illisible dans le stockage privé.' };
    buffer = await download.arrayBuffer();
  } catch (e) {
    return { error: 'Impossible de vérifier le fichier transmis.' };
  }
  if (buffer.byteLength === 0) return { error: 'Le fichier est vide.' };
  if (buffer.byteLength > MAX_SIZE) return { error: 'Le fichier dépasse 5 Mo.' };

  const ext = normalizeExt(file_name);
  const kind = sniffKind(buffer);
  if (!kind) return { error: 'Contenu non conforme : seuls les PDF, PNG et JPEG sont acceptés.' };
  if (kind !== (ext === 'jpeg' ? 'jpg' : ext)) {
    return { error: 'Le contenu du fichier ne correspond pas à son extension.' };
  }
  return { size: buffer.byteLength };
}