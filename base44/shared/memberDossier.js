import { HttpError, requireApplicant, requireAdmin } from './authGuard.js';
import { isAdministrator } from './accessRoles.js';
import { allowedValidation, profileAccount } from './accountPermissions.js';
import { hasApprovedMemberAccess, requiredDiplomas, currentDiplomas, parisToday, validDay, cleanJourney, elanJourney } from './memberApplicationPolicy.js';
import { checkDeclared, sniffKind, normalizeExt, MAX_SIZE } from './fraisProof.js';

const list=r=>Array.isArray(r)?r:r?.items||[];
async function rows(entity,query){const out=[];for(let skip=0;;skip+=200){const page=list(await entity.filter(query,'id',200,skip));out.push(...page);if(page.length<200)return out;}}
const fail=(message,status=400)=>{throw new HttpError(status,message);};
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
export async function withApplicationLock(svc,id,work){
 const now=new Date(),token=crypto.randomUUID();
 const result=await svc.entities.Profile.updateMany({id,$or:[{application_lock:{$exists:false}},{application_lock:null},{application_lock:''},{application_lock_until:{$lt:now.toISOString()}}]},{$set:{application_lock:token,application_lock_until:new Date(+now+600000).toISOString()}});
 if(result?.success!==true||result.updated!==1)fail('Une modification du dossier est en cours. Réessayez.',409);
 try{return await work(await svc.entities.Profile.get(id),token);}finally{await svc.entities.Profile.updateMany({id,application_lock:token},{$set:{application_lock:'',application_lock_until:null}});}
}
async function append(svc,p,token,event,fields={}){
 const result=await svc.entities.Profile.updateMany({id:p.id,application_lock:token,application_lock_until:{$gt:new Date().toISOString()}},{$set:{...fields,application_schema_version:1},$push:{application_history:event}});
 if(result?.success!==true||result.updated!==1)fail('Dossier modifié simultanément. Rechargez-le.',409);
 return svc.entities.Profile.get(p.id);
}
async function document(svc,id,p,verify=false){
 const doc=id?await svc.entities.DiplomaDocument.get(id).catch(e=>e.status===404?null:Promise.reject(e)):null;
 if(!doc||doc.profile_id!==p.id||!doc.file_uri||/^https?:/i.test(doc.file_uri))fail('Justificatif privé vérifié obligatoire.');
 if(verify){
  const {signed_url}=await svc.integrations.Core.CreateFileSignedUrl({file_uri:doc.file_uri,expires_in:120});
  const response=await fetch(signed_url,{signal:AbortSignal.timeout(15000)});
  if(!response.ok)fail('Justificatif illisible.');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength!==doc.size||bytes.byteLength>MAX_SIZE||sniffKind(bytes)!==(normalizeExt(doc.name)==='jpeg'?'jpg':normalizeExt(doc.name))||await hash(bytes)!==doc.sha256)fail('Le contenu du justificatif ne correspond plus au document déposé.');
 }
 return doc;
}
export async function checkDiplomas(svc,p,verify=true){
 const diplomas=currentDiplomas(await rows(svc.entities.ProfileDiplome,{profile_id:p.id}));
 const categories=await rows(svc.entities.DiplomeCategory,{});
 const required=[];
 for(const name of requiredDiplomas(p)){
  const candidates=diplomas.filter(d=>categories.some(c=>c.id===d.category_id&&String(c.name).trim().toUpperCase()===name));
  const d=candidates.find(d=>d.document_id);
  if(!d)fail(name+' : diplôme et justificatif obligatoires.');
  await document(svc,d.document_id,p,verify);
  if(name==='BAFD'&&(!validDay(d.rae_date)||d.rae_date<parisToday()))fail('BAFD : RAE valide obligatoire.');
  required.push(d);
 }
 return {diplomas,required};
}
export async function editApplicationProfile(svc,profile,user,fields){
 return withApplicationLock(svc,profile.id,async(p,token)=>{
  if(p.deleted_at)fail('Dossier supprimé.',403);
  const approved=hasApprovedMemberAccess(p);
  if(fields.business_role&&fields.business_role!==p.business_role){
   if(approved||!['formateur','directeur'].includes(fields.business_role))fail('Le changement de profil approuvé nécessite une décision du bureau.');
  }
  const changed=Object.keys(fields).some(k=>fields[k]!==p[k]);
  const data={...fields};
  if(changed&&p.application_state==='submitted'){
   data.application_state='draft';data.validation_status='pending';data.application_revision=(p.application_revision||0)+1;
  }
  if(p.owner_user_id&&data.status&&data.status!=='active')await svc.entities.User.update(p.owner_user_id,{member_access_approved:false});
  const updated=await append(svc,p,token,{id:crypto.randomUUID(),action:'profile_edit',at:new Date().toISOString(),actor_id:user.id,actor_email:user.email,revision:p.application_revision||0,previous:Object.fromEntries(Object.keys(fields).map(k=>[k,p[k]??null]))},data);
  if(p.owner_user_id&&hasApprovedMemberAccess(updated))await svc.entities.User.update(p.owner_user_id,{member_access_approved:true});
  return updated;
 });
}
export async function memberDossier(base44,body){
 const {user,profile:own}=await requireApplicant(base44),svc=base44.asServiceRole;
 if(body.action==='category_usage'){await requireAdmin(base44);if(typeof body.category_id!=='string')fail('Catégorie requise.');return {used:(await rows(svc.entities.ProfileDiplome,{category_id:body.category_id})).length>0};}
 let p=own;
 if(body.profile_id&&body.profile_id!==own?.id){
  await requireAdmin(base44);
  p=await svc.entities.Profile.get(body.profile_id);
  if(!allowedValidation(user,await profileAccount(svc,p),p))fail('Accès au dossier non autorisé.',403);
 }
 if(!p||p.deleted_at||p.status==='suspended')fail('Dossier indisponible.',403);
 const action=body.action||'get';
 const reviewer=isAdministrator(user)&&allowedValidation(user,await profileAccount(svc,p),p);
 const owner=p.owner_user_id===user.id;
 if(!owner&&!reviewer)fail('Accès au dossier non autorisé.',403);
 if(['approve','refuse'].includes(action)&&!reviewer)fail('Décision réservée au bureau.',403);
 if(action==='get'){
  const diplomas=await rows(svc.entities.ProfileDiplome,{profile_id:p.id});
  const manual=await rows(svc.entities.MemberJourneyEntry,{profile_id:p.id});
  const team=await rows(svc.entities.StageTeam,{profile_id:p.id});
  const stages=[];for(const id of new Set(team.map(t=>t.stage_id))){const s=await svc.entities.Stage.get(id).catch(e=>e.status===404?null:Promise.reject(e));if(s)stages.push(s);}
  return {profile:{id:p.id,business_role:p.business_role,status:p.status,validation_status:p.validation_status,application_state:p.application_state,application_revision:p.application_revision||0,parcours:p.parcours||'',application_history:p.application_history||[]},requirements:requiredDiplomas(p),diplomas:diplomas.map(({justificatif_url,...d})=>({...d,legacy_proof:!!justificatif_url&&!d.document_id})),journeys:[...manual,...elanJourney(team,stages)],can_review:reviewer};
 }
 if(action==='download'){
  const d=await svc.entities.ProfileDiplome.get(body.id).catch(e=>e.status===404?null:Promise.reject(e));
  if(!d)fail('Diplôme introuvable.',404);
  if(d.profile_id!==p.id)fail('Document non autorisé.',403);
  if(!d.document_id&&typeof d.justificatif_url==='string'&&/^https:\/\//i.test(d.justificatif_url))return {legacy_url:d.justificatif_url,unverified:true};
  const doc=await document(svc,d.document_id,p);
  return svc.integrations.Core.CreateFileSignedUrl({file_uri:doc.file_uri,expires_in:120});
 }
 if(action==='upload'){
  const f=body.file||{},declared=checkDeclared(f.name,f.mime,f.size);if(declared)fail(declared);
  if(typeof f.base64!=='string'||f.base64.length>Math.ceil(MAX_SIZE/3)*4+4||!/^[A-Za-z0-9+/]*={0,2}$/.test(f.base64))fail('Fichier invalide.');
  const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)),kind=sniffKind(bytes);
  if(bytes.length!==f.size||!kind||kind!==(normalizeExt(f.name)==='jpeg'?'jpg':normalizeExt(f.name)))fail('Le contenu du fichier ne correspond pas au type annoncé.');
  const {file_uri}=await svc.integrations.Core.UploadPrivateFile({file:new File([bytes],f.name,{type:f.mime})});
  if(!file_uri||/^https?:/i.test(file_uri))fail('Le stockage privé du document a échoué.',502);
  const doc=await svc.entities.DiplomaDocument.create({profile_id:p.id,owner_user_id:p.owner_user_id,file_uri,name:f.name.slice(0,180),mime:f.mime,size:bytes.length,sha256:await hash(bytes),uploaded_at:new Date().toISOString()});
  return {document_id:doc.id};
 }
 if(!['submit','approve','refuse','diplome_save','diplome_archive','journey_save','journey_archive'].includes(action))fail('Action inconnue.');
 return withApplicationLock(svc,p.id,async(current,token)=>{
  p=current;
  if(p.deleted_at||p.status==='suspended')fail('Compte indisponible.',403);
  if(reviewer&&!allowedValidation(user,await profileAccount(svc,p),p))fail('Décision non autorisée.',403);
  const at=new Date().toISOString(),event={id:crypto.randomUUID(),action,at,actor_id:user.id,actor_email:user.email,revision:p.application_revision||0};
  if(['approve','refuse'].includes(action)&&body.expected_revision!==(p.application_revision||0))fail('La demande a changé. Rechargez le dossier.',409);
  if(action==='refuse'){
   const comment=String(body.comment||'').trim();if(!comment||comment.length>5000)fail('Le commentaire du bureau est obligatoire (5 000 caractères maximum).');
   if(p.owner_user_id)await svc.entities.User.update(p.owner_user_id,{member_access_approved:false});
   event.comment=comment;event.diploma_ids=(await rows(svc.entities.ProfileDiplome,{profile_id:p.id})).map(d=>d.id);
   await append(svc,p,token,event,{validation_status:'invalidated',application_state:'refused'});
  }else if(action==='approve'||action==='submit'){
   if(action==='submit'&&!owner)fail('Seul le demandeur peut soumettre sa demande.',403);
   if(action==='submit'&&p.application_state==='submitted')return {ok:true};
   if(action==='submit'&&p.validation_status==='validated'&&p.application_state!=='refused')fail('Ce compte est déjà approuvé.');
   if(action==='approve'&&hasApprovedMemberAccess(p)){if(p.owner_user_id)await svc.entities.User.update(p.owner_user_id,{member_access_approved:true});return {ok:true};}
   if(action==='approve'&&p.application_state!=='submitted')fail('Le demandeur doit soumettre sa demande avant la décision.');
   const {diplomas,required}=await checkDiplomas(svc,p,true);
   if(action==='approve'&&required.some(d=>!Array.isArray(body.reviewed_diploma_ids)||!body.reviewed_diploma_ids.includes(d.id)))fail('Consultez et confirmez chaque diplôme requis avant la validation.');
   event.diploma_ids=diplomas.map(d=>d.id);event.required_diplomas=requiredDiplomas(p);event.parcours=p.parcours||'';
   event.journeys=await rows(svc.entities.MemberJourneyEntry,{profile_id:p.id});
   if(action==='submit'){event.revision++;await append(svc,p,token,event,{application_state:'submitted',validation_status:'pending',application_revision:event.revision});}
   else {await append(svc,p,token,event,{application_state:'approved',validation_status:'validated',status:'active'});if(p.owner_user_id)await svc.entities.User.update(p.owner_user_id,{member_access_approved:true});}
  }else if(action.startsWith('diplome_')){
   const old=body.id?await svc.entities.ProfileDiplome.get(body.id):null;
   if(old&&old.profile_id!==p.id)fail('Diplôme non autorisé.',403);
   if(action==='diplome_archive'){
    if(!old)fail('Diplôme introuvable.');
    await svc.entities.ProfileDiplome.update(old.id,{archived_at:at});event.diploma_id=old.id;
   }else{
    const data=body.data||{},categoryId=data.category_id||null;
    const categories=await rows(svc.entities.DiplomeCategory,{});
    if(categoryId&&!categories.some(c=>c.id===categoryId))fail('Catégorie de diplôme inconnue.');
    if(!categoryId&&!String(data.other_name||'').trim())fail('Nom du diplôme obligatoire.');
    const doc=await document(svc,data.document_id||old?.document_id,p,true);
    if(data.rae_date&&!validDay(data.rae_date))fail('Date RAE invalide.');
    const all=currentDiplomas(await rows(svc.entities.ProfileDiplome,{profile_id:p.id}));
    if(old&&!all.some(d=>d.id===old.id))fail('Cette version a déjà été remplacée. Rechargez le dossier.',409);
    if(old&&all.some(d=>d.id!==old.id&&(categoryId?d.category_id===categoryId:!d.category_id&&d.other_name===data.other_name)))fail('Cette catégorie possède déjà un diplôme. Modifiez sa version actuelle.',409);
    const previous=old||all.find(d=>categoryId?d.category_id===categoryId:!d.category_id&&d.other_name===data.other_name);
    const saved=await svc.entities.ProfileDiplome.create({profile_id:p.id,owner_user_id:p.owner_user_id,category_id:categoryId,other_name:categoryId?null:String(data.other_name).trim().slice(0,120),rae_date:data.rae_date||null,document_id:doc.id,supersedes_id:previous?.id||null,recorded_at:at,recorded_by:user.id});
    event.diploma_id=saved.id;
   }
   // Editing a submitted request requires a fresh submission. Existing approved
   // accounts keep their current approval; new/reviewed requests retain snapshots.
   const fields=p.application_state==='submitted'?{application_state:'draft',validation_status:'pending',application_revision:(p.application_revision||0)+1}:{};
   if(fields.validation_status==='pending'&&p.owner_user_id)await svc.entities.User.update(p.owner_user_id,{member_access_approved:false});
   await append(svc,p,token,event,fields);
  }else{
   const old=body.id?await svc.entities.MemberJourneyEntry.get(body.id):null;
   if(old&&(old.profile_id!==p.id||old.source!=='manual'))fail('Parcours non modifiable.',403);
   if(action==='journey_archive'){
    if(!old)fail('Entrée introuvable.');
    await svc.entities.MemberJourneyEntry.update(old.id,{archived_at:at,history:[...(old.history||[]),{at,actor_id:user.id,previous:{...old,history:undefined}}]});event.journey_id=old.id;
   }else{
    let data;try{data=cleanJourney(body.data||{});}catch(e){fail(e.message);}
    const fields={...data,profile_id:p.id,owner_user_id:p.owner_user_id,source:'manual',revision:(old?.revision||0)+1,history:[...(old?.history||[]),{at,actor_id:user.id,previous:old?{...old,history:undefined}:null}]};
    const saved=old?await svc.entities.MemberJourneyEntry.update(old.id,fields):await svc.entities.MemberJourneyEntry.create(fields);event.journey_id=saved.id;
   }
   await append(svc,p,token,event);
  }
  return {ok:true};
 });
}
