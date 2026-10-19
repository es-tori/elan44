import { jsPDF } from 'jspdf';

function triggerDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCSV(filename, rows) {
  const escape = (v) => {
    let s = String(v ?? '');
    const stripped = s.replace(/^[\x00-\x20]+/, '');
    if (/^[=+\-@]/.test(stripped)) s = "'" + s;
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = rows.map((r) => r.map(escape).join(';')).join('\n');
  triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), filename + '.csv');
}

export function downloadPDF(filename, title, headers, rows) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(title, 14, 20);
  doc.setFontSize(9);
  const colW = Math.floor(180 / headers.length);
  let y = 30;
  headers.forEach((h, i) => doc.text(String(h), 14 + i * colW, y));
  y += 6;
  rows.forEach((r) => {
    if (y > 280) { doc.addPage(); y = 20; }
    r.forEach((c, i) => doc.text(String(c ?? '').slice(0, 30), 14 + i * colW, y));
    y += 6;
  });
  doc.save(filename + '.pdf');
}