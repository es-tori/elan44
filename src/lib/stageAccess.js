export const STAGE_CLOSE_DAYS = 2;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Un stage est ouvert aux inscriptions si le drapeau is_open est vrai ET
// (soit une réouverture manuelle, soit on est avant la fermeture auto = début - 2 jours).
export function effectiveOpen(stage, now = new Date()) {
  if (!stage?.is_open) return false;
  if (stage.manual_reopen) return true;
  if (!stage.start_date) return true;
  return now < new Date(new Date(stage.start_date).getTime() - STAGE_CLOSE_DAYS * MS_PER_DAY);
}

// Fermé automatiquement par la date (sans réouverture manuelle).
export function autoClosed(stage, now = new Date()) {
  if (!stage?.is_open || stage.manual_reopen || !stage.start_date) return false;
  return now >= new Date(new Date(stage.start_date).getTime() - STAGE_CLOSE_DAYS * MS_PER_DAY);
}