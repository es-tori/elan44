import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireActiveMember } from '../../shared/authGuard.js';

/**
 * Returns the roster of a stage (team_id, profile_id, role, first_name, last_name).
 * Minimal fields only — no email/phone. Any authenticated active member may call
 * this (team membership is consultation, not privileged data). Replaces the
 * previous broad Profile load that exposed all members' PII.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    await requireActiveMember(base44);

    let stageId = null;
    const body = await req.json().catch(() => ({}));
    stageId = body?.stage_id || new URL(req.url).searchParams.get('stage_id');
    if (!stageId) return Response.json({ error: 'stage_id requis' }, { status: 400 });

    const svc = base44.asServiceRole;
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
        };
      }),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: error.status || 500 });
  }
}