import { isFullyPaid, REGISTRATION_TIME_ZONE } from './inscriptionDates.js';
export const CONVOCATION_TIME_ZONE = REGISTRATION_TIME_ZONE;
export const SEND_LIMIT = 8;
export const MAX_ATTEMPTS = 3;
export const stageCancelled = s => !s || !!s.deleted_at || s.is_cancelled === true || s.status === 'cancelled';
export const eligibleInscription = (s, i) => !stageCancelled(s) && i?.stage_id === s.id && isFullyPaid(i);
export const validRecipient = email => typeof email === 'string' && /^[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+$/.test(email);
export function daysUntilStage(start, now = new Date()) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(start || ''))) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:CONVOCATION_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
  const target = Date.parse(start + 'T00:00:00Z');
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0,10) !== start) return null;
  return Math.round((target - Date.parse(p.year+'-'+p.month+'-'+p.day+'T00:00:00Z')) / 86400000);
}
export async function convocationVersion(stage, template) {
  const content = JSON.stringify({
    revision: Number(stage.convocation_revision || 1),
    stage: [stage.id,stage.code,stage.subtype,stage.start_date,stage.end_date,stage.lieu_id,stage.housing,stage.public_label],
    template: [template.subject,template.html,(template.attachments || []).map(a=>[a.file_uri,a.name,a.mime])],
  });
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
