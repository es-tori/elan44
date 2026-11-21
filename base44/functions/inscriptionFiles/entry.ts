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
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = body.action === 'link' ? 'link' : 'list';
    const svc = base44.asServiceRole;

    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));

    let ins = null;
    if (user?.role === 'admin' && body.inscription_id) {
      ins = await svc.entities.Inscription.get(String(body.inscription_id).slice(0, 64))
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    } else {
      // Accès stagiaire : référence + email + jeton aléatoire remis au dépôt.
      const ipOk = await checkRateLimit(svc, getClientIp(req), 'ins_files', 60, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
      if (!body.reference || !body.email || !body.access_token) {
        return Response.json({ error: 'Accès refusé' }, { status: 403 });
      }
      const found = listOf(await svc.entities.Inscription.filter(
        { reference: String(body.reference).slice(0, 64), email: String(body.email).slice(0, 254) }, '-created_date', 1,
      ));
      ins = found[0] || null;
      if (!ins || !ins.access_token || String(body.access_token) !== ins.access_token) {
        return Response.json({ error: 'Accès refusé' }, { status: 403 });
      }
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