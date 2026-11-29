import { HttpError } from './authGuard.js';
import { sendGmail } from './gmailSend.js';
import { validDay, parisToday, hasApprovedMemberAccess } from './memberApplicationPolicy.js';

const fail=(s,m)=>{throw new HttpError(s,m);};
const list=r=>Array.isArray(r)?r:r?.items||[];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const email=v=>typeof v==='string'&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v.trim());
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(b=>b.toString(16).padStart(2,'0')).join('');
const now=()=>new Date().toISOString();
async function all(entity,q){const out=[];for(let skip=0;;skip+=200){const page=list(await entity.filter(q,'id',200,skip));out.push(...page);if(page.length<200)return out;}}
async function get(entity,id){try{return await entity.get(id);}catch(e){if(e.status===404)fail(404,'Enregistrement introuvable.');throw e;}}
const validExpense=p=>p.status==='valide'&&!!p.reviewed_at;
export const paidExpense=p=>p.reimbursement_status==='effectue'&&validDay(p.reimbursement_paid_on)&&p.reimbursement_paid_on<=parisToday()&&!!p.reimbursed_at&&!!p.reimbursement_confirmed_by&&!!p.reimbursement_version&&Number.isFinite(p.reimbursed_amount)&&p.reimbursed_amount>0;
async function locked(svc,id,work){
 const token=crypto.randomUUID(),at=now();
 const acquired=await svc.entities.StageFrais.updateMany({id,$or:[{reimbursement_lock:{$exists:false}},{reimbursement_lock:null},{reimbursement_lock:''},{reimbursement_lock_until:{$lt:at}}]},{$set:{reimbursement_lock:token,reimbursement_lock_until:new Date(Date.now()+600000).toISOString()}});
 if(acquired?.success!==true||acquired.updated!==1)fail(409,'Un traitement du remboursement est en cours. Réessayez après sa fin.');
 let dirty=false;
 const ctx={svc,write:async fn=>{dirty=true;const result=await fn();dirty=false;return result;},assert:async()=>{
  const p=await get(svc.entities.StageFrais,id);
  if(p.reimbursement_lock!==token||p.reimbursement_lock_until<=now())fail(409,'Le traitement a expiré.');
  return p;
 }};
 try{return await work(ctx,await ctx.assert());}
 finally{if(!dirty)await svc.entities.StageFrais.updateMany({id,reimbursement_lock:token},{$set:{reimbursement_lock:'',reimbursement_lock_until:null}});}
}
function message(p,stage,personal){
 const ref='FRAIS-'+p.id,subject='Remboursement effectué — '+(stage.code||'stage')+' — '+ref;
 const details=personal?'<p>Montant remboursé pour ce frais : <strong>'+Number(p.reimbursed_amount).toFixed(2).replace('.',',')+' €</strong>.</p>':'';
 const date=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'long'}).format(new Date(p.reimbursement_paid_on+'T12:00:00Z'));
 const html='<p>Bonjour,</p><p>Le remboursement de frais <strong>'+esc(ref)+'</strong>, concernant le stage <strong>'+esc(stage.code||stage.id)+'</strong>, est enregistré comme <strong>effectué</strong> au '+esc(date)+'.</p>'+details+(personal?'<p>Le délai d’apparition du virement dépend de votre banque.</p>':'<p>Pour toute question, contactez le bureau.</p>');
 return {subject,html};
}
async function specification(ctx,p,scope,operation){
 const {svc}=ctx,stage=await get(svc.entities.Stage,p.stage_id);
 if(stage.deleted_at)fail(409,'Ce stage a été supprimé.');
 const owner=await get(svc.entities.Profile,p.profile_id);
 const warnings=[],profiles=[];
 if(scope==='owner')profiles.push(owner);
 else{
  const team=await all(svc.entities.StageTeam,{stage_id:stage.id});
  for(const id of new Set(team.filter(t=>['formateur','directeur'].includes(t.role)).map(t=>t.profile_id))){
   const profile=await svc.entities.Profile.get(id).catch(e=>e.status===404?null:Promise.reject(e));
   if(profile&&hasApprovedMemberAccess(profile))profiles.push(profile);
  }
 }
 const unique=new Map();
 for(const profile of profiles){
  if(profile.deleted_at||!['formateur','directeur'].includes(profile.business_role))continue;
  if(!email(profile.email)){warnings.push({profile_id:profile.id,name:[profile.first_name,profile.last_name].filter(Boolean).join(' '),reason:'Adresse email absente ou invalide'});continue;}
  const recipient=profile.email.trim().toLowerCase();
  if(!unique.has(recipient)||profile.id===owner.id)unique.set(recipient,{profile_id:profile.id,name:[profile.first_name,profile.last_name].filter(Boolean).join(' '),recipient,personal:profile.id===owner.id});
 }
 const rows=await all(svc.entities.ReimbursementDispatch,{frais_id:p.id,version:p.reimbursement_version||''});
 for(const row of rows.filter(r=>r.status==='sending')){
  await ctx.write(()=>svc.entities.ReimbursementDispatch.update(row.id,{status:'uncertain',safe_retry:false,last_error:'Résultat incertain après interruption : vérifier Gmail avant tout nouvel envoi.'}));row.status='uncertain';row.safe_retry=false;
 }
 const recipients=[...unique.values()].sort((a,b)=>a.recipient.localeCompare(b.recipient)).map(r=>{
  const latest=rows.filter(x=>x.recipient===r.recipient).sort((a,b)=>(b.generation||0)-(a.generation||0))[0];
  return {...r,status:latest?.status||'pending',dispatch_id:latest?.id||null,attempts:latest?.attempts||0,safe_retry:!!latest?.safe_retry,latest};
 });
 const approval=await hash({frais_id:p.id,version:p.reimbursement_version,scope,operation,amount:p.reimbursed_amount,at:p.reimbursed_at,paid_on:p.reimbursement_paid_on,owner_id:p.profile_id,messages:recipients.map(r=>message(p,stage,r.personal)),recipients:recipients.map(({profile_id,recipient,status,dispatch_id,attempts})=>({profile_id,recipient,status,dispatch_id,attempts}))});
 return {stage,owner,warnings,recipients,rows,approval};
}
function selectable(r,operation){
 if(operation==='retry_failed')return r.status==='failed'&&r.safe_retry&&r.attempts<3;
 if(operation==='resend')return r.status==='sent'||r.status==='failed'&&r.attempts>=3;
 return r.status==='pending'||r.status==='prepared';
}
function summary(spec){
 return {sent:spec.recipients.filter(r=>r.status==='sent').length,failed:spec.recipients.filter(r=>r.status==='failed').length,uncertain:spec.recipients.filter(r=>r.status==='uncertain').length,pending:spec.recipients.filter(r=>['pending','prepared'].includes(r.status)).length};
}
export async function reimbursementAction(base44,user,body){
 const svc=base44.asServiceRole,id=typeof body.frais_id==='string'?body.frais_id.trim():'';
 if(!id||id.length>100)fail(400,'Frais requis.');
 const action=body.action||'preview',scope=body.scope||'owner',operation=body.operation||'send';
 if(!['owner','stage'].includes(scope)||!['send','retry_failed','resend'].includes(operation)||!['preview','mark_paid','send'].includes(action))fail(400,'Action ou destinataires invalides.');
 return locked(svc,id,async(ctx,p)=>{
  if(action==='mark_paid'){
   if(body.confirmed!==true)fail(400,'Confirmez que le remboursement a effectivement été réalisé.');
   if(paidExpense(p))return {ok:true,already_confirmed:true};
   if(!validExpense(p))fail(409,'Validez le frais avant de confirmer un remboursement effectué.');
   const amount=Number(body.amount),date=body.payment_date;
   if(!Number.isFinite(amount)||amount<=0||amount>1000000||Math.abs(Math.round(amount*100)-amount*100)>0.000001)fail(400,'Montant remboursé invalide.');
   if(!validDay(date)||date>parisToday())fail(400,'Date du remboursement invalide ou future (calendrier de Paris).');
   await ctx.write(()=>svc.entities.StageFrais.update(p.id,{reimbursement_status:'effectue',reimbursed_amount:amount,reimbursed_at:now(),reimbursement_paid_on:date,reimbursement_confirmed_by:user.id,reimbursement_version:crypto.randomUUID()}));
   return {ok:true};
  }
  if(!paidExpense(p)){
   if(action==='send')fail(409,'Le remboursement n’est pas confirmé comme effectué. La validation du frais ne prouve pas son paiement.');
   return {eligible:false,can_confirm:validExpense(p),reason:'Frais '+(validExpense(p)?'validé, mais remboursement non confirmé.':'non validé : aucun remboursement effectué ne peut être annoncé.'),recipients:[],history:[]};
  }
  const spec=await specification(ctx,p,scope,operation);
  if(action==='preview')return {eligible:true,version:p.reimbursement_version,approval_token:spec.approval,scope,operation,reimbursement:{reference:'FRAIS-'+p.id,amount:p.reimbursed_amount,at:p.reimbursed_at,paid_on:p.reimbursement_paid_on},warnings:spec.warnings,recipients:spec.recipients.map(({latest,...r})=>({...r,selected:selectable(r,operation),message:message(p,spec.stage,r.personal)})),history:spec.rows.map(({html,...r})=>r),summary:summary(spec)};
  if(body.confirmed!==true)fail(400,'Confirmation de l’envoi requise.');
  if(body.version!==p.reimbursement_version||body.approval_token!==spec.approval)fail(409,'Les destinataires, le remboursement ou les envois ont changé. Vérifiez à nouveau avant confirmation.');
  const reason=String(body.resend_reason||'').trim();
  if(operation==='resend'&&(body.confirm_resend!==true||reason.length<3||reason.length>1000))fail(400,'Un nouvel envoi exige une confirmation spécifique et un motif (3 à 1 000 caractères).');
  if(body.target_ids!==undefined&&(!Array.isArray(body.target_ids)||body.target_ids.some(x=>typeof x!=='string'||!spec.recipients.some(r=>r.profile_id===x))))fail(400,'Destinataires non autorisés.');
  const targets=spec.recipients.filter(r=>selectable(r,operation)&&(!body.target_ids||body.target_ids.includes(r.profile_id))).slice(0,8);
  const results=[];
  for(const target of targets){
   const fresh=await ctx.assert();if(!paidExpense(fresh)||fresh.reimbursement_version!==p.reimbursement_version||fresh.reimbursed_amount!==p.reimbursed_amount||fresh.reimbursement_paid_on!==p.reimbursement_paid_on)fail(409,'Le statut du remboursement a changé.');
   let row=target.latest;
   if(!row||operation==='resend'){
    const content=message(p,spec.stage,target.personal);
    row=await ctx.write(()=>svc.entities.ReimbursementDispatch.create({frais_id:p.id,stage_id:p.stage_id,version:p.reimbursement_version,profile_id:target.profile_id,recipient:target.recipient,...content,generation:(row?.generation||0)+1,attempts:0,status:'prepared',requested_by:user.id,requested_by_label:user.full_name||user.email||user.id,requested_at:now(),request_id:crypto.randomUUID(),resend_of:operation==='resend'?row?.id||null:null,resend_reason:operation==='resend'?reason:null,history:[]}));
   }
   const at=now(),attempt=(row.attempts||0)+1,messageId='<elan-refund-'+row.id+'-'+attempt+'@elan-ofac.org>';
   await ctx.write(()=>svc.entities.ReimbursementDispatch.update(row.id,{status:'sending',attempts:attempt,safe_retry:false,message_id:messageId,requested_by:user.id,requested_by_label:user.full_name||user.email||user.id,requested_at:at,history:[...(row.history||[]),{at,actor_id:user.id,actor_label:user.full_name||user.email||user.id,action:operation,attempt,status:'sending'}]}));
   let provider,error;
   try{provider=await sendGmail(base44,{to:target.recipient,subject:row.subject,html:row.html,messageId});if(!provider?.id)throw Object.assign(new Error('Le prestataire n’a pas confirmé l’envoi.'),{safeToRetry:false});}catch(e){error=e;}
   const status=error?(error.safeToRetry===true?'failed':'uncertain'):'sent';
   const event={at:now(),actor_id:user.id,actor_label:user.full_name||user.email||user.id,action:operation,attempt,status,provider_id:provider?.id||null,error:error?(error.safeToRetry===true?'Envoi refusé par le prestataire.':'Résultat incertain : vérifier Gmail.'):null};
   await ctx.write(()=>svc.entities.ReimbursementDispatch.update(row.id,{status,safe_retry:status==='failed',provider_id:provider?.id||null,sent_at:status==='sent'?now():null,last_error:event.error,history:[...(row.history||[]),{at,actor_id:user.id,actor_label:user.full_name||user.email||user.id,action:operation,attempt,status:'sending'},event]}));
   results.push({profile_id:target.profile_id,recipient:target.recipient,status,error:event.error});
  }
  return {ok:results.every(r=>r.status==='sent'),results,attempted_ids:results.map(r=>r.profile_id)};
 });
}
