import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';
import { createStageInscription } from '../../shared/stageRegistration.js';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { errorResponse } from '../../shared/publicError.js';

export default async function (req) {
  try {
    const body = await req.json().catch(() => ({}));
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const ip = getClientIp(req);

    if (body.action === 'create') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_create', 15, 24 * 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes depuis cette adresse. Réessayez plus tard.' }, { status: 429 });

      // Anti-abuse challenge, verified server-side: the hidden field must stay
      // empty, the form must have been displayed long enough to be filled by a
      // human, and no more than 3 dossiers per address in 24 h.
      const startedAt = Number(body.started_at || 0);
      const elapsed = Date.now() - startedAt;
      if (body.hp || body.website || !startedAt || elapsed < 2000 || elapsed > 24 * 60 * 60 * 1000) {
        return Response.json({ error: 'Demande refusée. Rechargez la page et réessayez.' }, { status: 400 });
      }
      const emailKey = String(body.email || '').toLowerCase().slice(0, 254);
      const emailOk = await checkRateLimit(svc, `em:${emailKey}`, 'ins_create_email', 3, 24 * 60 * 60 * 1000);
      if (!emailOk.allowed) return Response.json({ error: 'Trop de demandes pour cet email — contactez l\'organisme.' }, { status: 429 });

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

      // Reference gets a random suffix so it can never be guessed from an
      // earlier dossier of the same day.
      const randomSuffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
      const accessToken = crypto.randomUUID();
      const ins = await createStageInscription(svc, stage.id, (currentStage) => svc.entities.Inscription.create({
        reference: `INS-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`,
        access_token: accessToken,
        stage_id: currentStage.id,
        first_name: body.first_name,
        last_name: body.last_name,
        email: body.email,
        phone: body.phone || null,
        birth_date: body.birth_date || null,
        message: body.message || null,
        answers: body.answers && typeof body.answers === 'object' ? body.answers : {},
        payment_method: body.payment_method || null,
        status: 'pending',
        contract_amount: currentStage.price,
        amount_paid: 0,
        source_ip: ip,
      }));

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

      return Response.json({
        reference: ins.reference,
        id: ins.id,
        contract_amount: ins.contract_amount,
        access_token: accessToken,
      });
    }

    if (body.action === 'lookup') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_lookup', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de recherches. Réessayez plus tard.' }, { status: 429 });
      if (!body.reference || !body.email) return Response.json({ error: 'Référence et email requis' }, { status: 400 });
      const refOk = await checkRateLimit(svc, `ref:${String(body.reference).slice(0, 64)}`, 'ins_lookup_ref', 20, 60 * 60 * 1000);
      if (!refOk.allowed) return Response.json({ error: 'Trop de recherches sur ce dossier. Réessayez plus tard.' }, { status: 429 });
      const list = await svc.entities.Inscription.filter({ reference: body.reference, email: body.email }, '-created_date', 1);
      const ins = list[0];
      if (!ins) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });

      // The dossier is only readable with the random token handed to the
      // applicant (emailed link). Older dossiers without one get theirs now.
      let accessToken = ins.access_token || '';
      if (!accessToken) {
        // Dossier déposé avant la mise en place du jeton : il est créé ici et
        // renvoyé une fois, puis exigé pour les consultations suivantes.
        accessToken = crypto.randomUUID();
        await svc.entities.Inscription.update(ins.id, { access_token: accessToken });
      } else if (String(body.access_token || '') !== accessToken) {
        return Response.json({ error: 'Lien de suivi requis : ouvrez le lien reçu par email.' }, { status: 403 });
      }

      const stage = await svc.entities.Stage.get(ins.stage_id).catch(() => null);
      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 10);
      return Response.json({
        access_token: accessToken,
        dossier: {
          reference: ins.reference, first_name: ins.first_name, last_name: ins.last_name,
          status: ins.status, contract_amount: ins.contract_amount, amount_paid: ins.amount_paid,
          created_date: ins.created_date, payment_method: ins.payment_method,
        },
        stage: stage ? { code: stage.code, subtype: stage.subtype, start_date: stage.start_date, end_date: stage.end_date, housing: stage.housing } : null,
        // Payment history is reduced to what the applicant needs to see: no
        // Stripe identifiers, no idempotency keys.
        attempts: attempts.map((a) => ({
          amount: a.amount,
          currency: a.currency,
          status: a.status,
          mode: a.mode,
          created_date: a.created_date,
          installment_number: a.installment_number ?? null,
          total_installments: a.total_installments ?? null,
        })),
      });
    }

    return Response.json({ error: 'action inconnue' }, { status: 400 });
  } catch (error) {
    return errorResponse(error, 'publicInscription');
  }
}