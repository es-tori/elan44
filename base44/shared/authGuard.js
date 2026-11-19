export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    // Message de validation volontaire : peut être renvoyé à l'appelant.
    this.expose = true;
  }
}

// En cas de doublons de profil, le statut le plus favorable l'emporte : un ancien
// doublon refusé ne doit jamais bloquer un membre dont le profil est actif.
const STATUS_RANK = { active: 0, pending: 1, suspended: 2, rejected: 3 };

/**
 * Verifies the caller is authenticated and, for non-admins, that their Profile
 * is not suspended or rejected. Always loads the caller's Profile (or null).
 * The profile is matched on owner_user_id, with a fallback on the account email
 * for profiles created before that field existed.
 * Suspension takes effect server-side even if a stale tab remains open.
 */
export async function requireActiveMember(base44) {
  const user = await base44.auth.me();
  if (!user) throw new HttpError(401, 'Unauthorized');

  const svc = base44.asServiceRole;
  const read = async (query) => {
    const res = await svc.entities.Profile.filter(query, '-created_date', 50);
    return Array.isArray(res) ? res : (res?.items || []);
  };

  let list = await read({ owner_user_id: user.id });
  if (!list.length) {
    // Profils historiques créés avant owner_user_id : rapprochement par email,
    // puis rattachement définitif au compte.
    const byEmail = (await read({ email: user.email }))
      .filter((p) => !p.owner_user_id || p.owner_user_id === user.id);
    if (byEmail.length) {
      await Promise.allSettled(byEmail.map((p) => svc.entities.Profile.update(p.id, { owner_user_id: user.id })));
      list = byEmail;
    }
  }

  list.sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));
  const profile = list[0] || null;

  if (user.role !== 'admin' && profile && (profile.status === 'suspended' || profile.status === 'rejected')) {
    throw new HttpError(403, 'Compte suspendu ou refusé');
  }

  return { user, profile };
}