// Dates du dossier : created_date est l'horodatage de création fourni par Base44.
// registered_at est facultatif et ne doit jamais être reconstitué depuis created_date.
export const REGISTRATION_TIME_ZONE = 'Europe/Paris';
export function isFullyPaid(ins) {
  if (!ins || ins.deleted_at || ['rejected', 'cancelled'].includes(ins.status)) return false;
  const total = Number(ins.contract_amount || 0);
  const paid = Number(ins.amount_paid || 0);
  return Number.isFinite(total) && Number.isFinite(paid) && total > 0 && paid + 0.005 >= total;
}
export function firstRegistrationPatch(before, paymentPatch, now = new Date().toISOString()) {
  if (!before || before.registered_at != null && before.registered_at !== '') return {};
  if (!Object.prototype.hasOwnProperty.call(paymentPatch, 'amount_paid')) return {};
  // Un import déjà soldé, un renvoi de facture, une baisse de tarif ou un
  // changement de statut ne constituent pas un nouveau règlement intégral.
  const oldPaid = Number(before.amount_paid || 0);
  const newPaid = Number(paymentPatch.amount_paid);
  if (!Number.isFinite(newPaid) || newPaid <= oldPaid || isFullyPaid(before)) return {};
  if (Number(before.contract_amount || 0) !== Number(paymentPatch.contract_amount ?? before.contract_amount ?? 0)) return {};
  if (!isFullyPaid({ ...before, ...paymentPatch })) return {};
  return { registered_at: new Date(now).toISOString() };
}
export function formatRegistrationDate(value) {
  if (!value) return null;
  // Les horodatages Base44 sans suffixe de fuseau représentent l'heure UTC.
  // Normalisation à la lecture seulement : aucune ancienne valeur n'est modifiée.
  const text = String(value);
  const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text) ? text + 'Z' : text;
  const date = new Date(utc);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: REGISTRATION_TIME_ZONE }).format(date);
}
export function inscriptionDateLabels(ins = {}) {
  return {
    preregistered: formatRegistrationDate(ins.created_date) || 'Date de pré-inscription non renseignée',
    registered: formatRegistrationDate(ins.registered_at) || (ins.registration_history_unknown === true || isFullyPaid(ins) ? "Date d'inscription non renseignée" : 'Inscription non confirmée'),
  };
}
