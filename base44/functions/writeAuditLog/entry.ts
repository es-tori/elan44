import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    // Journal d'audit : réservé au bureau. Les actions des membres sont
    // journalisées côté serveur par les fonctions qui les exécutent
    // (ex. signDocument), ce qui empêche toute trace forgée depuis un navigateur.
    const user = await requireAdmin(base44);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '').slice(0, 100);
    if (!action) return Response.json({ error: 'action requis' }, { status: 400 });
    const resource = String(body.resource || '').slice(0, 200);
    const result = String(body.result || 'ok').slice(0, 50);
    const context = String(body.context || '').slice(0, 500);

    const svc = base44.asServiceRole;
    await svc.entities.AuditLog.create({
      actor_id: user.id, actor_email: user.email,
      action, resource, result, context,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error, 'writeAuditLog');
  }
}