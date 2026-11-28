import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireActiveMember } from '../../shared/authGuard.js';
import { checkRateLimit } from '../../shared/rateLimit.js';
import { errorResponse } from '../../shared/publicError.js';

const AGREEMENT = "J'ai lu et j'accepte le contenu de ce document, et je le signe électroniquement en mon nom.";

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const { user, profile } = await requireActiveMember(base44);
    if (!profile) return Response.json({ error: 'Profil introuvable' }, { status: 404 });
    // Un compte auto-créé reste en attente de validation : il ne peut pas signer.
    if (!hasAdminAccess(user) && profile.status === 'pending') {
      return Response.json({ error: "Compte en attente de validation par le bureau." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { version_id, signature_url } = body || {};
    if (!version_id || typeof signature_url !== 'string' || !signature_url) {
      return Response.json({ error: 'Paramètres invalides' }, { status: 400 });
    }
    // Le tracé est une image PNG : au-delà de 200 Ko c'est un envoi abusif.
    if (!signature_url.startsWith('data:image/')) {
      return Response.json({ error: 'Signature invalide' }, { status: 400 });
    }
    if (signature_url.length > 200000) {
      return Response.json({ error: 'Signature trop volumineuse' }, { status: 400 });
    }

    const svc = base44.asServiceRole;
    const quota = await checkRateLimit(svc, user.id, 'sign_document', 20, 60 * 60 * 1000);
    if (!quota.allowed) {
      return Response.json({ error: 'Trop de signatures envoyées. Réessayez plus tard.' }, { status: 429 });
    }
    const version = await svc.entities.SignatureDocumentVersion.get(version_id).catch(() => null);
    if (!version) return Response.json({ error: 'Version introuvable' }, { status: 404 });
    const doc = await svc.entities.SignatureDocument.get(version.document_id).catch(() => null);
    if (!doc || !doc.is_active) return Response.json({ error: 'Document non disponible' }, { status: 400 });

    // Assignment: ensure the member is allowed to sign this version
    const targets = await svc.entities.SignatureDocumentTarget.filter({ version_id, member_id: profile.id }, '-assigned_date', 1);
    let target = (Array.isArray(targets) ? targets[0] : targets?.items?.[0]);
    if (!target) {
      if (doc.assignment_mode === 'specific') {
        return Response.json({ error: 'Document non assigné' }, { status: 403 });
      }
      target = await svc.entities.SignatureDocumentTarget.create({ version_id, member_id: profile.id, assigned_date: new Date().toISOString(), origin: 'self' });
    }

    // Duplicate signature prevention
    const existing = await svc.entities.DocumentSignature.filter({ version_id, member_id: profile.id }, '-signed_at', 1);
    const existingArr = Array.isArray(existing) ? existing : existing?.items || [];
    if (existingArr.length) return Response.json({ error: 'Document déjà signé' }, { status: 409 });

    const sig = await svc.entities.DocumentSignature.create({
      target_id: target.id, version_id, member_id: profile.id,
      name: `${profile.first_name} ${profile.last_name}`, email: profile.email,
      agreement_text: AGREEMENT, signed_at: new Date().toISOString(), signature_url,
    });

    await svc.entities.AuditLog.create({
      actor_id: user.id, actor_email: user.email,
      action: 'signature.signed', resource: `version:${version_id}`, result: 'ok',
    });
    return Response.json({ ok: true, signature_id: sig.id, signed_at: sig.signed_at });
  } catch (error) {
    return errorResponse(error, 'signDocument');
  }
}