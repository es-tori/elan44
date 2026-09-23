export const CONSENT_VERSION = 'card3x-v1';

export function splitAmount(totalCents, count) {
  count = count || 3;
  const base = Math.floor(totalCents / count);
  const remainder = totalCents % count;
  const amounts = [];
  for (let i = 0; i < count; i++) amounts.push(i < remainder ? base + 1 : base);
  return amounts;
}

export function addMonthsWithClamping(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

export function calculateInstallmentDates(startDate, count) {
  count = count || 3;
  const dates = [];
  for (let i = 0; i < count; i++) dates.push(addMonthsWithClamping(startDate, i));
  return dates;
}

export function buildConsentText(amounts, dates) {
  const fmtDate = (d) => {
    const dt = d instanceof Date ? d : new Date(d);
    return dt.toLocaleDateString('fr-FR');
  };
  const parts = [];
  for (let i = 1; i < amounts.length; i++) {
    parts.push(`${(amounts[i] / 100).toFixed(2)} € le ${fmtDate(dates[i])}`);
  }
  return `J'autorise OFAC à débiter automatiquement ma carte : ${parts.join(' et ')} (échéances 2 à ${amounts.length} sur ${amounts.length}, sans frais).`;
}