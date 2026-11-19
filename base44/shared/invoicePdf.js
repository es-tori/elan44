// base44/shared/invoicePdf.js
// Mise en page de la facture acquittée (PDF A4) envoyée au stagiaire.

import { jsPDF } from 'npm:jspdf@4.0.0';

const INK = [15, 23, 42];
const MUTED = [100, 116, 139];
const BORDER = [226, 232, 240];
const SURFACE = [248, 250, 252];
const GREEN = [21, 128, 61];

export function euro(value) {
  return `${Number(value || 0).toFixed(2).replace('.', ',')} €`;
}

export function frDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function buildInvoicePdf(data) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 18;

  // Bandeau
  doc.setFillColor(...INK);
  doc.rect(0, 0, W, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(data.issuerName || 'OFAC', M, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (data.issuerContact) doc.text(data.issuerContact, M, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('FACTURE ACQUITTÉE', W - M, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`N° ${data.number}`, W - M, 21, { align: 'right' });
  doc.text(`Émise le ${frDate(data.issuedAt)}`, W - M, 26, { align: 'right' });

  // Client
  doc.setTextColor(...MUTED);
  doc.setFontSize(8);
  doc.text('CLIENT', M, 48);
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(String(data.recipientName || ''), M, 54);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (data.recipientEmail) doc.text(String(data.recipientEmail), M, 59);
  if (data.recipientPhone) doc.text(String(data.recipientPhone), M, 64);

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

  // Moyen de paiement + mentions
  doc.setTextColor(...MUTED);
  doc.setFontSize(9);
  doc.text(`Moyen de paiement : ${data.methodLabel || '—'}`, M, stampY + 26);
  doc.setFontSize(7.5);
  const mentions = [
    `${data.issuerName || 'OFAC'} — facture acquittée, aucun montant restant dû.`,
    data.issuerContact ? `Contact : ${data.issuerContact}` : '',
    'Document généré automatiquement, conservé par l\'organisme de formation.',
  ].filter(Boolean);
  doc.text(mentions, M, 276);
  doc.setTextColor(...MUTED);
  doc.text(`Dossier ${data.reference || ''}`, W - M, 276, { align: 'right' });

  return new Uint8Array(doc.output('arraybuffer'));
}