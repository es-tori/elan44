import { requireDossierAccess, textField } from '../../shared/dossierAccess.js';
import { createUploadSession, requireUploadSession } from '../../shared/uploadSession.js';
import { sendGmail } from '../../shared/gmailSend.js';
import { DEFAULT_APP_ORIGIN } from '../../shared/appOrigin.js';
import { buildVars, escapeHtml } from '../../shared/inscriptionEmails.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';
import { createStageInscription } from '../../shared/stageRegistration.js';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { errorResponse } from '../../shared/publicError.js';
import { resolveForm } from '../../shared/formConditions.js';
import {
  FILE_TYPES,
  MAX_TOTAL_FILES,
  SESSION_TTL_MS,
  fileLimits,
  isSessionId,
  verifyUpload,
} from '../../shared/inscriptionUploads.js';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

async function loadForm(svc) {
  const forms = listOf(await svc.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1));
  return forms[0] || null;
}

/**
 * Relie les dépôts de la session au dossier en cours de création. Les
 * identifiants envoyés par le navigateur sont résolus côté serveur : une pièce
 * d'une autre session, déjà utilisée ou masquée n'est jamais reprise.
 * `resolved` vient du moteur de conditions : la configuration officielle du
 * formulaire décide de la visibilité et du caractère obligatoire.
 */
