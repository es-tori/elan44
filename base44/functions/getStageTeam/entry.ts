import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireActiveMember } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';

/**
 * Returns the roster of a stage (team_id, profile_id, role, first_name, last_name).
 * Minimal fields only — no email/phone. Any authenticated active member may call
 * this (team membership is consultation, not privileged data). Replaces the
 * previous broad Profile load that exposed all members' PII.
 */
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const { user, profile } = await requireActiveMember(base44);

    const body = await req.json().catch(() => ({}));
    const rawStageId = body?.stage_id || new URL(req.url).searchParams.get('stage_id');
    // Identifiant strictement textuel : un objet de filtre glissé dans le
    // paramètre ne doit pas pouvoir élargir la requête à toutes les sessions.
    const stageId = typeof rawStageId === 'string' ? rawStageId.trim() : '';
    if (!stageId) return Response.json({ error: 'stage_id requis' }, { status: 400 });

    const svc = base44.asServiceRole;

    // Une session supprimée (corbeille) n'a plus d'équipe consultable.
    const stage = await svc.entities.Stage.get(stageId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!stage || stage.deleted_at) return Response.json({ error: 'Session introuvable' }, { status: 404 });

    // A member may only read the team of a session they belong to (or that they
    // own as a Directeur); the bureau (admin / permanent) may read any session.
    const isBureau = hasAdminAccess(user);
    if (!isBureau) {
      if (!profile?.id) return Response.json({ error: 'Accès refusé' }, { status: 403 });
      const own = await svc.entities.StageTeam.filter({ stage_id: stageId, profile_id: profile.id }, '-assigned_date', 1);
      const ownEntries = Array.isArray(own) ? own : own?.items || [];
      if (!ownEntries.length) {
        return Response.json({ error: "Accès refusé : vous ne faites pas partie de l'équipe de cette session." }, { status: 403 });
      }
    }
    const teamRes = await svc.entities.StageTeam.filter({ stage_id: stageId }, '-assigned_date', 100);
    const team = Array.isArray(teamRes) ? teamRes : teamRes?.items || [];

    const profileIds = [...new Set(team.map((t) => t.profile_id).filter(Boolean))];
    const pMap = new Map();
    if (profileIds.length) {
      const pr = await svc.entities.Profile.filter({ id: { $in: profileIds } }, '-created_date', 200);
      const parr = Array.isArray(pr) ? pr : pr?.items || [];
      for (const p of parr) pMap.set(p.id, p);
    }

    return Response.json({
      items: team.map((t) => {
        const p = pMap.get(t.profile_id);
        return {
          team_id: t.id,
          profile_id: t.profile_id,
          role: t.role,
          first_name: p?.first_name || '',
          last_name: p?.last_name || '',
          civility: p?.civility || '',
        };
      }),
    });
  } catch (error) {
    return errorResponse(error, 'getStageTeam');
  }
}