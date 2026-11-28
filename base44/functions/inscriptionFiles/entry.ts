import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { optionalUser } from '../../shared/authGuard.js';
import { requireDossierAccess, textField } from '../../shared/dossierAccess.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { errorResponse } from '../../shared/publicError.js';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

// Les pièces sont stockées dans les réponses du dossier : un tableau pour un
// dépôt de fichiers, un objet unique pour une signature manuscrite.
function piecesOf(answers) {
  const pieces = [];
  for (const [fieldId, value] of Object.entries(answers || {})) {
    const isSignature = value && typeof value === 'object' && !Array.isArray(value);
    const items = Array.isArray(value) ? value : isSignature ? [value] : [];
    items.forEach((item, index) => {
      if (!item || typeof item !== 'object' || typeof item.uri !== 'string' || !item.uri) return;
      pieces.push({
        field_id: fieldId,
        index,
        kind: isSignature ? 'signature' : 'file',
        name: String(item.name || 'pièce').slice(0, 180),
        mime: String(item.mime || ''),
        size: Number(item.size || 0),
        uri: item.uri,
      });
    });
  }
  return pieces;
}

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = body.action === 'link' ? 'link' : 'list';
    const svc = base44.asServiceRole;

    const user = await optionalUser(base44);

    let ins = null;
    if (hasAdminAccess(user) && body.inscription_id) {
      ins = await svc.entities.Inscription.get(textField(body.inscription_id, 64, 'dossier'))
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    } else {
      // Accès stagiaire : référence + email + jeton aléatoire remis au dépôt.
      const ipOk = await checkRateLimit(svc, getClientIp(req), 'ins_files', 60, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
      ins = await requireDossierAccess(svc, body);
    }

    if (!ins || ins.deleted_at) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });

    const pieces = piecesOf(ins.answers);
    if (!pieces.length) return Response.json({ pieces: [] });

    const forms = listOf(await svc.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1));
    const fields = Array.isArray(forms[0]?.fields) ? forms[0].fields : [];
    const labelOf = (id) => String(fields.find((f) => f.id === id)?.label || 'Pièce jointe').slice(0, 120);

    if (action === 'link') {
      const piece = pieces.find((p) => p.field_id === body.field_id && Number(p.index) === Number(body.index));
      if (!piece) return Response.json({ error: 'Pièce introuvable' }, { status: 404 });
      // Lien temporaire, délivré après le contrôle des droits sur le dossier.
      const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: piece.uri, expires_in: 300 });
      return Response.json({ url: signed_url, name: piece.name, mime: piece.mime, expires_in: 300 });
    }

    return Response.json({
      pieces: pieces.map((p) => ({
        field_id: p.field_id,
        label: labelOf(p.field_id),
        index: p.index,
        kind: p.kind,
        name: p.name,
        mime: p.mime,
        size: p.size,
      })),
    });
  } catch (error) {
    return errorResponse(error, 'inscriptionFiles');
  }
}