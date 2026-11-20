import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const profiles = await base44.entities.Profile.filter({ owner_user_id: user.id }, '-created_date', 1);
    const profile = profiles[0];
    const profileId = profile?.id;

    const del = base44.asServiceRole.entities;

    // Hard-delete user-owned PII records (run in parallel batches)
    await Promise.allSettled([
      del.ProfileDiplome.deleteMany({ created_by_id: user.id }),
      del.QuestionnaireResponse.deleteMany({ created_by_id: user.id }),
      del.ConsentEvent.deleteMany({ created_by_id: user.id }),
      del.DocumentSignature.deleteMany({ created_by_id: user.id }),
      del.Notification.deleteMany({ created_by_id: user.id }),
    ]);

    if (profileId) {
      await Promise.allSettled([
        del.ProfileDiplome.deleteMany({ profile_id: profileId }),
        del.F2fParticipant.deleteMany({ profile_id: profileId }),
        del.StageTeam.deleteMany({ profile_id: profileId }),
        del.ProfileInternalNote.deleteMany({ profile_id: profileId }),
      ]);
      // Anonymise PII on the profile record (kept for referential integrity)
      await del.Profile.update(profileId, {
        first_name: 'Compte',
        last_name: 'Supprimé',
        email: `erased+${user.id}@deleted.local`,
        phone: null,
        parcours: null,
        avatar_url: null,
        status: 'rejected',
        deleted_at: new Date().toISOString(),
      });
    }

    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error, 'deleteMyAccount');
  }
}