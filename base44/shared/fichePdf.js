// base44/shared/fichePdf.js
// Fiche d'inscription (PDF A4, une page par stagiaire) : jointe à l'email de
// confirmation et imprimable depuis la fiche du stage. Charte Élan : encre
// ardoise, accent ambre. Les réponses viennent de la définition officielle du
// formulaire ; aucun lien public n'est utilisé, les pièces sont relues dans le
// stockage privé.

import { inscriptionDateLabels } from './inscriptionDates.js';
import { jsPDF } from 'npm:jspdf@4.0.0';

const INK = [15, 23, 42];
const MUTED = [100, 116, 139];
const AMBER = [245, 158, 11];
const AMBER_BAND = [254, 243, 199];
const AMBER_SOFT = [255, 251, 235];
const SLATE_SOFT = [241, 245, 249];
const BORDER = [226, 232, 240];

const W = 210;
const M = 15;
const CONTENT_W = W - 2 * M;
const COL_W = 88;
const COL_GAP = CONTENT_W - 2 * COL_W;
const BOTTOM = 276;

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

// Helvetica (jsPDF) ne connaît que le latin-1 et l'euro : on neutralise le reste.
export function pdfText(value) {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\r\t]+/g, ' ')
    .replace(/[^\n\u0020-\u00ff\u20ac]/g, '');
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function parseDate(value) {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
const shortDate = (value) => {
  const d = parseDate(value);
  return d ? `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}` : '';
};
const longDate = (value) => {
  const d = parseDate(value);
  return d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
};

async function fetchPrivateBytes(svc, uri) {
  try {
    const { signed_url } = await svc.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: 120 });
    const res = await fetch(signed_url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    return null;
  }
}

async function fetchPublicBytes(url) {
  try {
    if (!/^https:\/\//i.test(String(url || ''))) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    return null;
  }
}

function imageFormat(bytes) {
  if (!bytes || bytes.length < 4) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'PNG';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'JPEG';
  return null;
}

/** Données communes à toutes les fiches d'un même envoi (une seule lecture). */
export async function loadFicheContext(svc) {
  const [orgs, forms, methods] = await Promise.all([
    svc.entities.OrganizationSettings.list('-created_date', 1).then(listOf),
    svc.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1).then(listOf),
    svc.entities.PaymentMethod.list('order', 50).then(listOf).catch(() => []),
  ]);
  const org = orgs[0] || null;
  const logoBytes = org?.logo_url ? await fetchPublicBytes(org.logo_url) : null;
  return {
    svc,
    org,
    form: forms[0] || null,
    logoBytes: imageFormat(logoBytes) ? logoBytes : null,
    methodLabels: new Map(methods.map((m) => [m.key, m.label])),
  };
}

const matches = (field, re) => re.test(String(field.label || ''));

function answerText(field, value) {
  if (value == null || value === '') return '';
  if (field.type === 'agreement') return value ? 'Accepté' : '';
  if (field.type === 'checkbox' && typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (field.type === 'date') return longDate(value) || String(value);
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (typeof value === 'object') return '';
  return String(value);
}

/** Charge les pièces d'un dossier utiles à la fiche : photo et signature. */
async function loadMedia(ctx, ins, fields) {
  const answers = ins.answers || {};
  let photo = null;
  let signature = null;
  for (const f of fields) {
    const v = answers[f.id];
    if (f.type === 'signature' && v?.uri && !signature) {
      signature = await fetchPrivateBytes(ctx.svc, v.uri);
    } else if (f.type === 'file' && matches(f, /photo/i) && !photo) {
      const entry = Array.isArray(v) ? v.find((e) => /^image\/(png|jpe?g)$/.test(e?.mime || '')) : null;
      if (entry?.uri) photo = await fetchPrivateBytes(ctx.svc, entry.uri);
    }
  }
  return {
    photo: imageFormat(photo) ? photo : null,
    signature: imageFormat(signature) ? signature : null,
  };
}

function addImageFit(doc, bytes, x, y, maxW, maxH, align = 'left') {
  try {
    const fmt = imageFormat(bytes);
    const props = doc.getImageProperties(bytes);
    const ratio = Math.min(maxW / props.width, maxH / props.height);
    const w = props.width * ratio;
    const h = props.height * ratio;
    const dx = align === 'right' ? x + maxW - w : align === 'center' ? x + (maxW - w) / 2 : x;
    doc.addImage(bytes, fmt, dx, y, w, h);
    return { w, h };
  } catch (e) {
    return null;
  }
}

function drawFooter(doc, ctx, page, total) {
  const org = ctx.org;
  doc.setDrawColor(...BORDER);
  doc.line(M, 285, W - M, 285);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  const contact = [org?.legal_name || org?.display_name || 'OFAC', org?.public_email, org?.public_phone].filter(Boolean).join(' · ');
  doc.text(pdfText(contact).slice(0, 110), M, 290);
  doc.text(`Document confidentiel · ${page}/${total}`, W - M, 290, { align: 'right' });
}

function drawHeader(doc, ctx, compact) {
  const org = ctx.org;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.setFontSize(compact ? 9 : 11);
  doc.text(pdfText(org?.legal_name || org?.display_name || 'OFAC'), M, compact ? 12 : 17);
  if (!compact && org?.project_name) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(org.project_name), M, 22);
  }
  if (!compact && ctx.logoBytes) addImageFit(doc, ctx.logoBytes, W - M - 26, 8, 26, 22, 'right');
  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.8);
  doc.line(M, compact ? 15 : 33, W - M, compact ? 15 : 33);
  doc.setLineWidth(0.2);
}

