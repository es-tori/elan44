import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { memberDossier } from '../../shared/memberDossier.js';
import { requireActiveMember } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const notFound = (e) => (e.status === 404 ? null : Promise.reject(e));
const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

/**
 * Writes attached to a member's own dossier (diplomas, questionnaire answers,
 * expense advances). The profile is always derived from the signed-in account,
 * never from the payload, so a member cannot attribute a record to a colleague.
 */
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    if(['diplome_create','diplome_update','diplome_delete'].includes(body.action)) return Response.json(await memberDossier(base44,{...body,profile_id:undefined,action:body.action==='diplome_delete'?'diplome_archive':'diplome_save'}));
    const { user, profile } = await requireActiveMember(base44);
    const action = text(body.action, 60);
    const svc = base44.asServiceRole;

    if (!profile) return Response.json({ error: 'Profil introuvable' }, { status: 403 });

    // Diploma operations above use the verified, versioned dossier service.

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