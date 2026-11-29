import { isFullyPaid } from '../../shared/inscriptionDates.js';
import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';
import { requireActiveMember, HttpError } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';
import { loadFicheContext, buildFichesPdf, bytesToBase64 } from '../../shared/fichePdf.js';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);
const MAX_FICHES = 200;

/**
 * Fiches d'inscription d'un stage.
 * - action "list" : liste des dossiers du stage (équipe du stage, bureau).
 * - action "pdf"  : PDF d'une fiche (équipe du stage) ou de plusieurs fiches
 *   (bureau / administrateur et directeur du stage uniquement).
 */
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const { user, profile } = await requireActiveMember(base44);
    const body = await req.json().catch(() => ({}));
    const stageId = typeof body.stage_id === 'string' ? body.stage_id.trim() : '';
    if (!stageId) return Response.json({ error: 'stage_id requis' }, { status: 400 });

    const svc = base44.asServiceRole;
    const stage = await svc.entities.Stage.get(stageId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!stage || stage.deleted_at) return Response.json({ error: 'Stage introuvable' }, { status: 404 });

    const isBureau = hasAdminAccess(user);
    let canBulk = isBureau;
    if (!isBureau) {
      if (!profile?.id) throw new HttpError(403, 'Accès refusé');
      const mine = listOf(await svc.entities.StageTeam.filter({ stage_id: stageId, profile_id: profile.id }, '-assigned_date', 1))[0];
      if (!mine) throw new HttpError(403, "Accès refusé : vous ne faites pas partie de l'équipe de ce stage.");
      canBulk = mine.role === 'directeur';
    }

    const rows = listOf(await svc.entities.Inscription.filter({ stage_id: stageId }, 'last_name', 500))
      .filter((i) => !i.deleted_at && i.status !== 'cancelled');

    if (body.action === 'list') {
      return Response.json({
        can_bulk: canBulk,
        items: rows.map((i) => ({
          id: i.id, first_name: i.first_name, last_name: i.last_name,
          reference: i.reference, status: i.status, created_date: i.created_date,
          registered_at: i.registered_at,
          registration_history_unknown: !i.registered_at && isFullyPaid(i),
        })),
      });
    }

    if (body.action === 'pdf') {
      const requested = Array.isArray(body.inscription_ids)
        ? [...new Set(body.inscription_ids.filter((id) => typeof id === 'string'))].slice(0, MAX_FICHES)
        : [];
      if (!requested.length) throw new HttpError(400, 'Aucune fiche sélectionnée');
      if (requested.length > 1 && !canBulk) {
        throw new HttpError(403, "L'impression groupée est réservée aux administrateurs et au directeur du stage.");
      }
      const byId = new Map(rows.map((i) => [i.id, i]));
      const chosen = requested.map((id) => byId.get(id)).filter(Boolean);
      if (!chosen.length) throw new HttpError(404, 'Fiche introuvable');

      const ctx = await loadFicheContext(svc);
      const lieu = stage.lieu_id ? await svc.entities.Lieu.get(stage.lieu_id).catch(() => null) : null;
      const bytes = await buildFichesPdf(ctx, chosen.map((ins) => ({ ins, stage, lieu })));
      const filename = chosen.length === 1
        ? `fiche-${chosen[0].reference}.pdf`
        : `fiches-${stage.code || 'stage'}.pdf`;
      return Response.json({ filename, base64: bytesToBase64(bytes), count: chosen.length });
    }

    return Response.json({ error: 'Action inconnue' }, { status: 400 });
  } catch (error) {
    return errorResponse(error, 'stageFiches');
  }
}