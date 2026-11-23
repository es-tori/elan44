import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

const ACTIONS = ['associate', 'ignore'];

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const body = await req.json().catch(() => ({}));
    const { action, attempt_id, inscription_id, note } = body;
    if (!attempt_id || !ACTIONS.includes(action)) {
      return Response.json({ error: 'Paramètres manquants' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    const attempt = await svc.entities.PaymentAttempt
      .get(attempt_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!attempt) return Response.json({ error: 'Transaction introuvable' }, { status: 404 });

    const now = new Date().toISOString();
    const author = user.email || user.id;
    const reviewNote = note ? String(note).slice(0, 500) : null;
    let patch;

    if (action === 'associate') {
      if (!inscription_id) return Response.json({ error: 'Dossier requis' }, { status: 400 });
      const dossier = await svc.entities.Inscription
        .get(inscription_id)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!dossier) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      if (dossier.deleted_at) return Response.json({ error: 'Dossier en corbeille' }, { status: 410 });
      patch = {
        inscription_id,
        original_inscription_id: attempt.original_inscription_id || attempt.inscription_id || null,
        reassigned_at: now,
        reassigned_by: author,
        ignored: false,
        review_note: reviewNote,
      };
    } else {
      patch = {
        ignored: true,
        ignored_at: now,
        ignored_by: author,
        review_note: reviewNote,
      };
    }

    const updated = await svc.entities.PaymentAttempt.update(attempt_id, patch);

    await svc.entities.AuditLog.create({
      actor_id: user.id,
      actor_email: user.email,
      action: action === 'associate' ? 'payment.attempt_reassociated' : 'payment.attempt_ignored',
      resource: `payment_attempt:${attempt_id}`,
      result: 'ok',
      context: action === 'associate'
        ? `dossier=${inscription_id}, montant=${attempt.amount}, ancien_dossier=${attempt.inscription_id || ''}`
        : `montant=${attempt.amount}, statut=${attempt.status}, dossier=${attempt.inscription_id || ''}`,
    }).catch(() => null);

    return Response.json({ ok: true, attempt: updated });
  } catch (error) {
    return errorResponse(error, 'paymentAttemptReview');
  }
}