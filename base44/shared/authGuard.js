export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    // Message de validation volontaire : peut être renvoyé à l'appelant.
    this.expose = true;
  }
}

/**
 * Verifies the caller is authenticated and, for non-admins, that their Profile
 * is not suspended or rejected. Always loads the caller's Profile (or null).
 * Suspension takes effect server-side even if a stale tab remains open.
 */
export async function requireActiveMember(base44) {
  const user = await base44.auth.me();
  if (!user) throw new HttpError(401, 'Unauthorized');

  const res = await base44.asServiceRole.entities.Profile.filter(
    { created_by_id: user.id },
    '-created_date',
    1
  );
  const profile = (Array.isArray(res) ? res[0] : res?.items?.[0]) || null;

  if (user.role !== 'admin' && profile && (profile.status === 'suspended' || profile.status === 'rejected')) {
    throw new HttpError(403, 'Compte suspendu ou refusé');
  }

  return { user, profile };
}