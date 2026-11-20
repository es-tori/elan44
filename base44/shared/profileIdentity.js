// Identité du compte connecté.
//
// Le seul pivot d'appartenance est owner_user_id. created_by_id désigne
// l'auteur de la fiche (souvent un administrateur qui la crée pour quelqu'un
// d'autre) : il ne doit JAMAIS servir à décider « quel profil est le mien »,
// sinon un compte bureau finit par endosser l'identité d'un membre qu'il a
// lui-même inscrit.

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

// En cas de doublons de profil, le statut le plus favorable l'emporte : un ancien
// doublon refusé ne doit jamais bloquer un membre dont le profil est actif.
const STATUS_RANK = { active: 0, pending: 1, suspended: 2, rejected: 3 };

export function rankProfiles(list) {
  return [...list].sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));
}

/**
 * Profil appartenant réellement au compte `user`.
 * Les fiches historiques sans propriétaire sont rapprochées par email puis
 * rattachées définitivement ; une fiche déjà rattachée à un autre compte n'est
 * jamais reprise.
 */
export async function findOwnProfile(svc, user) {
  if (!user?.id) return null;
  const read = async (query) => listOf(await svc.entities.Profile.filter(query, '-created_date', 50));

  let list = await read({ owner_user_id: user.id });

  if (!list.length && user.email) {
    const orphans = (await read({ email: user.email })).filter((p) => !p.owner_user_id);
    if (orphans.length) {
      await Promise.allSettled(orphans.map((p) => svc.entities.Profile.update(p.id, { owner_user_id: user.id })));
      list = orphans;
    }
  }

  return rankProfiles(list)[0] || null;
}