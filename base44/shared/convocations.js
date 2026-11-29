import { HttpError } from './authGuard.js';
import { isAdministrator } from './accessRoles.js';
import { sendGmail } from './gmailSend.js';
import { templateAttachments } from './emailAttachments.js';
import { loadTemplate, renderTemplate, buildVars, DEFAULT_TEMPLATES } from './inscriptionEmails.js';
import { convocationVersion, daysUntilStage, eligibleInscription, stageCancelled, validRecipient, SEND_LIMIT, MAX_ATTEMPTS } from './convocationPolicy.js';

const list = r => Array.isArray(r) ? r : r?.items || [];
export async function allRows(entity, query = {}, sort = 'id') {
  const rows=[];
  for(let skip=0;;skip+=200){const page=list(await entity.filter(query,sort,200,skip));rows.push(...page);if(page.length<200)return rows;}
}
const errorText = e => String(e?.message || 'Erreur d’envoi').slice(0,400);
async function withStage(svc, id, work, clock = () => new Date()) {
  const now=clock(), token=crypto.randomUUID(), until=new Date(now.getTime()+10*60000).toISOString();
  const acquired=await svc.entities.Stage.updateMany({id,$or:[
    {convocation_lock:{$exists:false}},{convocation_lock:null},{convocation_lock:''},
    {convocation_lock_until:{$lt:now.toISOString()}},
  ]},{$set:{convocation_lock:token,convocation_lock_until:until}});
  if(acquired?.success!==true||acquired.updated!==1)throw new HttpError(409,'Un traitement de convocations est en cours. Réessayez après sa fin.');
  let dirty=false;
  const ctx={svc,token,clock,get dirty(){return dirty;},stage:await svc.entities.Stage.get(id),
    write:async op=>{dirty=true;const result=await op();dirty=false;return result;},
    assert:async()=>{
      const current=await svc.entities.Stage.get(id);
      if(current.convocation_lock!==token||new Date(current.convocation_lock_until)<=clock())throw new HttpError(409,'Le traitement a expiré.');
      if(stageCancelled(current))throw new HttpError(409,'Stage annulé ou supprimé.');
      return current;
    },
  };
  try{return await work(ctx);}
  finally {
    // A database write with an unknown result keeps the lease. The worker has
    // a 5-minute lifetime; the 10-minute lease prevents an in-flight late write
    // from racing a recovery. Sending/uncertain rows are never blindly retried.
    if(!dirty)await svc.entities.Stage.updateMany({id,convocation_lock:token},{$set:{convocation_lock:'',convocation_lock_until:null}});
  }
}
async function specification(svc,stage) {
  const template=await loadTemplate(svc,'convocation',stage.subtype)||DEFAULT_TEMPLATES.convocation;
  if(!template?.subject?.trim()||!template?.html?.trim())throw new HttpError(400,'Le modèle de convocation est incomplet.');
  return {template,version:await convocationVersion(stage,template)};
}
async function view(ctx) {
  const {svc,stage}=ctx, spec=await specification(svc,stage);
  if(!stage.convocation_baseline_version){
    await ctx.write(()=>svc.entities.Stage.update(stage.id,{convocation_baseline_version:spec.version}));
    stage.convocation_baseline_version=spec.version;
  }
  const inscriptions=await allRows(svc.entities.Inscription,{stage_id:stage.id});
  const historical=await allRows(svc.entities.ConvocationDispatch,{stage_id:stage.id});
  const dispatches=historical.filter(row=>row.version===spec.version);
  const legacy=new Map();
  if(stage.convocation_baseline_version===spec.version){
    for(let n=0;n<inscriptions.length;n+=100){
      const logs=await allRows(svc.entities.Relance,{kind:'convocation',inscription_id:{$in:inscriptions.slice(n,n+100).map(i=>i.id)}});
      for(const log of logs)if(['sent','failed'].includes(log.status))legacy.set(log.inscription_id,log);
    }
  }
  const byId=new Map();
  for(const row of dispatches){
    if(row.status==='sending'){
      await ctx.write(()=>svc.entities.ConvocationDispatch.update(row.id,{status:'uncertain',safe_retry:false,last_error:'Traitement interrompu : vérifier dans Gmail avant toute reprise.'}));
      row.status='uncertain';row.safe_retry=false;
    }
    const prior=byId.get(row.inscription_id);
    if(prior){
      if(row.status==='sent')byId.set(row.inscription_id,row);
      else if(prior.status!=='sent')byId.set(row.inscription_id,{...prior,status:'uncertain',safe_retry:false,last_error:'Historique multiple : vérification requise.'});
    }else byId.set(row.inscription_id,row);
  }
  const items=inscriptions.filter(i=>!i.deleted_at).map(ins=>{
    const row=byId.get(ins.id), old=legacy.get(ins.id);
    const status=row?.status||(old?'legacy':'pending');
    return {ins,row,inscription_id:ins.id,first_name:ins.first_name,last_name:ins.last_name,
      recipient:row?.recipient||ins.email,eligible:eligibleInscription(stage,ins),status,
      attempts:Number(row?.attempts||0),sent_at:row?.sent_at||null,provider_id:row?.provider_id||null,
      error:row?.last_error||(old?'Ancien envoi sans preuve Gmail ni version : vérifier l’historique.':''),
      retryable:status==='failed'&&row?.safe_retry===true&&Number(row.attempts||0)<MAX_ATTEMPTS};
  });
  const eligible=items.filter(i=>i.eligible);
  const counts={eligible:eligible.length,sent:0,pending:0,failed:0,uncertain:0,legacy:0,retryable:0};
  for(const item of eligible){
    const key=item.status==='prepared'?'pending':item.status;
    if(key in counts)counts[key]++;
    if(item.retryable)counts.retryable++;
  }
  const history=historical.map(row=>{
    const ins=inscriptions.find(i=>i.id===row.inscription_id);
    return {id:row.id,inscription_id:row.inscription_id,version:row.version,first_name:ins?.first_name||'Dossier',last_name:ins?.last_name||'',recipient:row.recipient,status:row.status==='sending'?'uncertain':row.status,attempts:row.attempts,sent_at:row.sent_at,provider_id:row.provider_id,error:row.last_error,eligible:eligibleInscription(stage,ins)};
  });
  return {...spec,items,history,counts,cancelled:stageCancelled(stage),stage_id:stage.id};
}
const publicView=(v,individual)=>({...v,template:undefined,items:v.items.map(({ins,row,recipient,...item})=>({...item,...(individual?{recipient}:{})})),history:v.history.map(({recipient,...row})=>({...row,...(individual?{recipient}:{})}))});
export async function previewConvocations(base44,stageId,inscriptionId) {
  return withStage(base44.asServiceRole,stageId,async ctx=>{
    const v=await view(ctx);
    if(inscriptionId){v.items=v.items.filter(i=>i.inscription_id===inscriptionId);v.history=v.history.filter(i=>i.inscription_id===inscriptionId);}
    return publicView(v,Boolean(inscriptionId));
  });
}
async function preparedAttachments(ctx,spec){
  if(ctx.attachments)return ctx.attachments;
  const attachments=await templateAttachments(ctx.svc,spec.template);
  const expected=(spec.template.attachments||[]).filter(a=>a?.file_uri).slice(0,5).length;
  if(attachments.length!==expected)throw new Error('Une pièce jointe de convocation est indisponible. Aucun email envoyé.');
  ctx.attachments=attachments;
  return attachments;
}
export async function sendConvocations(base44,{stageId,inscriptionIds,version,retryFailed=false},origin) {
  if(!Array.isArray(inscriptionIds)||!inscriptionIds.length||inscriptionIds.length>SEND_LIMIT)throw new HttpError(400,'Sélectionnez de 1 à '+SEND_LIMIT+' destinataires.');
  if(!inscriptionIds.every(id=>typeof id==='string'&&id.length<=100)||typeof version!=='string')throw new HttpError(400,'Sélection invalide.');
  return withStage(base44.asServiceRole,stageId,async ctx=>{
    await ctx.assert();
    const initial=await view(ctx);
    if(initial.version!==version)throw new HttpError(409,'La convocation a changé. Vérifiez la nouvelle version avant l’envoi.');
    const results=[];
    for(const id of [...new Set(inscriptionIds)]){
      let currentStage, spec;
      try {
        currentStage=await ctx.assert();
        spec=await specification(ctx.svc,currentStage);
        if(spec.version!==version)throw new HttpError(409,'La convocation a changé pendant le traitement. Les envois confirmés sont conservés.');
      } catch(e) {
        if(results.length)return {ok:false,version,results,halted:errorText(e)};
        throw e;
      }
      const item=initial.items.find(i=>i.inscription_id===id);
      const ins=await ctx.svc.entities.Inscription.get(id).catch(e=>e.status===404?null:Promise.reject(e));
      if(!item||!eligibleInscription(currentStage,ins)){results.push({inscription_id:id,status:'skipped',reason:'non éligible'});continue;}
      const allowed=Number(item.attempts||0)<MAX_ATTEMPTS && (retryFailed?item.retryable:['pending','prepared'].includes(item.status));
      if(!allowed){results.push({inscription_id:id,status:'skipped',reason:item.status});continue;}
      let row=item.row;
      if(!row){
        row=await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.create({
          stage_id:stageId,inscription_id:id,version,recipient:ins.email,status:'prepared',
          requested_at:ctx.clock().toISOString(),attempts:0,safe_retry:false,
          message_id:'<elan-conv-'+crypto.randomUUID()+'@elan-ofac.org>',claim_token:ctx.token,
        }));
      }
      const attempts=Number(row.attempts||0)+1;
      let attachments,rendered;
      try{
        if(!validRecipient(ins.email))throw new Error('Adresse du destinataire invalide.');
        attachments=await preparedAttachments(ctx,spec);
        rendered=renderTemplate(spec.template,buildVars(ins,origin,currentStage));
      }catch(e){
        await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{status:'failed',safe_retry:true,attempts,last_error:errorText(e)}));
        results.push({inscription_id:id,status:'failed',error:errorText(e)});continue;
      }
      await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{
        status:'sending',recipient:ins.email,attempts,safe_retry:false,claim_token:ctx.token,last_error:'',
      }));
      let ack;
      try{
        ack=await sendGmail(base44,{to:ins.email,...rendered,attachments,messageId:row.message_id});
        if(!ack?.id||typeof ack.id!=='string'){const e=new Error('Identifiant Gmail non confirmé.');e.safeToRetry=false;throw e;}
      }catch(e){
        const status=e.safeToRetry===true?'failed':'uncertain';
        await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{status,safe_retry:e.safeToRetry===true,last_error:errorText(e)}));
        results.push({inscription_id:id,status,error:errorText(e)});continue;
      }
      const sentAt=ctx.clock().toISOString();
      await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{status:'sent',sent_at:sentAt,provider_id:ack.id,last_error:'',safe_retry:false}));
      await ctx.svc.entities.Relance.create({inscription_id:id,sent_date:sentAt,method:'email',status:'sent',kind:'convocation',trigger:'manual'}).catch(()=>null);
      results.push({inscription_id:id,status:'sent',provider_id:ack.id});
    }
    return {ok:true,version,results};
  });
}
export async function reconcileConvocations(base44,stageId,ids) {
  if(!Array.isArray(ids)||ids.length>SEND_LIMIT)throw new HttpError(400,'Sélection invalide.');
  return withStage(base44.asServiceRole,stageId,async ctx=>{
    const v=await view(ctx), results=[];
    for(const id of ids){
      const item=v.items.find(i=>i.inscription_id===id),row=item?.row;
      if(!row||row.status!=='uncertain'||!row.message_id){results.push({inscription_id:id,status:'skipped'});continue;}
      try{
        const {accessToken}=await ctx.svc.connectors.getConnection('gmail');
        const q=new URLSearchParams({q:'in:sent rfc822msgid:'+row.message_id,maxResults:'2'});
        const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?'+q,{headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw new Error('La connexion Gmail ne permet pas de vérifier les messages envoyés. Vérification manuelle nécessaire.');
        const data=await response.json();
        const found=data.messages?.[0];
        if(found?.id){
          const detailResponse=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+encodeURIComponent(found.id)+'?format=metadata&fields=id,internalDate,labelIds',{headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(15000)});
          const detail=detailResponse.ok?await detailResponse.json():null;
          if(!detail?.labelIds?.includes('SENT')||!Number.isFinite(Number(detail.internalDate))||Number(detail.internalDate)<=0)throw new Error('Preuve d’envoi Gmail incomplète : aucun renvoi automatique.');
          await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{status:'sent',provider_id:found.id,sent_at:row.sent_at||new Date(Number(detail.internalDate)).toISOString(),safe_retry:false,last_error:''}));
          results.push({inscription_id:id,status:'sent'});
        }else results.push({inscription_id:id,status:'uncertain',reason:'Aucune preuve trouvée ; aucun renvoi automatique.'});
      }catch(e){if(ctx.dirty)throw e;await ctx.write(()=>ctx.svc.entities.ConvocationDispatch.update(row.id,{last_error:errorText(e)}));results.push({inscription_id:id,status:'uncertain',error:errorText(e)});}
    }
    return {results};
  });
}
export async function newConvocationVersion(base44,stageId) {
  return withStage(base44.asServiceRole,stageId,async ctx=>{
    await ctx.assert();
    await ctx.write(()=>ctx.svc.entities.Stage.update(stageId,{convocation_revision:Number(ctx.stage.convocation_revision||1)+1}));
    return {ok:true};
  });
}
async function reminderRecipients(svc) {
  const users=await allRows(svc.entities.User), profiles=await allRows(svc.entities.Profile);
  const blocked=new Set(profiles.filter(p=>p.status==='suspended'||p.deleted_at).map(p=>p.owner_user_id));
  return [...new Set(users.filter(u=>isAdministrator(u)&&!blocked.has(u.id)).map(u=>u.id))].sort();
}
export async function runConvocationReminders(base44,now=new Date()) {
  const svc=base44.asServiceRole, stages=await allRows(svc.entities.Stage), recipients=await reminderRecipients(svc),results=[];
  if(!recipients.length)return {results};
  for(const stage of stages){
    const days=daysUntilStage(stage.start_date,now);
    if(stageCancelled(stage)||![10,7].includes(days))continue;
    try{
      const result=await withStage(svc,stage.id,async ctx=>{
        if(stageCancelled(ctx.stage)||daysUntilStage(ctx.stage.start_date,now)!==days)return {status:'skipped'};
        const v=await view(ctx), remaining=v.counts.eligible-v.counts.sent;
        if(!remaining)return {stage_id:stage.id,status:'complete'};
        const key=stage.id+':'+ctx.stage.start_date+':J'+days;
        const existing=list(await svc.entities.Notification.filter({reminder_key:key},'id',2))[0];
        const uncertain=v.counts.uncertain+v.counts.legacy;
        const body=remaining+' stagiaire(s) restent à convoquer pour '+ctx.stage.code+' ('+ctx.stage.start_date+').'+(uncertain?' '+uncertain+' envoi(s) ou historique(s) sont à vérifier.':'');
        const payload={recipient_id:recipients[0],recipient_ids:recipients,type:'stage_convocation_reminder',
          title:'Convocations à envoyer — J-'+days+' — '+ctx.stage.code,body,context:'/stages/'+stage.id,
          reminder_key:key,stage_id:stage.id,due_days:days};
        if(existing)await ctx.write(()=>svc.entities.Notification.update(existing.id,payload));
        else await ctx.write(()=>svc.entities.Notification.create({...payload,read_by:[],is_read:false,sender_id:'system'}));
        return {stage_id:stage.id,status:existing?'already_notified':'notified',remaining};
      });
      results.push(result);
    }catch(e){results.push({stage_id:stage.id,status:'error',error:errorText(e)});}
  }
  return {results};
}
export async function markConvocationRemindersRead(svc,user,id) {
  const query={type:'stage_convocation_reminder',recipient_ids:user.id};
  if(id){if(typeof id!=='string'||id.length>100)throw new HttpError(400,'Notification invalide.');query.id=id;}
  await svc.entities.Notification.updateMany(query,{$addToSet:{read_by:user.id}});
  return {ok:true};
}
