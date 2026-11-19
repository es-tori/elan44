import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireActiveMember } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const notFound = (e) => (e.status === 404 ? null : Promise.reject(e));

/**
 * Writes attached to a member's own dossier (diplomas, questionnaire answers,
 * expense advances). The profile is always derived from the signed-in account,
 * never from the payload, so a member cannot attribute a record to a colleague.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const { user, profile } = await requireActiveMember(base44);
    const body = await req.json().catch(() => ({}));
    const action = text(body.action, 60);
    const svc = base44.asServiceRole;

    if (!profile) return Response.json({ error: 'Profil introuvable' }, { status: 403 });

    // Seuls les fichiers du stockage privé sont acceptés comme justificatif :
    // une URL externe ne peut pas être présentée comme un document officiel.
    const proof = (value, previous) => {
      const v = text(value, 1000);
      if (!v) return null;
      if (/^https?:\/\//i.test(v)) {
        return previous && /^https?:\/\//i.test(previous) ? previous : null;
      }
      return v;
    };

    if (action === 'diplome_create') {
      const data = body.data || {};
      const created = await svc.entities.ProfileDiplome.create({
        profile_id: profile.id,
        category_id: text(data.category_id, 60) || null,
        other_name: text(data.other_name, 120) || null,
        rae_date: text(data.rae_date, 40) || null,
        justificatif_url: proof(data.justificatif_url, null),
      });
      return Response.json({ ok: true, diplome: created });
    }

    if (action === 'diplome_update') {
      const id = text(body.id, 60);
      if (!id) return Response.json({ error: 'id requis' }, { status: 400 });
      const current = await svc.entities.ProfileDiplome.get(id).catch(notFound);
      if (!current) return Response.json({ error: 'Diplôme introuvable' }, { status: 404 });
      if (current.profile_id !== profile.id || current.created_by_id !== user.id) {
        return Response.json({ error: 'Non autorisé' }, { status: 403 });
      }
      const data = body.data || {};
      const updated = await svc.entities.ProfileDiplome.update(id, {
        profile_id: profile.id,
        category_id: text(data.category_id, 60) || null,
        other_name: text(data.other_name, 120) || null,
        rae_date: text(data.rae_date, 40) || null,
        justificatif_url: proof(data.justificatif_url, current.justificatif_url),
      });
      return Response.json({ ok: true, diplome: updated });
    }

    if (action === 'questionnaire_response_create') {
      const questionnaireId = text(body.questionnaire_id, 60);
      if (!questionnaireId) return Response.json({ error: 'questionnaire_id requis' }, { status: 400 });
      const answers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
        ? body.answers
        : {};
      if (JSON.stringify(answers).length > 100000) {
        return Response.json({ error: 'Réponses trop volumineuses' }, { status: 413 });
      }
      const created = await svc.entities.QuestionnaireResponse.create({
        questionnaire_id: questionnaireId,
        profile_id: profile.id,
        answers,
        submitted_date: new Date().toISOString(),
      });
      return Response.json({ ok: true, response: created });
    }

    if (action === 'avance_create') {
      const ticketId = text(body.ticket_id, 60);
      const stageId = text(body.stage_id, 60);
      const beneficiaryId = text(body.beneficiary_id, 60);
      const amount = Number(body.amount);
      if (!ticketId || !stageId || !beneficiaryId) {
        return Response.json({ error: 'Paramètres incomplets' }, { status: 400 });
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000) {
        return Response.json({ error: 'Montant invalide' }, { status: 400 });
      }
      const frais = await svc.entities.StageFrais.get(ticketId).catch(notFound);
      if (!frais || (frais.owner_user_id !== user.id && frais.created_by_id !== user.id)) {
        return Response.json({ error: 'Non autorisé' }, { status: 403 });
      }
      const created = await svc.entities.StageFraisAvance.create({
        ticket_id: ticketId,
        stage_id: stageId,
        payeur_id: profile.id,
        beneficiary_id: beneficiaryId,
        category: text(body.category, 60) || null,
        amount,
      });
      return Response.json({ ok: true, avance: created });
    }

    return Response.json({ error: 'Action inconnue' }, { status: 400 });
  } catch (error) {
    return errorResponse(error, 'memberRecords');
  }
}