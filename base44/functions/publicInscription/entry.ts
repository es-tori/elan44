import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';

export default async function (req) {
  try {
    const body = await req.json().catch(() => ({}));
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const ip = getClientIp(req);

    if (body.action === 'create') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_create', 15, 24 * 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes depuis cette adresse. Réessayez plus tard.' }, { status: 429 });
      if (!body.stage_id || !body.first_name || !body.last_name || !body.email) {
        return Response.json({ error: 'Champs obligatoires manquants' }, { status: 400 });
      }
      // Input validation: email format + field length caps (prevents spam/abuse)
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(String(body.email)) || String(body.email).length > 254) {
        return Response.json({ error: 'Email invalide' }, { status: 400 });
      }
      const strFields = { first_name: body.first_name, last_name: body.last_name, phone: body.phone, message: body.message };
      for (const [k, v] of Object.entries(strFields)) {
        if (v != null && String(v).length > (k === 'message' ? 5000 : 200)) {
          return Response.json({ error: `Champ ${k} trop long` }, { status: 400 });
        }
      }
      if (body.answers && typeof body.answers === 'object') {
        for (const [k, v] of Object.entries(body.answers)) {
          if (typeof k !== 'string' || k.length > 100) return Response.json({ error: 'Champ invalide' }, { status: 400 });
          if (v != null && String(v).length > 5000) return Response.json({ error: 'Réponse trop longue' }, { status: 400 });
        }
      }
      const stage = await svc.entities.Stage.get(body.stage_id);
      if (!stage) return Response.json({ error: 'Session introuvable' }, { status: 404 });
      // Fermeture automatique la veille du stage à 23h59 (1 minute avant le jour de début)
      // La date de début est prioritaire : manual_reopen ne peut pas contourner la fermeture
      const closeLimit = stage.start_date ? new Date(new Date(stage.start_date).getTime() - 60 * 1000) : null;
      const isOpen = stage.is_open && (!closeLimit || new Date() < closeLimit);
      if (!isOpen) return Response.json({ error: 'Session fermée aux inscriptions' }, { status: 400 });

      // Anti-spam: limit pending inscriptions per email (max 5 across all sessions)
      const byEmail = await svc.entities.Inscription.filter({ email: body.email }, '-created_date', 50);
      const pendingByEmail = byEmail.filter((i) => i.status === 'pending' || i.status === 'validated').length;
      if (pendingByEmail >= 5) {
        return Response.json({ error: 'Trop d\'inscriptions en cours pour cet email — contactez l\'organisme.' }, { status: 429 });
      }

      if (stage.capacity) {
        const existing = await svc.entities.Inscription.filter({ stage_id: stage.id }, '-created_date', 500);
        const occupied = existing.filter((i) => i.status === 'pending' || i.status === 'validated').length;
        if (occupied >= stage.capacity) return Response.json({ error: 'Session complète' }, { status: 409 });
      }

      const reference = `INS-${Date.now().toString(36).toUpperCase()}`;
      const ins = await svc.entities.Inscription.create({
        reference,
        stage_id: stage.id,
        first_name: body.first_name,
        last_name: body.last_name,
        email: body.email,
        phone: body.phone || null,
        birth_date: body.birth_date || null,
        message: body.message || null,
        payment_method: body.payment_method || null,
        status: 'pending',
        contract_amount: stage.price,
        amount_paid: 0,
        source_ip: ip,
      });

      if (Array.isArray(body.consents)) {
        for (const c of body.consents) {
          await svc.entities.ConsentEvent.create({
            person_email: body.email,
            inscription_id: ins.id,
            purpose: c.purpose,
            version: c.version || '1',
            choice: true,
            source: 'public_form',
          });
        }
      }

      return Response.json({ reference, id: ins.id, contract_amount: stage.price });
    }

    if (body.action === 'lookup') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_lookup', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de recherches. Réessayez plus tard.' }, { status: 429 });
      if (!body.reference || !body.email) return Response.json({ error: 'Référence et email requis' }, { status: 400 });
      const list = await svc.entities.Inscription.filter({ reference: body.reference, email: body.email }, '-created_date', 1);
      const ins = list[0];
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });
      const stage = await svc.entities.Stage.get(ins.stage_id).catch(() => null);
      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 10);
      return Response.json({
        dossier: {
          reference: ins.reference, first_name: ins.first_name, last_name: ins.last_name,
          status: ins.status, contract_amount: ins.contract_amount, amount_paid: ins.amount_paid,
          created_date: ins.created_date, payment_method: ins.payment_method,
        },
        stage: stage ? { code: stage.code, subtype: stage.subtype, start_date: stage.start_date, end_date: stage.end_date, housing: stage.housing } : null,
        attempts,
      });
    }

    return Response.json({ error: 'action inconnue' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}