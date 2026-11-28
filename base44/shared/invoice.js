// base44/shared/invoice.js
// Facture acquittée : construction du document et envoi automatique au stagiaire
// dès qu'un dossier est entièrement réglé (paiement en ligne ou encaissement bureau).

import { sendGmail } from './gmailSend.js';
import {
  buildInvoicePdf,
  euro,
  frDate,
  issuerLegalLines,
  DEFAULT_VAT_MENTION,
  DEFAULT_INVOICE_TERMS,
} from './invoicePdf.js';
import { loadTemplate, interpolate } from './inscriptionEmails.js';
import { templateAttachments } from './emailAttachments.js';
import { DEFAULT_APP_ORIGIN } from './appOrigin.js';

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);

function bytesToBase64(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function invoiceEmailHtml(d) {
  const row = (label, value, strong) => `<tr>
    <td style="padding:8px 0;color:#64748b;font-size:14px;">${esc(label)}</td>
    <td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;${strong ? 'font-weight:700;' : ''}">${esc(value)}</td>
  </tr>`;
  return `<div style="font-family:'Inter',Arial,sans-serif;color:#0f172a;">
      <h1 style="margin:0 0 6px;font-size:22px;line-height:1.25;">Votre facture acquittée</h1>
      <p style="margin:0 0 24px;color:#64748b;font-size:14px;">Bonjour ${esc(d.firstName || '')}, votre paiement est enregistré. Vous trouverez votre facture en pièce jointe de cet e-mail.</p>
      <div style="border:1px solid #e5e7eb;border-radius:6px;background:#f8fafc;padding:16px 20px;margin-bottom:20px;">
        <div style="font-size:13px;color:#64748b;">Facture n° <strong style="color:#0f172a;">${esc(d.number)}</strong></div>
        <div style="font-size:13px;color:#64748b;margin-top:4px;">Acquittée le ${esc(frDate(d.paidAt))}</div>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        ${row('Stage', d.stageCode ? `${d.stageCode}${d.stageLabel ? ' — ' + d.stageLabel : ''}` : '—')}
        ${row('Dates', `${frDate(d.stageStart)} au ${frDate(d.stageEnd)}`)}
        ${row('Moyen de paiement', d.methodLabel || '—')}
        ${row('Montant total', euro(d.amountTotal))}
        ${row('Montant réglé', euro(d.amountPaid), true)}
        ${row('Solde dû', euro(0), true)}
      </table>
      <div style="margin-top:24px;padding:12px 16px;border-left:3px solid #15803d;background:#f8fafc;color:#15803d;font-size:14px;font-weight:600;">Facture acquittée — aucun montant restant dû.</div>
      <p style="margin:24px 0 0;font-size:13px;color:#64748b;">La facture est jointe à cet e-mail au format PDF. Vous pouvez aussi la télécharger à tout moment depuis votre espace de suivi : <a href="${esc(d.link || DEFAULT_APP_ORIGIN)}" style="color:#0f172a;font-weight:600;">ouvrir mon dossier</a>.</p>
      <p style="margin:8px 0 0;font-size:13px;color:#64748b;">Une question sur ce document ? Répondez simplement à cet e-mail.</p>
    </div>`;
}

// Numérotation demandée par l'organisme : AAAAMMJJ-B<n>, n étant le rang de la
// facture dans la journée (20261121-B1, 20261121-B2…).
const pad2 = (n) => String(n).padStart(2, '0');

export function invoiceDayKey(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

async function nextInvoiceNumber(svc, date) {
  const prefix = `${invoiceDayKey(date)}-B`;
  const recent = await svc.entities.Invoice.filter({}, '-created_date', 500);
  const list = Array.isArray(recent) ? recent : (recent?.items || []);
  const max = list.reduce((acc, inv) => {
    const n = String(inv.number || '');
    if (!n.startsWith(prefix)) return acc;
    const seq = Number(n.slice(prefix.length));
    return Number.isFinite(seq) ? Math.max(acc, seq) : acc;
  }, 0);
  return `${prefix}${max + 1}`;
}

// Envoie (ou renvoie) la facture acquittée d'un dossier.
// Ne fait rien tant que le dossier n'est pas entièrement réglé.
export async function sendPaidInvoice({ svc, inscriptionId, trigger = 'auto', force = false }) {
  if (!inscriptionId) return { sent: false, reason: 'dossier manquant' };

  const ins = await svc.entities.Inscription.get(inscriptionId).catch(() => null);
  if (!ins || ins.deleted_at) return { sent: false, reason: 'dossier introuvable' };
  if (ins.status === 'rejected' || ins.status === 'cancelled') return { sent: false, reason: 'dossier non éligible' };

  const total = Number(ins.contract_amount || 0);
  const paid = Number(ins.amount_paid || 0);
  if (!(total > 0) || paid + 0.005 < total) return { sent: false, reason: 'dossier non soldé' };

  const stage = ins.stage_id ? await svc.entities.Stage.get(ins.stage_id).catch(() => null) : null;

  let methodLabel = '';
  if (ins.payment_method) {
    const pms = await svc.entities.PaymentMethod.filter({ key: ins.payment_method }, 'order', 1);
    methodLabel = (Array.isArray(pms) ? pms[0] : pms?.items?.[0])?.label || ins.payment_method;
  }

  const orgs = await svc.entities.OrganizationSettings.list('-created_date', 1).catch(() => []);
  const org = (Array.isArray(orgs) ? orgs[0] : orgs?.items?.[0]) || {};
  const issuerName = org.display_name || 'OFAC';
  const issuerContact = [org.public_email, org.public_phone].filter(Boolean).join(' · ');

  const existingList = await svc.entities.Invoice.filter({ inscription_id: ins.id }, '-created_date', 5);
  const existing = (Array.isArray(existingList) ? existingList[0] : existingList?.items?.[0]) || null;

  // Idempotence : une facture déjà envoyée pour ce montant n'est pas renvoyée
  if (existing && !force && existing.sent_at && Number(existing.sent_amount) === paid) {
    return { sent: false, reason: 'déjà envoyée', number: existing.number };
  }

  const now = new Date();
  const number = existing?.number || (await nextInvoiceNumber(svc, now));

  const data = {
    number,
    issuedAt: existing?.issued_at || now.toISOString(),
    paidAt: now.toISOString(),
    reference: ins.reference || '',
    firstName: ins.first_name || '',
    recipientName: `${ins.first_name || ''} ${ins.last_name || ''}`.trim(),
    recipientEmail: ins.email || '',
    recipientPhone: ins.phone || '',
    stageCode: stage?.code || '',
    stageLabel: stage?.public_label || stage?.subtype || '',
    stageStart: stage?.start_date || '',
    stageEnd: stage?.end_date || '',
    amountTotal: total,
    amountPaid: paid,
    methodLabel,
    issuerName,
    issuerContact,
    issuerLegal: issuerLegalLines(org, issuerName),
    vatMention: org.vat_mention || DEFAULT_VAT_MENTION,
    terms: org.invoice_terms || DEFAULT_INVOICE_TERMS,
    link: `${DEFAULT_APP_ORIGIN}/inscription/suivi?ref=${encodeURIComponent(ins.reference || '')}${ins.access_token ? `&t=${encodeURIComponent(ins.access_token)}` : ''}`,
    lineLabel: `Inscription au stage ${stage?.code || ''}${stage?.public_label ? ' — ' + stage.public_label : ''}`.trim(),
    lineSub: stage?.start_date ? `Du ${frDate(stage.start_date)} au ${frDate(stage.end_date)}` : '',
  };

  const patch = {
    inscription_id: ins.id,
    number,
    issued_at: data.issuedAt,
    paid_at: data.paidAt,
    recipient_name: data.recipientName,
    recipient_email: data.recipientEmail,
    stage_code: data.stageCode,
    stage_label: data.stageLabel,
    stage_start: data.stageStart || null,
    stage_end: data.stageEnd || null,
    payment_method: ins.payment_method || null,
    payment_method_label: methodLabel || null,
    amount_total: total,
    amount_paid: paid,
    currency: 'EUR',
    trigger,
  };

  let invoice = existing;
  if (!invoice) {
    invoice = await svc.entities.Invoice.create({ ...patch, revision: 1, send_count: 0 });
  } else {
    invoice = await svc.entities.Invoice.update(invoice.id, {
      ...patch,
      revision: Number(invoice.revision || 1) + (Number(invoice.sent_amount) === paid ? 0 : 1),
    });
  }

  const filename = `facture-${number}.pdf`;
  try {
    const pdfBase64 = bytesToBase64(buildInvoicePdf(data));
    // Modèle éditable depuis Paramètres > Emails automatiques ; le contenu
    // d'origine sert de repli tant qu'aucun modèle n'est enregistré.
    const tpl = await loadTemplate(svc, 'facture', stage?.subtype).catch(() => null);
    const vars = {
      first_name: data.firstName || '',
      last_name: ins.last_name || '',
      reference: data.reference || '',
      invoice_number: number,
      paid_at: frDate(data.paidAt),
      stage_code: data.stageCode || '',
      stage_label: data.stageLabel || '',
      start_date: frDate(data.stageStart),
      end_date: frDate(data.stageEnd),
      amount_total: euro(total),
      amount_paid: euro(paid),
      payment_method: methodLabel || '',
      issuer_name: issuerName,
      issuer_contact: issuerContact || '',
      link: data.link,
    };
    await sendGmail(
      { asServiceRole: svc },
      {
        to: ins.email,
        subject: tpl
          ? interpolate(tpl.subject || '', vars, { escape: false })
          : `Votre facture acquittée n° ${number} — ${issuerName}`,
        html: tpl ? interpolate(tpl.html || '', vars) : invoiceEmailHtml(data),
        // Facture jointe, puis les documents du modèle (variables selon le type de stage).
        attachments: [
          { filename, contentType: 'application/pdf', base64: pdfBase64 },
          ...(tpl ? await templateAttachments(svc, tpl) : []),
        ],
      }
    );
  } catch (e) {
    await svc.entities.Invoice.update(invoice.id, { last_error: String(e.message || e).slice(0, 400) }).catch(() => null);
    return { sent: false, reason: 'email non délivré', number };
  }

  await svc.entities.Invoice.update(invoice.id, {
    sent_at: new Date().toISOString(),
    sent_to: ins.email,
    sent_amount: paid,
    send_count: Number(invoice.send_count || 0) + 1,
    last_error: '',
  });

  await svc.entities.AuditLog.create({
    actor_id: trigger === 'paiement' ? 'stripe' : 'bureau',
    action: 'invoice.sent',
    resource: `inscription:${ins.id}`,
    result: 'ok',
    context: `number=${number}, montant=${paid}, declencheur=${trigger}`,
  }).catch(() => null);

  return { sent: true, number };
}