import { adminRole } from '../../shared/accessRoles.js';
import { requireUser } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

export default async function(req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    if (adminRole(user) === 'administrateur_bureau') return Response.json({ error: 'La désactivation des comptes administrateurs est interdite au bureau.' }, { status: 403 });

    const profiles = await base44.entities.Profile.filter({ owner_user_id: user.id }, '-created_date', 1);
    const profile = profiles[0];
    const profileId = profile?.id;

    const del = base44.asServiceRole.entities;

    // Effacement des données personnelles. Les enregistrements créés par le
    // serveur ou par le bureau n'ont pas le compte comme auteur : ils sont donc
    // retrouvés par leur propriétaire (owner_user_id), par la fiche ou par
    // l'adresse email, sinon ils survivraient à la suppression du compte.
    const deletions = [
      del.ProfileDiplome.deleteMany({ owner_user_id: user.id }),
      del.ProfileDiplome.deleteMany({ created_by_id: user.id }),
      del.QuestionnaireResponse.deleteMany({ created_by_id: user.id }),
      del.ConsentEvent.deleteMany({ created_by_id: user.id }),
      del.ConsentEvent.deleteMany({ person_email: user.email }),
      del.DocumentSignature.deleteMany({ created_by_id: user.id }),
      del.Notification.deleteMany({ recipient_id: user.id }),
      del.Notification.deleteMany({ created_by_id: user.id }),
      // Notes de frais non validées : les frais déjà validés restent la trace
      // comptable du stage, mais ne portent plus le nom du compte supprimé.
      del.StageFrais.deleteMany({
        owner_user_id: user.id,
        status: { $in: ['a_verifier', 'refuse', 'remplacement_demande'] },
      }),
    ];

    if (profileId) {
      deletions.push(
        del.ProfileDiplome.deleteMany({ profile_id: profileId }),
        del.QuestionnaireResponse.deleteMany({ profile_id: profileId }),
        del.DocumentSignature.deleteMany({ member_id: profileId }),
        del.StageFraisAvance.deleteMany({ payeur_id: profileId }),
        del.F2fParticipant.deleteMany({ profile_id: profileId }),
        del.StageTeam.deleteMany({ profile_id: profileId }),
        del.ProfileInternalNote.deleteMany({ profile_id: profileId }),
      );
    }

    await Promise.allSettled(deletions);

    if (profileId) {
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