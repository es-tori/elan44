export const DEFAULT_DIPLOMAS = { formateur:['BAFA'], directeur:['BAFA','BAFD'] };
export const requiredDiplomas = profile => [...(DEFAULT_DIPLOMAS[profile?.business_role] || [])];
export function hasApprovedMemberAccess(profile) {
  return !!profile && !profile.deleted_at && profile.status==='active' &&
    (profile.validation_status==='validated'||profile.validation_status==null);
}
export function parisToday(now = new Date()) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
}
export function validDay(value) {
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
}
export function currentDiplomas(rows) {
  const superseded=new Set(rows.map(r=>r.supersedes_id).filter(Boolean));
  return rows.filter(r=>!r.archived_at&&!superseded.has(r.id));
}
export function cleanJourney(data) {
  if(!['stage','animation','direction'].includes(data.kind))throw new Error('Type de parcours invalide.');
  if(!validDay(data.start_date)||!validDay(data.end_date)||data.end_date<data.start_date)throw new Error('Dates du séjour ou du stage invalides.');
  const result={kind:data.kind,start_date:data.start_date,end_date:data.end_date,organisation:String(data.organisation||'').trim().slice(0,200),notes:String(data.notes||'').slice(0,3000)};
  if(!result.organisation)throw new Error('Organisme obligatoire.');
  if(data.kind==='stage'){
    if(!['BAFA','BAFD'].includes(data.stage_type))throw new Error('Type de stage BAFA ou BAFD obligatoire.');
    result.stage_type=data.stage_type;
  }else{
    const n=data.children_count==null||data.children_count===''?null:Number(data.children_count);
    if(n!==null&&(!Number.isInteger(n)||n<0||n>100000))throw new Error('Nombre approximatif d’enfants invalide.');
    result.children_count=n;result.acm_type=String(data.acm_type||'').trim().slice(0,150);
    if(!result.acm_type)throw new Error('Type d’ACM obligatoire.');
  }
  return result;
}
export function elanJourney(team,stages,today=parisToday()) {
  const byStage=new Map();
  for(const assignment of team){const stage=stages.find(s=>s.id===assignment.stage_id);if(!stage||stage.deleted_at||stage.is_cancelled||byStage.has(stage.id))continue;
    byStage.set(stage.id,{id:'elan:'+stage.id,source:'elan',source_stage_id:stage.id,kind:'stage',stage_type:stage.type,stage_subtype:stage.subtype,start_date:stage.start_date,end_date:stage.end_date,organisation:'Élan / OFAC',stage_code:stage.code,assignment_role:assignment.role,period:stage.end_date<today?'past':'upcoming'});
  }return [...byStage.values()];
}