function drawFiche(doc, ctx, { ins, stage, lieu }, media, state) {
  const fields = Array.isArray(ctx.form?.fields) ? ctx.form.fields : [];
  const answers = ins.answers || {};
  let y = 0;

  const newPage = () => {
    doc.addPage();
    state.pages += 1;
    drawHeader(doc, ctx, true);
    y = 24;
  };
  const ensure = (h) => { if (y + h > BOTTOM) newPage(); };

  drawHeader(doc, ctx, false);

  // Identité
  const last = pdfText(ins.last_name || '').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...AMBER);
  doc.text("FICHE D'INSCRIPTION", M, 45);
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  const nameLines = doc.splitTextToSize(pdfText(`${ins.first_name || ''} ${last}`.trim()), 90).slice(0, 2);
  doc.text(nameLines, M, 53);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(pdfText(`Dossier ${ins.reference || ''}`), M, 53 + nameLines.length * 7);

  if (media.photo) addImageFit(doc, media.photo, 108, 38, 26, 32, 'center');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text(pdfText(stage?.code || ''), W - M, 46, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const dates = inscriptionDateLabels(ins);
  doc.setFontSize(8);
  doc.text(pdfText(`Pré-inscrit le : ${dates.preregistered}`), W - M, 52, { align: 'right' });
  doc.text(pdfText(`Inscrit le : ${dates.registered}`), W - M, 58, { align: 'right' });
  y = 76;

  const section = (title, badge) => {
    ensure(20);
    doc.setFillColor(...AMBER_BAND);
    doc.rect(M, y, CONTENT_W, 9, 'F');
    doc.setFillColor(...AMBER);
    doc.rect(M, y, 1.8, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(pdfText(title), M + 5, y + 6);
    if (badge) {
      const text = pdfText(badge);
      doc.setFontSize(8.5);
      const bw = doc.getTextWidth(text) + 8;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(W - M - bw - 3, y + 1.6, bw, 5.8, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'normal');
      doc.text(text, W - M - bw / 2 - 3, y + 5.6, { align: 'center' });
    }
    y += 12;
  };

  // Place des paires libellé / valeur sur deux colonnes (pleine largeur si long).
  const grid = (items) => {
    let col = 0;
    let rowY = y;
    let rowH = 0;
    const flush = () => { y = rowY + rowH + 3; rowH = 0; col = 0; rowY = y; };
    for (const { label, value } of items) {
      const text = pdfText(value);
      const wide = text.length > 80 || text.includes('\n');
      if (wide && col === 1) flush();
      const width = wide ? CONTENT_W : COL_W;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const lines = doc.splitTextToSize(text, width - 6);
      const labelLines = doc.splitTextToSize(pdfText(label), width);
      const h = labelLines.length * 4.2 + 2 + lines.length * 4.2 + 4;
      if (rowY + Math.max(rowH, h) > BOTTOM) {
        y = rowY + rowH;
        ensure(h + 2);
        rowY = y; rowH = 0; col = 0;
      }
      const x = M + (col === 1 ? COL_W + COL_GAP : 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      doc.text(labelLines, x, rowY + 3.5);
      const boxY = rowY + labelLines.length * 4.2 + 1.5;
      doc.setFillColor(...AMBER_SOFT);
      doc.roundedRect(x, boxY, width, lines.length * 4.2 + 3.5, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...INK);
      doc.text(lines, x + 3, boxY + 4.6);
      rowH = Math.max(rowH, h);
      if (wide) { flush(); } else if (col === 0) { col = 1; } else { flush(); }
    }
    if (col === 1) flush();
  };

  const filled = fields
    .filter((f) => !['file', 'signature'].includes(f.type))
    .map((f) => ({ field: f, value: answerText(f, answers[f.id]) }))
    .filter((e) => e.value !== '');

  const isCivility = (f) => matches(f, /civilit|sexe|genre/i);
  const isEmergency = (f) => matches(f, /urgence/i);
  const isCore = (f) => matches(f, /adresse|code postal|^ville/i);

  const civility = ins.civility || filled.find((e) => isCivility(e.field))?.value || '';
  const core = [
    ...filled.filter((e) => isCore(e.field) && !isEmergency(e.field)).map((e) => ({ label: e.field.label, value: e.value })),
    { label: 'Téléphone', value: ins.phone || '' },
    { label: 'Mail', value: ins.email || '' },
    { label: 'Date de naissance', value: longDate(ins.birth_date) },
  ].filter((i) => i.value);
  section('Informations du stagiaire', civility);
  grid(core);

  const emergency = filled.filter((e) => isEmergency(e.field));
  if (emergency.length) {
    section("Personne à contacter en cas d'urgence");
    grid(emergency.map((e) => ({ label: e.field.label, value: e.value })));
  }

  const rest = filled.filter((e) => !isCivility(e.field) && !isEmergency(e.field) && !isCore(e.field));
  const extra = rest.map((e) => ({ label: e.field.label, value: e.value }));
  const method = ctx.methodLabels.get(ins.payment_method) || ins.payment_method;
  if (method) extra.push({ label: 'Moyen de règlement', value: method });
  if (ins.message) extra.push({ label: 'Message', value: ins.message });
  if (extra.length) {
    section('Informations complémentaires');
    grid(extra);
  }

  // Stage
  section('Stage');
  const stageText = pdfText([
    stage?.code,
    lieu?.name,
    stage?.start_date ? `du ${shortDate(stage.start_date)} au ${shortDate(stage.end_date)}` : '',
    stage?.subtype,
    stage?.price != null ? `${Number(stage.price)} €` : '',
  ].filter(Boolean).join(' - '));
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const stageLines = doc.splitTextToSize(stageText, CONTENT_W - 8);
  ensure(stageLines.length * 4.2 + 10);
  doc.setFillColor(...SLATE_SOFT);
  doc.roundedRect(M, y, CONTENT_W, stageLines.length * 4.2 + 5, 1.5, 1.5, 'F');
  doc.setTextColor(...INK);
  doc.text(stageLines, M + 4, y + 5.6);
  y += stageLines.length * 4.2 + 10;

  // Signature
  if (media.signature) {
    ensure(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text('Signature', M, y + 3);
    addImageFit(doc, media.signature, M, y + 6, 60, 22);
  }
}

/**
 * Construit un PDF : une fiche (une ou plusieurs pages) par élément de `items`
 * ({ ins, stage, lieu }). Renvoie les octets du fichier.
 */
export async function buildFichesPdf(ctx, items) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const state = { pages: 1 };
  const fields = Array.isArray(ctx.form?.fields) ? ctx.form.fields : [];
  const starts = [];
  for (let i = 0; i < items.length; i += 1) {
    if (i > 0) { doc.addPage(); state.pages += 1; }
    starts.push(state.pages);
    const media = await loadMedia(ctx, items[i].ins, fields);
    drawFiche(doc, ctx, items[i], media, state);
  }
  const total = state.pages;
  for (let p = 1; p <= total; p += 1) {
    doc.setPage(p);
    drawFooter(doc, ctx, p, total);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function buildFichePdfBase64(svc, ins, stage) {
  const ctx = await loadFicheContext(svc);
  const lieu = stage?.lieu_id ? await svc.entities.Lieu.get(stage.lieu_id).catch(() => null) : null;
  const bytes = await buildFichesPdf(ctx, [{ ins, stage, lieu }]);
  return bytesToBase64(bytes);
}