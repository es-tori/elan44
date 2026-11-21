// Règles partagées des pièces du formulaire d'inscription (fichiers et
// signatures). Le serveur est seul juge : les octets stockés sont relus et
// analysés, les métadonnées déclarées par le navigateur ne sont jamais crues.
// Rien de sensible (contenu, signature, uri privée, lien temporaire) n'est
// journalisé.

import { sniffKind } from './fraisProof.js';

export const DEFAULT_ACCEPT = ['application/pdf', 'image/jpeg', 'image/png'];
export const SIGNATURE_ACCEPT = ['image/png'];
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_TOTAL_FILES = 20;
export const FILE_TYPES = ['file', 'signature'];

const KIND_BY_MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const MIME_BY_KIND = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
const EXT_BY_KIND = { pdf: 'pdf', jpg: 'jpg', png: 'png' };
const LABEL_BY_KIND = { pdf: 'PDF', jpg: 'JPEG', png: 'PNG' };

export function isSessionId(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Limites effectives d'un champ, lues dans la définition enregistrée du
 * formulaire — jamais dans la requête du navigateur.
 */
export function fileLimits(field) {
  if (field?.type === 'signature') {
    return { accept: SIGNATURE_ACCEPT, maxFiles: 1, maxBytes: 1024 * 1024, maxMb: 1, label: 'PNG' };
  }
  const declared = Array.isArray(field?.file_accept) ? field.file_accept.filter((m) => KIND_BY_MIME[m]) : [];
  const accept = declared.length ? declared : DEFAULT_ACCEPT;
  const multiple = field?.file_multiple === true;
  const maxFiles = multiple ? Math.min(Math.max(Math.trunc(Number(field?.file_max_files)) || 3, 1), 10) : 1;
  const maxMb = Math.min(Math.max(Math.trunc(Number(field?.file_max_size_mb)) || 5, 1), 20);
  return {
    accept,
    maxFiles,
    maxMb,
    maxBytes: maxMb * 1024 * 1024,
    label: accept.map((m) => LABEL_BY_KIND[KIND_BY_MIME[m]]).join(', '),
  };
}

/** Nom d'affichage : nettoyé, sans chemin, avec l'extension du contenu réel. */
export function cleanName(name, kind) {
  const base = String(name || 'piece')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\.[A-Za-z0-9]{1,8}$/, '')
    .replace(/[.\s]+$/g, '')
    .slice(0, 120) || 'piece';
  return `${base}.${EXT_BY_KIND[kind]}`;
}

/**
 * Relit les octets du fichier privé et vérifie son contenu réel, son type et
 * sa taille. Renvoie { error } ou { size, kind, mime, name }.
 */
export async function verifyUpload(svc, { file_uri, file_name, accept, maxBytes }) {
  const generic = 'Pièce refusée : format ou taille non conforme.';
  if (!file_uri || typeof file_uri !== 'string' || file_uri.length > 500 || /\s/.test(file_uri)) {
    return { error: generic };
  }
  if (file_uri.startsWith('http')) {
    return { error: 'Le stockage public est interdit pour une pièce d’inscription.' };
  }

  let buffer;
  try {
    const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 120 });
    const download = await fetch(signed_url, { signal: AbortSignal.timeout(15000) });
    if (!download.ok) return { error: generic };
    const declaredLength = Number(download.headers.get('content-length') || 0);
    if (declaredLength && declaredLength > maxBytes) return { error: generic };
    buffer = await download.arrayBuffer();
  } catch (e) {
    return { error: 'Impossible de vérifier la pièce transmise.' };
  }

  if (!buffer || buffer.byteLength === 0) return { error: 'La pièce transmise est vide.' };
  if (buffer.byteLength > maxBytes) return { error: generic };

  // Formats actifs ou exécutables renommés : seul le contenu réel décide.
  const kind = sniffKind(buffer);
  if (!kind || !accept.includes(MIME_BY_KIND[kind])) return { error: generic };

  return { size: buffer.byteLength, kind, mime: MIME_BY_KIND[kind], name: cleanName(file_name, kind) };
}