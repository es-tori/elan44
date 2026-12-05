import {FILE_TYPES,MAX_TOTAL_FILES,fileLimits} from './inscriptionUploads.js';
const listOf=res=>Array.isArray(res)?res:res?.items||[];
export async function loadForm(svc) {
  const forms = listOf(await svc.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1));
  return forms[0] || null;
}

/**
 * Relie les dépôts de la session au dossier en cours de création. Les
 * identifiants envoyés par le navigateur sont résolus côté serveur : une pièce
 * d'une autre session, déjà utilisée ou masquée n'est jamais reprise.
 * `resolved` vient du moteur de conditions : la configuration officielle du
 * formulaire décide de la visibilité et du caractère obligatoire.
 */
export async function collectPieces(svc, { form, resolved, files, sessionId }) {
  const fields = Array.isArray(form?.fields) ? form.fields : [];
  const pieces = {};
  const acceptedIds = [];
  let total = 0;

  for (const field of fields) {
    if (!FILE_TYPES.includes(field.type)) continue;
    const requested = Array.isArray(files?.[field.id])
      ? files[field.id].filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 64).slice(0, 10)
      : [];
    const label = String(field.label || 'ce champ').slice(0, 120);
    const visible = resolved?.visible?.[field.id] !== false;
    const required = resolved?.required?.[field.id] === true;
    const limits = fileLimits(field);

    if (!visible || requested.length === 0) {
      if (visible && required) {
        return { error: field.type === 'signature' ? `La signature « ${label} » est obligatoire.` : `La pièce « ${label} » est obligatoire.` };
      }
      continue;
    }
    if (requested.length > limits.maxFiles) {
      return { error: `Trop de fichiers pour « ${label} » (${limits.maxFiles} maximum).` };
    }

    const rows = listOf(await svc.entities.InscriptionUpload.filter({ id: { $in: requested } }, '-created_date', 10));
    const valid = rows.filter((row) => row.session_id === sessionId && row.status === 'pending' && row.field_id === field.id);
    if (valid.length !== requested.length) {
      return { error: 'Pièce invalide ou déjà utilisée. Rechargez la page et réessayez.' };
    }
    total += valid.length;
    if (total > MAX_TOTAL_FILES) return { error: 'Trop de pièces jointes dans ce dossier.' };

    const entries = valid.map((row) => ({
      name: String(row.name || 'pièce').slice(0, 180),
      uri: row.file_uri,
      mime: String(row.mime || ''),
      size: Number(row.size || 0),
    }));
    pieces[field.id] = field.type === 'signature' ? entries[0] : entries;
    acceptedIds.push(...valid.map((row) => row.id));
  }

  return { pieces, acceptedIds };
}

