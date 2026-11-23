import { errorResponse } from '../../shared/publicError.js';
import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';

const str = (value, max) => (value == null || value === '' ? null : String(value).slice(0, max));

// Création manuelle d'un dossier d'inscription par le bureau, sur n'importe
// quel stage (y compris fermé ou complet), avec tous les champs du dossier.
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const body = await req.json().catch(() => ({}));
    if (body.action !== 'create') return Response.json({ error: 'action inconnue' }, { status: 400 });

    const svc = base44.asServiceRole;
    const stageId = String(body.stage_id || '');
    const first = str(body.first_name, 100);
    const last = str(body.last_name, 100);
    const email = str(body.email, 254);
    if (!stageId) return Response.json({ error: 'Sélectionnez un stage' }, { status: 400 });
    if (!first || !last || !email) return Response.json({ error: 'Nom, prénom et email sont obligatoires' }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: 'Email invalide' }, { status: 400 });

    const stage = await svc.entities.Stage.get(stageId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!stage) return Response.json({ error: 'Stage introuvable' }, { status: 404 });

    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
    const contract = Number.isFinite(Number(body.contract_amount)) ? Math.max(0, Number(body.contract_amount)) : Number(stage.price || 0);
    const paid = Number.isFinite(Number(body.amount_paid)) ? Math.max(0, Number(body.amount_paid)) : 0;

    const inscription = await svc.entities.Inscription.create({
      reference: `INS-${Date.now().toString(36).toUpperCase()}-${suffix}`,
      access_token: crypto.randomUUID(),
      stage_id: stage.id,
      first_name: first,
      last_name: last,
      email,
      phone: str(body.phone, 50),
      birth_date: str(body.birth_date, 20),
      message: str(body.message, 5000),
      payment_method: str(body.payment_method, 60),
      internal_notes: str(body.internal_notes, 5000),
      status: body.status === 'validated' ? 'validated' : 'pending',
      contract_amount: contract,
      amount_paid: paid,
      source_ip: 'bureau',
    });

    return Response.json({ inscription });
  } catch (error) {
    return errorResponse(error, 'adminInscription');
  }
}
