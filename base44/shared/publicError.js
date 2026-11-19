/**
 * Réponse d'erreur sûre pour les fonctions appelées depuis un navigateur.
 *
 * Seules les erreurs de validation levées volontairement par le code
 * applicatif (HttpError, RegistrationError — marquées `expose = true`)
 * conservent leur message. Toute autre exception (SDK, entité, réseau) est
 * journalisée côté serveur et remplacée par un message générique, afin de ne
 * jamais renvoyer de détail interne à l'appelant.
 */
export function errorResponse(error, label = 'function') {
  const status = Number(error?.status);
  if (error?.expose === true && status >= 400 && status < 500) {
    return Response.json({ error: String(error.message || 'Demande refusée') }, { status });
  }
  console.error(`[${label}]`, error);
  return Response.json({ error: 'Une erreur interne est survenue. Réessayez plus tard.' }, { status: 500 });
}