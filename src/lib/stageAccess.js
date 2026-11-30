// Fermeture automatique la veille du stage à 23h59 (1 minute avant le jour de début).
// La date de début est prioritaire : manual_reopen ne peut pas contourner la fermeture.
export const STAGE_CLOSE_OFFSET_MS = 60 * 1000;

export function effectiveOpen(stage, now = new Date()) {
  if (stage?.deleted_at || !stage?.is_open) return false;
  if (!stage.start_date) return true;
  return now < new Date(new Date(stage.start_date).getTime() - STAGE_CLOSE_OFFSET_MS);
}

export function autoClosed(stage, now = new Date()) {
  if (stage?.deleted_at || !stage?.is_open || !stage.start_date) return false;
  return now >= new Date(new Date(stage.start_date).getTime() - STAGE_CLOSE_OFFSET_MS);
}