async function collectPieces(svc, { form, resolved, files, sessionId }) {
  const fields = Array.isArray(form?.fields) ? form.fields : [];
  const pieces = {};
  const acceptedIds = [];
  let total = 0;

  for (const field of fields) {
    if (!FILE_TYPES.includes(field.type)) continue;
    const requested = Array.isArray(files?.[field.id])
      ? files[field.id].filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 64).slice(0, 10)
      : [];
    const label = String(field.label || 'ce champ').slice(0, 120);
    const visible = resolved?.visible?.[field.id] !== false;
    const required = resolved?.required?.[field.id] === true;
    const limits = fileLimits(field);

    if (!visible || requested.length === 0) {
      if (visible && required) {
        return { error: field.type === 'signature' ? `La signature « ${label} » est obligatoire.` : `La pièce « ${label} » est obligatoire.` };
      }
      continue;
    }
    if (requested.length > limits.maxFiles) {
      return { error: `Trop de fichiers pour « ${label} » (${limits.maxFiles} maximum).` };
    }

    const rows = listOf(await svc.entities.InscriptionUpload.filter({ id: { $in: requested } }, '-created_date', 10));
    const valid = rows.filter((row) => row.session_id === sessionId && row.status === 'pending' && row.field_id === field.id);
    if (valid.length !== requested.length) {
      return { error: 'Pièce invalide ou déjà utilisée. Rechargez la page et réessayez.' };
    }
    total += valid.length;
    if (total > MAX_TOTAL_FILES) return { error: 'Trop de pièces jointes dans ce dossier.' };

    const entries = valid.map((row) => ({
      name: String(row.name || 'pièce').slice(0, 180),
      uri: row.file_uri,
      mime: String(row.mime || ''),
      size: Number(row.size || 0),
    }));
    pieces[field.id] = field.type === 'signature' ? entries[0] : entries;
    acceptedIds.push(...valid.map((row) => row.id));
  }

  return { pieces, acceptedIds };
}

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const body = await req.json().catch(() => ({}));
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;
    const ip = getClientIp(req);

    // --- Session temporaire de dépôt : identifiant aléatoire, courte durée de
    // vie, nettoyage des dépôts abandonnés à chaque ouverture ---
    if (body.action === 'upload_session') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_upload_session', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes depuis cette adresse. Réessayez plus tard.' }, { status: 429 });
      const cutoff = new Date(Date.now() - SESSION_TTL_MS).toISOString();
      await svc.entities.InscriptionUpload.deleteMany({ status: 'pending', created_date: { $lt: cutoff } }).catch(() => null);
      return Response.json({ session_id: await createUploadSession(svc) });
    }

    // --- Enregistrement d'une pièce : format réel, taille et nombre vérifiés
    // côté serveur, rattachement à la session de dépôt ---
    if (body.action === 'register_upload') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_upload', 60, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de dépôts. Réessayez plus tard.' }, { status: 429 });
      if (!isSessionId(body.session_id)) {
        return Response.json({ error: 'Session de dépôt invalide.' }, { status: 400 });
      }

      await requireUploadSession(svc, body.session_id);
      const form = await loadForm(svc);
      const field = (form?.fields || []).find((f) => f.id === body.field_id);
      if (!field || !FILE_TYPES.includes(field.type)) {
        return Response.json({ error: 'Champ inconnu.' }, { status: 400 });
      }
      const limits = fileLimits(field);

      const pendingForField = listOf(await svc.entities.InscriptionUpload.filter(
        { session_id: body.session_id, field_id: field.id, status: 'pending' }, '-created_date', 12,
      ));
      if (pendingForField.length >= limits.maxFiles) {
        return Response.json({ error: `Maximum ${limits.maxFiles} fichier(s) pour ce champ.` }, { status: 400 });
      }
      const pendingTotal = await svc.entities.InscriptionUpload.count({ session_id: body.session_id, status: 'pending' });
      if (Number(pendingTotal || 0) >= MAX_TOTAL_FILES) {
        return Response.json({ error: 'Trop de pièces pour ce dossier.' }, { status: 400 });
      }

      // Une pièce déjà rattachée à un dossier ne peut jamais resservir.
      const reused = listOf(await svc.entities.InscriptionUpload.filter({ file_uri: body.file_uri, status: 'attached' }, '-created_date', 1));
      if (reused.length) return Response.json({ error: 'Cette pièce appartient déjà à un dossier.' }, { status: 409 });

      const checked = await verifyUpload(svc, {
        file_uri: body.file_uri,
        file_name: body.file_name,
        accept: limits.accept,
        maxBytes: limits.maxBytes,
      });
      if (checked.error) return Response.json({ error: checked.error }, { status: 400 });

      const row = await svc.entities.InscriptionUpload.create({
        session_id: body.session_id,
        field_id: field.id,
        kind: field.type === 'signature' ? 'signature' : 'file',
        name: checked.name,
        mime: checked.mime,
        size: checked.size,
        file_uri: body.file_uri,
        status: 'pending',
      });
      return Response.json({ id: row.id, name: row.name, size: row.size, mime: row.mime });
    }

    // --- Retrait / remplacement d'une pièce avant validation ---
    if (body.action === 'discard_upload') {
      if (!isSessionId(body.session_id) || !body.upload_id) {
        return Response.json({ error: 'Paramètres manquants' }, { status: 400 });
      }
      await requireUploadSession(svc, body.session_id);
      const discardOk = await checkRateLimit(svc, ip, 'ins_discard', 60, 60 * 60 * 1000);
      if (!discardOk.allowed) return Response.json({ error: 'Trop de demandes' }, { status: 429 });
      const rows = listOf(await svc.entities.InscriptionUpload.filter(
        { id: String(body.upload_id).slice(0, 64), session_id: body.session_id, status: 'pending' }, '-created_date', 1,
      ));
      if (rows.length) await svc.entities.InscriptionUpload.delete(rows[0].id).catch(() => null);
      return Response.json({ ok: true });
    }

    if (body.action === 'create') {
      for (const field of ['stage_id', 'first_name', 'last_name', 'email']) textField(body[field], field === 'email' ? 254 : 200, field);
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
      const cleanAnswers = {};
      if (body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) {
        for (const [k, v] of Object.entries(body.answers)) {
          if (typeof k !== 'string' || k.length > 100) return Response.json({ error: 'Champ invalide' }, { status: 400 });
          if (v != null && typeof v === 'object' && !Array.isArray(v)) return Response.json({ error: 'Réponse invalide' }, { status: 400 });
          if (v != null && String(v).length > 5000) return Response.json({ error: 'Réponse trop longue' }, { status: 400 });
          cleanAnswers[k] = v;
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

      // Pièces et signatures : résolues depuis la session de dépôt, jamais
      // depuis un identifiant fourni librement par le navigateur.
      const form = await loadForm(svc);
      const sessionId = body.session_id || null;
      const uploadSession = sessionId ? await requireUploadSession(svc, sessionId) : null;

      // Le serveur recalcule lui-même les questions visibles, les options
      // autorisées et les champs obligatoires depuis la configuration
      // officielle : les valeurs d'une question masquée ou d'une option
      // devenue indisponible ne sont jamais enregistrées.
      const resolved = resolveForm(form, {
        values: cleanAnswers,
        payment_method: body.payment_method,
        stage: { id: stage.id, type: stage.type, subtype: stage.subtype, start_date: stage.start_date },
        birth_date: body.birth_date,
      });
      const activeAnswers = {};
      for (const [key, value] of Object.entries(cleanAnswers)) {
        if (resolved.visible[key] === false) continue;
        const allowed = resolved.allowedOptions[key];
        if (allowed) {
          if (Array.isArray(value)) {
            const kept = value.filter((v) => allowed.includes(v));
            if (!kept.length) continue;
            activeAnswers[key] = kept;
            continue;
          }
          if (!allowed.includes(value)) continue;
        }
        activeAnswers[key] = value;
      }
      for (const field of Array.isArray(form?.fields) ? form.fields : []) {
        if (resolved.visible[field.id] === false) continue;
        if (resolved.required[field.id] !== true) continue;
        // Pièces, signatures et acceptations ont leur propre contrôle.
        if (FILE_TYPES.includes(field.type) || field.type === 'agreement') continue;
        const value = activeAnswers[field.id];
        const empty = value == null || (Array.isArray(value) ? value.length === 0 : String(value).trim() === '');
        if (empty) {
          return Response.json({ error: `Le champ « ${String(field.label || 'obligatoire').slice(0, 120)} » est obligatoire.` }, { status: 400 });
        }
      }

      const collected = sessionId
        ? await collectPieces(svc, { form, resolved, files: body.files, sessionId })
        : { pieces: {}, acceptedIds: [] };
      if (collected.error) return Response.json({ error: collected.error }, { status: 400 });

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
        answers: { ...activeAnswers, ...collected.pieces },
        payment_method: body.payment_method || null,
        status: 'pending',
        contract_amount: currentStage.price,
        amount_paid: 0,
        source_ip: ip,
      }));

      // Rattachement des pièces retenues, puis nettoyage des dépôts abandonnés
      // ou remplacés de cette session.
      const now = new Date().toISOString();
      for (const id of collected.acceptedIds) {
        await svc.entities.InscriptionUpload.updateMany(
          { id, status: 'pending' },
          { $set: { status: 'attached', inscription_id: ins.id, attached_at: now } },
        ).catch(() => null);
      }
      if (uploadSession) {
        await svc.entities.InscriptionUploadSession.update(uploadSession.id, { status: 'used' });
      }
      if (sessionId) {
        await svc.entities.InscriptionUpload.deleteMany({ session_id: sessionId, status: 'pending' }).catch(() => null);
      }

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

    // Reference/email alone never grant access. Recovery sends only to the
    // address already stored on the dossier and never returns its token.
    if (body.action === 'request_access_link') {
      const reference = textField(body.reference, 64, 'référence');
      const email = textField(body.email, 254, 'email');
      const ipOk = await checkRateLimit(svc, ip, 'ins_recovery_ip', 5, 60 * 60 * 1000);
      const dossierOk = await checkRateLimit(svc, `ref:${reference}`, 'ins_recovery_ref', 3, 60 * 60 * 1000);
      if (!ipOk.allowed || !dossierOk.allowed) return Response.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
      const rows = await svc.entities.Inscription.filter({ reference, email }, '-created_date', 1);
      let ins = listOf(rows)[0];
      if (ins && !ins.deleted_at) {
        try {
          if (!ins.access_token) {
            await svc.entities.Inscription.updateMany(
              { id: ins.id, $or: [{ access_token: { $exists: false } }, { access_token: null }, { access_token: '' }] },
              { $set: { access_token: crypto.randomUUID() } },
            );
            ins = await svc.entities.Inscription.get(ins.id);
          }
          if (ins.access_token) {
            const vars = buildVars(ins, DEFAULT_APP_ORIGIN, null);
            await sendGmail(base44, {
              to: ins.email, subject: 'Votre lien de suivi OFAC',
              html: `<p>Voici votre lien personnel pour consulter votre dossier.</p><p><a href="${escapeHtml(vars.link)}">Suivre mon dossier</a></p><p>Si vous n'avez pas demandé ce lien, ignorez ce message.</p>`,
            });
          }
        } catch (error) { console.error('[request_access_link] envoi impossible'); }
      }
      return Response.json({ accepted: true });
    }

    if (body.action === 'lookup') {
      const ipOk = await checkRateLimit(svc, ip, 'ins_lookup', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de recherches. Réessayez plus tard.' }, { status: 429 });
      const ins = await requireDossierAccess(svc, body);
      const accessToken = body.access_token;

      const stage = await svc.entities.Stage.get(ins.stage_id).catch(() => null);
      const attempts = await svc.entities.PaymentAttempt.filter({ inscription_id: ins.id }, '-created_date', 10);
      return Response.json({
        access_token: accessToken,
        dossier: {
          reference: ins.reference, first_name: ins.first_name, last_name: ins.last_name,
          status: ins.status, contract_amount: ins.contract_amount, amount_paid: ins.amount_paid,
          created_date: ins.created_date, payment_method: ins.payment_method, registered_at: ins.registered_at,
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