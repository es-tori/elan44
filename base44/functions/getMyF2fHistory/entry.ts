import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';
import { findOwnProfile } from '../../shared/profileIdentity.js';
import { requireApplicant } from '../../shared/authGuard.js';

export default async function(req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    // Onboarding applicants may consult only their own training history.
    // Suspension/deletion still deny access; confidential comments remain admin-only.
    const { user } = await requireApplicant(base44);

    const body = await req.json().catch(() => ({}));
    // Identifiant textuel uniquement : un objet de filtre ne doit pas pouvoir
    // élargir la requête à tous les participants.
    const profileId = typeof body.profile_id === 'string' && body.profile_id ? body.profile_id : null;

    let targetProfileId = profileId;
    if (profileId) {
      // Admin viewing a specific member's F2F history
      if (!hasAdminAccess(user)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    } else {
      // Member viewing their own history — only a profile they own counts
      const own = await findOwnProfile(base44.asServiceRole, user);
      if (!own) return Response.json({ items: [] });
      targetProfileId = own.id;
    }

    // F2fSession / F2fParticipant are admin-only (RLS); read via service role
    const [participants, sessions] = await Promise.all([
      base44.asServiceRole.entities.F2fParticipant.filter({ profile_id: targetProfileId }, '-added_date', 200),
      base44.asServiceRole.entities.F2fSession.filter({}, '-session_date', 200),
    ]);

    const sessionMap = {};
    for (const s of sessions) sessionMap[s.id] = s;

    const items = participants
      .map((p) => {
        const session = sessionMap[p.f2f_id];
        if (!session || session.deleted_at) return null;
        return {
          participation_id: p.id,
          attended: !!p.attended,
          // Confidential observations never enter a member response, even
          // when the caller requests fields, a search or an export explicitly.
          ...(hasAdminAccess(user) ? { note:p.note || '',note_history:p.note_history || [],note_updated_by:p.note_updated_by || null,note_updated_at:p.note_updated_at || null } : {}),
          added_date: p.added_date,
          file_uri: p.file_uri || null,
          file_url: p.file_url || null,
          session: {
            id: session.id,
            type: session.type,
            level: session.level,
            theme: session.theme,
            session_date: session.session_date,
            program: session.program,
            status: session.status,
          },
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.session.session_date || '').localeCompare(a.session.session_date || ''));

    return Response.json({ items });
  } catch (error) {
    return errorResponse(error, 'getMyF2fHistory');
  }
}