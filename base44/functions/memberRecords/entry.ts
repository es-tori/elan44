import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { memberDossier } from '../../shared/memberDossier.js';
import { requireActiveMember } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';

const text = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const notFound = (e) => (e.status === 404 ? null : Promise.reject(e));
const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);
// Deux diplômes sont identiques s'ils visent la même catégorie (ou le même nom libre).
const sameDiplome = (d, categoryId, otherName) =>
  categoryId ? d.category_id === categoryId : !d.category_id && (d.other_name || '') === (otherName || '');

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
      const categoryId = text(data.category_id, 60) || null;
      const otherName = text(data.other_name, 120) || null;
      const fields = {
        profile_id: profile.id,
        owner_user_id: user.id,
        category_id: categoryId,
        other_name: otherName,
        rae_date: text(data.rae_date, 40) || null,
        justificatif_url: proof(data.justificatif_url, null),
      };
      // Un diplôme déjà enregistré (par le membre ou par le bureau) est complété
      // au lieu de créer un second enregistrement identique.
      const all = listOf(await svc.entities.ProfileDiplome.filter({ profile_id: profile.id }, '-created_date', 200));
      const existing = all.find((d) => sameDiplome(d, categoryId, otherName));
      if (existing) {
        const updated = await svc.entities.ProfileDiplome.update(existing.id, {
          owner_user_id: existing.owner_user_id || user.id,
          category_id: categoryId,
          other_name: otherName,
          rae_date: fields.rae_date || existing.rae_date || null,
          justificatif_url: fields.justificatif_url || existing.justificatif_url || null,
        });
        return Response.json({ ok: true, diplome: updated, merged: true });
      }
      const created = await svc.entities.ProfileDiplome.create(fields);
      return Response.json({ ok: true, diplome: created });
    }

    if (action === 'diplome_update') {
      const id = text(body.id, 60);
      if (!id) return Response.json({ error: 'id requis' }, { status: 400 });
      const current = await svc.entities.ProfileDiplome.get(id).catch(notFound);
      if (!current) return Response.json({ error: 'Diplôme introuvable' }, { status: 404 });
      // Le profil est dérivé du compte connecté : le diplôme doit lui appartenir,
      // même s'il a été saisi par le bureau entre-temps.
      if (current.profile_id !== profile.id) {
        return Response.json({ error: 'Non autorisé' }, { status: 403 });
      }
      const data = body.data || {};
      const updated = await svc.entities.ProfileDiplome.update(id, {
        profile_id: profile.id,
        owner_user_id: current.owner_user_id || user.id,
        category_id: text(data.category_id, 60) || null,
        other_name: text(data.other_name, 120) || null,
        rae_date: text(data.rae_date, 40) || null,
        justificatif_url: proof(data.justificatif_url, current.justificatif_url),
      });
      return Response.json({ ok: true, diplome: updated });
    }

    if (action === 'diplome_delete') {
      const id = text(body.id, 60);
      if (!id) return Response.json({ error: 'id requis' }, { status: 400 });
      const current = await svc.entities.ProfileDiplome.get(id).catch(notFound);
      if (!current) return Response.json({ error: 'Diplôme introuvable' }, { status: 404 });
      if (current.profile_id !== profile.id) {
        return Response.json({ error: 'Non autorisé' }, { status: 403 });
      }
      await svc.entities.ProfileDiplome.delete(id);
      return Response.json({ ok: true });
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