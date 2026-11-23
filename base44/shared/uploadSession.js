import { HttpError } from './authGuard.js';
import { isSessionId, SESSION_TTL_MS } from './inscriptionUploads.js';

export async function createUploadSession(svc) {
  const sessionId = crypto.randomUUID();
  await svc.entities.InscriptionUploadSession.create({
    session_id: sessionId, status: 'open',
    expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  });
  return sessionId;
}

export async function requireUploadSession(svc, sessionId) {
  if (!isSessionId(sessionId)) throw new HttpError(403, 'Session de dépôt invalide. Rechargez la page.');
  const rows = await svc.entities.InscriptionUploadSession.filter({ session_id: sessionId }, '-created_date', 1);
  const session = (Array.isArray(rows) ? rows : rows?.items || [])[0];
  const expiresAt = Date.parse(session?.expires_at || '');
  if (!session || session.status !== 'open' || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new HttpError(403, 'Session de dépôt expirée. Rechargez la page.');
  }
  return session;
}
