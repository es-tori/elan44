// base44/shared/invoicePdf.js
// Mise en page de la facture acquittée (PDF A4) envoyée au stagiaire.
// Les mentions légales proviennent de OrganizationSettings (Paramètres > Identité).

import { jsPDF } from 'npm:jspdf@4.0.0';

const INK = [15, 23, 42];
const MUTED = [100, 116, 139];
const BORDER = [226, 232, 240];
const SURFACE = [248, 250, 252];
const GREEN = [21, 128, 61];

export const DEFAULT_VAT_MENTION = 'TVA non applicable, article 293 B du CGI.';
export const DEFAULT_INVOICE_TERMS = "Paiement comptant à réception de la facture. Tout retard de paiement entraîne des pénalités au taux d'intérêt légal ainsi qu'une indemnité forfaitaire de recouvrement de 40 € (art. L441-10 du Code de commerce).";

export function euro(value) {
  return `${Number(value || 0).toFixed(2).replace('.', ',')} €`;
}

export function frDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

// Identité de l'organisme imprimée en haut de la facture : dénomination,
// forme juridique, adresse, identifiants légaux.
export function issuerLegalLines(org, fallbackName) {
  const city = [org?.postal_code, org?.city].filter(Boolean).join(' ');
  return [
    org?.legal_name || fallbackName || 'OFAC',
    [org?.legal_form, org?.capital ? `au capital de ${org.capital}` : ''].filter(Boolean).join(' '),
    [org?.address, city].filter(Boolean).join(' — '),
    [
      org?.siret ? `SIRET ${org.siret}` : '',
      org?.rcs ? `RCS ${org.rcs}` : '',
      org?.naf_code ? `NAF ${org.naf_code}` : '',
    ].filter(Boolean).join(' · '),
    org?.vat_number ? `TVA intracommunautaire ${org.vat_number}` : '',
    [org?.iban ? `IBAN ${org.iban}` : '', org?.bic ? `BIC ${org.bic}` : ''].filter(Boolean).join(' · '),
  ].filter(Boolean);
}

// Données du PDF reconstituées depuis la facture enregistrée (téléchargement).
export function invoiceDataFromRecords(inv, ins, org) {
  const issuerName = org?.display_name || 'OFAC';
  return {
    number: inv.number,
    issuedAt: inv.issued_at,
    paidAt: inv.paid_at,
    reference: ins?.reference || '',
    firstName: ins?.first_name || '',
    recipientName: inv.recipient_name || '',
    recipientEmail: inv.recipient_email || '',
    recipientPhone: ins?.phone || '',
    stageCode: inv.stage_code || '',
    stageLabel: inv.stage_label || '',
    stageStart: inv.stage_start || '',
    stageEnd: inv.stage_end || '',
    amountTotal: Number(inv.amount_total || 0),
    amountPaid: Number(inv.amount_paid || 0),
    methodLabel: inv.payment_method_label || '',
    issuerName,
    issuerContact: [org?.public_email, org?.public_phone].filter(Boolean).join(' · '),
    issuerLegal: issuerLegalLines(org, issuerName),
    vatMention: org?.vat_mention || DEFAULT_VAT_MENTION,
    terms: org?.invoice_terms || DEFAULT_INVOICE_TERMS,
    lineLabel: `Inscription au stage ${inv.stage_code || ''}${inv.stage_label ? ' — ' + inv.stage_label : ''}`.trim(),
    lineSub: inv.stage_start ? `Du ${frDate(inv.stage_start)} au ${frDate(inv.stage_end)}` : '',
  };
}

