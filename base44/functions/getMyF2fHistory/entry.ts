import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const profileId = body.profile_id || null;

    let targetProfileId = profileId;
    if (profileId) {
      // Admin viewing a specific member's F2F history
      if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    } else {
      // Member viewing their own history — resolve their profile
      const myProfiles = await base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1);
      if (!myProfiles || !myProfiles.length) return Response.json({ items: [] });
      targetProfileId = myProfiles[0].id;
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
          note: p.note || '',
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