import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sendGmail } from '../../shared/gmailSend.js';

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
};

const fail = (status, message) => Response.json({ error: message }, { status });

const normalizeExt = (name) => {
  const clean = String(name || '').toLowerCase();
  return clean.includes('.') ? clean.split('.').pop() : '';
};

const sniffKind = (buffer) => {
  const b = new Uint8Array(buffer);
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
};

async function currentProfile(svc, userId) {
  const rows = await svc.entities.Profile.filter({ created_by_id: userId }, '-created_date', 1);
  return rows[0] || null;
}

function displayName(profile, user) {
  const full = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : '';
  return full || user.full_name || user.email || 'Utilisateur';
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return fail(401, 'Non authentifié');

    const body = await req.json().catch(() => ({}));
    const action = body.action;
    const fraisId = body.frais_id;
    if (!action || !fraisId) return fail(400, 'Paramètres manquants');

    const svc = base44.asServiceRole;
    const isAdmin = user.role === 'admin';

    let frais;
    try {
      frais = await svc.entities.StageFrais.get(fraisId);
    } catch (e) {
      return fail(404, 'Frais introuvable');
    }
    const isOwner = frais.created_by_id === user.id;
    if (!isAdmin && !isOwner) return fail(403, 'Accès refusé');

    const now = new Date().toISOString();
    const adminProfile = isAdmin ? await currentProfile(svc, user.id) : null;
    const authorName = displayName(adminProfile, user);
    const history = Array.isArray(frais.history) ? frais.history : [];

    if (action === 'sign') {
      const uri = frais.justificatif_uri
        || (frais.justificatif_url && !String(frais.justificatif_url).startsWith('http') ? frais.justificatif_url : null);
      if (!uri) return fail(404, 'Aucun justificatif disponible');
      const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: 300 });
      return Response.json({ signed_url, name: frais.justificatif_name || 'justificatif' });
    }

    if (action === 'upload') {
      if (frais.status === 'valide' && frais.reviewed_at) {
        return fail(409, 'Ce frais est déjà validé : aucun remplacement n’est possible.');
      }
      const { file_uri, file_name, mime, size } = body;
      if (!file_uri || typeof file_uri !== 'string') return fail(400, 'Fichier manquant');
      if (String(file_uri).startsWith('http')) return fail(400, 'Le stockage public est interdit pour un justificatif.');

      const ext = normalizeExt(file_name);
      if (!ALLOWED_MIME[ext]) return fail(400, 'Extension non autorisée : PDF, PNG ou JPEG uniquement.');
      if (!ALLOWED_MIME[ext].includes(String(mime || ''))) {
        return fail(400, 'Type MIME non autorisé pour cette extension.');
      }
      const declaredSize = Number(size);
      if (!Number.isFinite(declaredSize) || declaredSize <= 0) return fail(400, 'Taille du fichier invalide.');
      if (declaredSize > MAX_SIZE) return fail(413, 'Le fichier dépasse 5 Mo.');

      // Re-read the stored bytes: the declared metadata is never trusted alone.
      let buffer;
      try {
        const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 120 });
        const download = await fetch(signed_url, { signal: AbortSignal.timeout(15000) });
        if (!download.ok) return fail(400, 'Fichier illisible dans le stockage privé.');
        buffer = await download.arrayBuffer();
      } catch (e) {
        return fail(400, 'Impossible de vérifier le fichier transmis.');
      }
      if (buffer.byteLength === 0) return fail(400, 'Le fichier est vide.');
      if (buffer.byteLength > MAX_SIZE) return fail(413, 'Le fichier dépasse 5 Mo.');

      const kind = sniffKind(buffer);
      const expected = ext === 'jpeg' ? 'jpg' : ext;
      if (!kind) return fail(400, 'Contenu non conforme : seuls les PDF, PNG et JPEG sont acceptés.');
      if (kind !== expected) return fail(400, 'Le contenu du fichier ne correspond pas à son extension.');

      const entry = {
        at: now,
        action: frais.justificatif_uri || frais.justificatif_url ? 'remplacement' : 'ajout',
        status: 'a_verifier',
        author_id: user.id,
        author_name: isOwner ? 'Formateur (déposant)' : authorName,
        comment: '',
        file_name: String(file_name).slice(0, 180),
        previous_file_uri: frais.justificatif_uri || frais.justificatif_url || '',
      };

      await svc.entities.StageFrais.update(fraisId, {
        justificatif_uri: file_uri,
        justificatif_name: String(file_name).slice(0, 180),
        justificatif_mime: String(mime),
        justificatif_size: buffer.byteLength,
        justificatif_uploaded_at: now,
        justificatif_version: Number(frais.justificatif_version || 0) + 1,
        status: 'a_verifier',
        review_comment: '',
        history: [...history, entry],
      });

      return Response.json({ ok: true, status: 'a_verifier', version: Number(frais.justificatif_version || 0) + 1 });
    }

    if (action === 'validate') {
      if (!isAdmin) return fail(403, 'Seul un Permanent peut valider un frais.');
      if (!frais.justificatif_uri && !frais.justificatif_url) return fail(400, 'Aucun justificatif à valider.');
      if (frais.status === 'valide' && frais.reviewed_at) return Response.json({ ok: true, deduplicated: true });

      await svc.entities.StageFrais.update(fraisId, {
        status: 'valide',
        review_comment: '',
        review_author_id: user.id,
        review_author_name: authorName,
        reviewed_at: now,
        history: [...history, { at: now, action: 'validation', status: 'valide', author_id: user.id, author_name: authorName, comment: '', file_name: frais.justificatif_name || '' }],
      });
      return Response.json({ ok: true, status: 'valide' });
    }

    if (action === 'request_replacement') {
      if (!isAdmin) return fail(403, 'Seul un Permanent peut demander un justificatif.');
      const comment = String(body.comment || '').trim();
      if (comment.length < 3) return fail(400, 'Un commentaire est obligatoire pour demander un nouveau justificatif.');

      // Repeated clicks on the same request must not notify twice.
      if (frais.status === 'remplacement_demande' && String(frais.review_comment || '').trim() === comment) {
        return Response.json({ ok: true, deduplicated: true });
      }

      await svc.entities.StageFrais.update(fraisId, {
        status: 'remplacement_demande',
        review_comment: comment,
        review_author_id: user.id,
        review_author_name: authorName,
        reviewed_at: now,
        history: [...history, { at: now, action: 'demande_remplacement', status: 'remplacement_demande', author_id: user.id, author_name: authorName, comment, file_name: frais.justificatif_name || '' }],
      });

      const profile = frais.profile_id ? await svc.entities.Profile.get(frais.profile_id).catch(() => null) : null;
      let stage = null;
      if (frais.stage_id) stage = await svc.entities.Stage.get(frais.stage_id).catch(() => null);
      const stageLabel = stage?.code || 'stage';
      const link = `https://elan-training-hub.base44.app/mes-frais/${frais.stage_id}`;

      if (frais.created_by_id) {
        await svc.entities.Notification.create({
          recipient_id: frais.created_by_id,
          sender_id: user.id,
          type: 'frais_justificatif',
          title: 'Nouveau justificatif demandé',
          body: `${authorName} demande un nouveau justificatif pour un frais de ${frais.amount} € (${stageLabel}) : ${comment}`,
          context: `/mes-frais/${frais.stage_id}`,
          is_read: false,
        }).catch(() => null);
      }

      if (profile?.email) {
        const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
          <h2 style="color:#b45309;">Nouveau justificatif demandé</h2>
          <p>Bonjour ${profile.first_name || ''},</p>
          <p>Un justificatif de frais (${stageLabel} — ${frais.amount} €) nécessite une nouvelle version.</p>
          <p style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;"><strong>Commentaire :</strong> ${comment.replace(/</g, '&lt;')}</p>
          <p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Déposer un nouveau justificatif</a></p>
          <p style="font-size:13px;color:#64748b;">— L'équipe OFAC</p>
        </div>`;
        await sendGmail(base44, { to: profile.email, subject: 'Nouveau justificatif demandé — OFAC', html }).catch(() => null);
      }

      return Response.json({ ok: true, status: 'remplacement_demande' });
    }

    return fail(400, 'Action inconnue');
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}