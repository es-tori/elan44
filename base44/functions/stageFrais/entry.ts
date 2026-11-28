import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireActiveMember } from '../../shared/authGuard.js';
import { sendGmail } from '../../shared/gmailSend.js';
import { errorResponse } from '../../shared/publicError.js';
import { CATEGORIES, verifyStoredProof } from '../../shared/fraisProof.js';
import { notifyPermanents, euro } from '../../shared/fraisNotify.js';
import { loadTemplate, interpolate } from '../../shared/inscriptionEmails.js';

const fail = (status, message) => Response.json({ error: message }, { status });
const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);
const fullName = (p) => `${p?.first_name || ''} ${p?.last_name || ''}`.trim();
const notFound = (e) => (e?.status === 404 ? null : Promise.reject(e));
const escapeHtml = (s) => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Expense creation and deletion for a stage.
 *
 * create: the proof is verified (extension, MIME, size, real bytes) BEFORE the
 *         expense exists, and both are written in the same call, so no expense
 *         can ever exist without its file.
 *         A Permanent (admin / business_role permanent) cannot book an expense
 *         in their own name: the expense must be attributed to a Directeur or
 *         Formateur of the stage team, who is notified in-app and by e-mail.
 *         A Formateur/Directeur books in their own name only, and only when
 *         they belong to the stage team.
 * remove: only the owner (or a Permanent) may delete, and never once the
 *         expense is validated. A trace of the deleted expense is kept in the
 *         audit log.
 */
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    let session;
    try {
      session = await requireActiveMember(base44);
    } catch (e) {
      return fail(e.status || 500, e.message);
    }
    const { user, profile } = session;
    const svc = base44.asServiceRole;

    const body = await req.json().catch(() => ({}));
    const action = body.action;
    const isPermanent = hasAdminAccess(user);
    const actorName = fullName(profile) || user.full_name || user.email || 'Utilisateur';

    if (action === 'create') {
      const stageId = String(body.stage_id || '');
      if (!stageId) return fail(400, 'Stage manquant.');
      const stage = await svc.entities.Stage.get(stageId).catch(notFound);
      if (!stage || stage.deleted_at) return fail(404, 'Stage introuvable.');

      const team = listOf(await svc.entities.StageTeam.filter({ stage_id: stageId }, '-assigned_date', 200));
      const teamIds = new Set(team.map((t) => t.profile_id).filter(Boolean));

      let ownerProfileId = '';
      if (isPermanent) {
        const target = String(body.beneficiary_profile_id || '');
        if (!target) return fail(400, 'Sélectionnez le Directeur ou le Formateur à qui attribuer ce frais.');
        if (profile?.id && target === profile.id) return fail(400, 'Un Permanent ne peut pas enregistrer un frais en son nom.');
        if (!teamIds.has(target)) return fail(400, "Ce membre ne fait pas partie de l'équipe de ce stage.");
        ownerProfileId = target;
      } else {
        if (!profile) return fail(403, 'Profil introuvable.');
        if (!teamIds.has(profile.id)) return fail(403, "Vous ne faites pas partie de l'équipe de ce stage.");
        ownerProfileId = profile.id;
      }

      const ownerProfile = await svc.entities.Profile.get(ownerProfileId).catch(notFound);
      if (!ownerProfile || ownerProfile.deleted_at) return fail(404, 'Membre introuvable.');
      const ownerUserId = ownerProfile.owner_user_id || '';
      if (!ownerUserId) return fail(400, "Ce membre n'est pas rattaché à un compte actif.");

      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) return fail(400, 'Le montant doit être supérieur à 0 €.');
      const category = String(body.category || '');
      if (!CATEGORIES.includes(category)) return fail(400, 'Catégorie invalide.');
      const ticketDate = String(body.ticket_date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ticketDate)) return fail(400, 'La date du ticket est invalide.');
      const designation = String(body.designation || '').trim().slice(0, 200);
      const fileName = String(body.file_name || '').slice(0, 180);

      const proof = await verifyStoredProof(svc, {
        file_uri: body.file_uri,
        file_name: fileName,
        mime: body.mime,
        size: body.size,
      });
      if (proof.error) return fail(400, proof.error);

      const idempotencyKey = String(body.idempotency_key || '').trim().slice(0, 80);
      if (idempotencyKey) {
        const dup = listOf(await svc.entities.StageFrais.filter({ idempotency_key: idempotencyKey }, '-created_date', 1));
        if (dup[0]) {
          return Response.json({ ok: true, deduplicated: true, frais: dup[0], notified: { in_app: false, email: false } });
        }
      }

      const now = new Date().toISOString();
      const record = {
        stage_id: stageId,
        profile_id: ownerProfileId,
        owner_user_id: ownerUserId,
        category,
        designation,
        ticket_date: ticketDate,
        amount,
        justificatif_uri: body.file_uri,
        justificatif_name: fileName,
        justificatif_mime: String(body.mime || ''),
        justificatif_size: proof.size,
        justificatif_uploaded_at: now,
        justificatif_version: 1,
        status: 'a_verifier',
        history: [{
          at: now,
          action: isPermanent ? 'creation_attribution' : 'creation',
          status: 'a_verifier',
          author_id: user.id,
          author_name: actorName,
          comment: isPermanent ? `Attribué à ${fullName(ownerProfile)} par ${actorName}` : '',
          file_name: fileName,
          previous_file_uri: '',
        }],
      };
      if (idempotencyKey) record.idempotency_key = idempotencyKey;

      const created = await svc.entities.StageFrais.create(record);

      const notified = { in_app: false, email: false };
      if (isPermanent && ownerUserId !== user.id) {
        const stageLabel = stage.code || 'stage';
        try {
          await svc.entities.Notification.create({
            recipient_id: ownerUserId,
            sender_id: user.id,
            type: 'frais_attribution',
            title: 'Un frais vous a été attribué',
            body: `${actorName} a enregistré un frais de ${amount} € (${category}) sur le stage ${stageLabel}. Le justificatif est joint au frais.`,
            context: `/mes-frais/${stageId}`,
            is_read: false,
          });
          notified.in_app = true;
        } catch (e) {
          notified.in_app = false;
        }

        if (ownerProfile.email) {
          const link = `https://elan-training-hub.base44.app/mes-frais/${stageId}`;
          const tpl = await loadTemplate(svc, 'frais_attribue').catch(() => null);
          const vars = {
            first_name: ownerProfile.first_name || '',
            last_name: ownerProfile.last_name || '',
            stage_code: stage.code || '',
            stage_label: stage.public_label || stage.code || '',
            amount: `${amount} €`,
            category,
            designation: designation || 'sans désignation',
            file_name: fileName,
            link,
          };
          const defaultHtml = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
            <h2 style="color:#b45309;">Un frais vous a été attribué</h2>
            <p>Bonjour ${escapeHtml(ownerProfile.first_name || '')},</p>
            <p>${escapeHtml(actorName)} a enregistré un frais en votre nom sur le stage <strong>${escapeHtml(stageLabel)}</strong>.</p>
            <p style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;">
              ${escapeHtml(category)} · ${escapeHtml(designation || 'sans désignation')} · <strong>${amount} €</strong><br />
              Justificatif joint : ${escapeHtml(fileName)}
            </p>
            <p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Consulter le frais</a></p>
            <p style="font-size:13px;color:#64748b;">— L'équipe OFAC</p>
          </div>`;
          const html = tpl ? interpolate(tpl.html || '', vars) : defaultHtml;
          const subject = tpl ? interpolate(tpl.subject || '', vars, { escape: false }) : `Frais attribué — ${stageLabel}`;
          try {
            await sendGmail(base44, { to: ownerProfile.email, subject, html });
            notified.email = true;
          } catch (e) {
            notified.email = false;
          }
        }
      }

      // The Permanent side is told a new expense is waiting for review.
      await notifyPermanents(svc, {
        senderId: user.id,
        type: 'frais_a_verifier',
        title: 'Nouveau frais à vérifier',
        body: `${fullName(ownerProfile)} · ${category}${designation ? ` · ${designation}` : ''} · ${euro(amount)} · ${stage.code || 'stage'}`,
        context: `/mes-frais/${stageId}`,
      });

      return Response.json({ ok: true, frais: created, notified });
    }

    if (action === 'remove') {
      const fraisId = String(body.frais_id || '');
      if (!fraisId) return fail(400, 'Frais manquant.');
      const frais = await svc.entities.StageFrais.get(fraisId).catch(notFound);
      if (!frais) return fail(404, 'Frais introuvable.');

      const isOwner = frais.owner_user_id === user.id || frais.created_by_id === user.id;
      if (!isOwner && !isPermanent) return fail(403, 'Accès refusé.');

      const validated = frais.status === 'valide' && !!frais.reviewed_at;
      if (validated) return fail(409, 'Ce frais est validé : il ne peut plus être supprimé.');

      const snapshot = {
        id: frais.id,
        stage_id: frais.stage_id,
        profile_id: frais.profile_id,
        owner_user_id: frais.owner_user_id || '',
        category: frais.category,
        designation: frais.designation || '',
        ticket_date: frais.ticket_date,
        amount: frais.amount,
        justificatif_name: frais.justificatif_name || '',
        status: frais.status,
        history: Array.isArray(frais.history) ? frais.history : [],
      };
      await svc.entities.AuditLog.create({
        actor_id: user.id,
        actor_email: user.email || '',
        action: 'frais_suppression',
        resource: `StageFrais:${frais.id}`,
        result: 'success',
        context: JSON.stringify(snapshot).slice(0, 4000),
      }).catch(() => null);

      await svc.entities.StageFraisAvance.deleteMany({ ticket_id: frais.id }).catch(() => null);
      await svc.entities.StageFrais.delete(frais.id);

      return Response.json({ ok: true, deleted: frais.id });
    }

    return fail(400, 'Action inconnue');
  } catch (error) {
    return errorResponse(error, 'stageFrais');
  }
}