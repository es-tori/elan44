// Pièces jointes des modèles d'email : les documents sont déposés dans
// l'espace privé (file_uri). Pour les joindre au message, on demande un lien
// signé temporaire puis on récupère les octets, jamais un lien public.

const MAX_FILES = 5;
const MAX_BYTES = 8 * 1024 * 1024;

function toBase64(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export async function templateAttachments(svc, template) {
  const list = Array.isArray(template?.attachments) ? template.attachments : [];
  const out = [];
  for (const att of list.slice(0, MAX_FILES)) {
    if (!att || !att.file_uri) continue;
    try {
      const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: att.file_uri, expires_in: 300 });
      const res = await fetch(signed_url);
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length || bytes.length > MAX_BYTES) continue;
      out.push({
        filename: att.name || 'document.pdf',
        contentType: att.mime || 'application/octet-stream',
        base64: toBase64(bytes),
      });
    } catch (e) {
      console.error('[emailAttachments] pièce jointe ignorée');
    }
  }
  return out;
}