export function buildInvoicePdf(data) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 18;
  const BAND = 44;

  // Bandeau : identité de l'organisme
  doc.setFillColor(...INK);
  doc.rect(0, 0, W, BAND, 'F');
  doc.setTextColor(255, 255, 255);

  const legal = Array.isArray(data.issuerLegal) && data.issuerLegal.length
    ? data.issuerLegal
    : [data.issuerName || 'OFAC'];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(String(legal[0]).slice(0, 70), M, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  let ly = 18.5;
  const legalLines = legal.slice(1).flatMap((l) => doc.splitTextToSize(String(l), 92)).slice(0, 4);
  for (const line of legalLines) {
    doc.text(line, M, ly);
    ly += 4;
  }
  if (data.issuerContact) doc.text(String(data.issuerContact).slice(0, 80), M, Math.min(ly + 0.5, BAND - 5));

  // Bandeau : références de la facture
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('FACTURE ACQUITTÉE', W - M, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`N° ${data.number}`, W - M, 19.5, { align: 'right' });
  doc.text(`Émise le ${frDate(data.issuedAt)}`, W - M, 24.5, { align: 'right' });
  doc.text(`Acquittée le ${frDate(data.paidAt)}`, W - M, 29.5, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text(`Dossier ${data.reference || '—'}`, W - M, 35, { align: 'right' });

  // Client
  doc.setTextColor(...MUTED);
  doc.setFontSize(8);
  doc.text('CLIENT', M, 56);
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(String(data.recipientName || ''), M, 62);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  let cy = 67;
  if (data.recipientEmail) {
    doc.text(String(data.recipientEmail), M, cy);
    cy += 5;
  }
  if (data.recipientPhone) doc.text(String(data.recipientPhone), M, cy);

  // En-tête du tableau
  let y = 78;
  doc.setFillColor(...SURFACE);
  doc.rect(M, y, W - 2 * M, 9, 'F');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('DÉSIGNATION', M + 4, y + 6);
  doc.text('MONTANT', W - M - 4, y + 6, { align: 'right' });
  y += 9;

  // Ligne de facturation
  const labelLines = doc.splitTextToSize(String(data.lineLabel || ''), W - 2 * M - 45);
  doc.setTextColor(...INK);
  doc.setFontSize(10);
  doc.text(labelLines, M + 4, y + 7);
  doc.text(euro(data.amountTotal), W - M - 4, y + 7, { align: 'right' });
  const subY = y + 7 + Math.max(0, labelLines.length - 1) * 5 + 5;
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(String(data.lineSub || ''), M + 4, subY);
  doc.setDrawColor(...BORDER);
  y = subY + 6;
  doc.line(M, y, W - M, y);

  // Totaux
  const boxW = 80;
  const bx = W - M - boxW;
  let ty = y + 8;
  const rows = [
    ['Total', euro(data.amountTotal)],
    ['Réglé', euro(data.amountPaid)],
  ];
  doc.setFontSize(9);
  for (const [label, value] of rows) {
    doc.setTextColor(...MUTED);
    doc.text(label, bx, ty);
    doc.setTextColor(...INK);
    doc.text(value, W - M, ty, { align: 'right' });
    ty += 7;
  }
  doc.setDrawColor(...BORDER);
  doc.line(bx, ty - 4, W - M, ty - 4);
  ty += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text('Solde dû', bx, ty);
  doc.text(euro(0), W - M, ty, { align: 'right' });
  doc.setFont('helvetica', 'normal');

  // Cachet « acquittée »
  const stampY = y + 8;
  doc.setDrawColor(...GREEN);
  doc.setLineWidth(0.6);
  doc.roundedRect(M, stampY, 62, 17, 2, 2);
  doc.setTextColor(...GREEN);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('ACQUITTÉE', M + 31, stampY + 8, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`le ${frDate(data.paidAt)}`, M + 31, stampY + 13, { align: 'center' });
  doc.setLineWidth(0.2);

  // Moyen de paiement
  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.text(`Moyen de paiement : ${data.methodLabel || '—'}`, M, stampY + 26);

  // Mentions légales obligatoires
  const footer = [
    data.vatMention || DEFAULT_VAT_MENTION,
    data.terms || DEFAULT_INVOICE_TERMS,
    'Facture acquittée : aucun montant restant dû. Document généré automatiquement et conservé par l\'organisme de formation.',
  ].filter(Boolean);
  doc.setFontSize(7);
  const footerLines = footer.flatMap((t) => doc.splitTextToSize(String(t), W - 2 * M)).slice(0, 9);
  let fy = 268;
  for (const line of footerLines) {
    doc.text(line, M, fy);
    fy += 3.4;
  }

  return new Uint8Array(doc.output('arraybuffer'));
}