import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { requireActiveMember } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sendGmail } from '../../shared/gmailSend.js';
import { verifyStoredProof } from '../../shared/fraisProof.js';
import { errorResponse } from '../../shared/publicError.js';
import { findOwnProfile } from '../../shared/profileIdentity.js';
import { notifyPermanents, euro, frenchDate } from '../../shared/fraisNotify.js';
import { loadTemplate, interpolate } from '../../shared/inscriptionEmails.js';

const fail = (status, message) => Response.json({ error: message }, { status });

async function currentProfile(svc, user) {
  return findOwnProfile(svc, user);
}

function displayName(profile, user) {
  const full = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : '';
  return full || user.full_name || user.email || 'Utilisateur';
}

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const { user } = await requireActiveMember(base44);

    const body = await req.json().catch(() => ({}));
    const action = body.action;
    const fraisId = body.frais_id;
    if (!action || !fraisId) return fail(400, 'Paramètres manquants');

    const svc = base44.asServiceRole;
    const isAdmin = hasAdminAccess(user);

    let frais;
    try {
      frais = await svc.entities.StageFrais.get(fraisId);
    } catch (e) {
      return fail(404, 'Frais introuvable');
    }
    const isOwner = frais.created_by_id === user.id || frais.owner_user_id === user.id;
    if (!isAdmin && !isOwner) return fail(403, 'Accès refusé');

    const now = new Date().toISOString();
    const adminProfile = isAdmin ? await currentProfile(svc, user) : null;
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
      // Same file sent twice (double click, retry): nothing changed, nobody is notified.
      if (frais.justificatif_uri && frais.justificatif_uri === String(file_uri || '')) {
        return Response.json({ ok: true, deduplicated: true });
      }
      // Re-read the stored bytes: the declared metadata is never trusted alone.
      const proof = await verifyStoredProof(svc, { file_uri, file_name, mime, size });
      if (proof.error) return fail(400, proof.error);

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
        justificatif_size: proof.size,
        justificatif_uploaded_at: now,
        justificatif_version: Number(frais.justificatif_version || 0) + 1,
        status: 'a_verifier',
        history: [...history, entry],
      });

      // A refused frais becomes a fresh one to review: the previous proof, the
      // refusal reason and the whole history stay untouched on the record.
      const wasRefused = frais.status === 'refuse' || frais.status === 'remplacement_demande';
      const notifStage = frais.stage_id
        ? await svc.entities.Stage.get(frais.stage_id).catch(() => null)
        : null;
      await notifyPermanents(svc, {
        senderId: user.id,
        type: 'frais_justificatif_depose',
        title: wasRefused ? 'Justificatif remplacé après refus' : 'Nouveau justificatif déposé',
        body: `${euro(frais.amount)} · ${frais.category} · ${notifStage?.code || 'stage'} — ${String(file_name).slice(0, 180)} attend une vérification.`,
        context: `/mes-frais/${frais.stage_id}`,
      });

      return Response.json({
        ok: true,
        status: 'a_verifier',
        version: Number(frais.justificatif_version || 0) + 1,
        replacedAfterRefusal: wasRefused,
      });
    }

    if (action === 'validate') {
      if (!isAdmin) return fail(403, 'Seul un Permanent peut valider un frais.');
      if (!frais.justificatif_uri && !frais.justificatif_url) return fail(400, 'Aucun justificatif à valider.');
      if (frais.status === 'valide' && frais.reviewed_at) return Response.json({ ok: true, deduplicated: true });
      if (frais.status === 'refuse' || frais.status === 'remplacement_demande') {
        return fail(409, 'Ce frais est refusé : attendez le nouveau justificatif avant de le valider.');
      }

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

    if (action === 'refuse' || action === 'request_replacement') {
      if (!isAdmin) return fail(403, 'Seul un Permanent peut refuser un frais.');
      if (frais.status === 'valide' && frais.reviewed_at) {
        return fail(409, 'Ce frais est déjà validé : il ne peut plus être refusé.');
      }
      const comment = String(body.comment || '').trim().slice(0, 1000);
      if (comment.length < 3) return fail(400, 'Un motif de refus est obligatoire (3 caractères minimum).');

      // Repeated clicks on the same refusal must not notify twice.
      const alreadyRefused = frais.status === 'refuse' || frais.status === 'remplacement_demande';
      if (alreadyRefused && String(frais.review_comment || '').trim() === comment) {
        return Response.json({ ok: true, deduplicated: true, notified: { in_app: false, email: false } });
      }

      await svc.entities.StageFrais.update(fraisId, {
        status: 'refuse',
        review_comment: comment,
        review_author_id: user.id,
        review_author_name: authorName,
        reviewed_at: now,
        history: [...history, { at: now, action: 'refus', status: 'refuse', author_id: user.id, author_name: authorName, comment, file_name: frais.justificatif_name || '' }],
      });

      const profile = frais.profile_id ? await svc.entities.Profile.get(frais.profile_id).catch(() => null) : null;
      const stage = frais.stage_id ? await svc.entities.Stage.get(frais.stage_id).catch(() => null) : null;
      const stageLabel = stage?.code || 'stage';
      const link = `https://elan-ofac.org/mes-frais/${frais.stage_id}`;
      const fraisLabel = `${frais.category}${frais.designation ? ` · ${frais.designation}` : ''} · ${euro(frais.amount)} · ${frenchDate(frais.ticket_date)}`;
      const safeComment = comment.replace(/</g, '&lt;').replace(/>/g, '&gt;');

      const notified = { in_app: false, email: false };
      const ownerUserId = frais.owner_user_id || frais.created_by_id;
      if (ownerUserId && ownerUserId !== user.id) {
        try {
          await svc.entities.Notification.create({
            recipient_id: ownerUserId,
            sender_id: user.id,
            type: 'frais_refuse',
            title: 'Frais refusé',
            body: `${authorName} a refusé un frais de ${euro(frais.amount)} (${stageLabel}). Motif : ${comment}`,
            context: `/mes-frais/${frais.stage_id}`,
            is_read: false,
          });
          notified.in_app = true;
        } catch (e) {
          notified.in_app = false;
        }
      }

      if (profile?.email) {
        // The proof file itself (and any link to it) is never part of this e-mail.
        const tpl = await loadTemplate(svc, 'frais_refuse').catch(() => null);
        const vars = {
          first_name: profile.first_name || '',
          last_name: profile.last_name || '',
          stage_code: stage?.code || '',
          stage_label: stageLabel,
          amount: euro(frais.amount),
          category: frais.category || '',
          designation: frais.designation || '',
          ticket_date: frenchDate(frais.ticket_date),
          comment,
          link,
        };
        const defaultHtml = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
          <h2 style="color:#b91c1c;">Frais refusé</h2>
          <p>Bonjour ${(profile.first_name || '').replace(/</g, '&lt;')},</p>
          <p>${authorName.replace(/</g, '&lt;')} a refusé un frais de votre espace sur le stage <strong>${stageLabel.replace(/</g, '&lt;')}</strong>.</p>
          <p style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;">
            ${fraisLabel.replace(/</g, '&lt;')}<br />
            <strong>Motif du refus :</strong> ${safeComment}
          </p>
          <p>Vous pouvez déposer un nouveau justificatif depuis votre espace : le frais repassera alors en vérification, sans perdre l'ancien fichier ni l'historique.</p>
          <p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Ouvrir mon espace frais</a></p>
          <p style="font-size:13px;color:#64748b;">— L'équipe OFAC</p>
        </div>`;
        const html = tpl ? interpolate(tpl.html || '', vars) : defaultHtml;
        const subject = tpl ? interpolate(tpl.subject || '', vars, { escape: false }) : `Frais refusé — ${stageLabel}`;
        try {
          await sendGmail(base44, { to: profile.email, subject, html });
          notified.email = true;
        } catch (e) {
          notified.email = false;
        }
      }

      return Response.json({ ok: true, status: 'refuse', notified });
    }

    return fail(400, 'Action inconnue');
  } catch (error) {
    return errorResponse(error, 'stageFraisJustificatif');
  }
}