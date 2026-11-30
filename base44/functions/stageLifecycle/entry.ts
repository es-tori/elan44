import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {requireAdmin,HttpError} from '../../shared/authGuard.js';
import {errorResponse} from '../../shared/publicError.js';
export default async function(req){
 if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405});
 try{
  const base44=createClientFromRequest(req),user=await requireAdmin(base44),body=await req.json().catch(()=>({}));
  if(!['delete','restore'].includes(body.action)||typeof body.stage_id!=='string'||!body.stage_id.trim()||body.stage_id.length>100)throw new HttpError(400,'Stage ou action invalide.');
  if(body.confirmed!==true)throw new HttpError(400,'Confirmation requise.');
  const svc=base44.asServiceRole,id=body.stage_id.trim(),stage=await svc.entities.Stage.get(id).catch(e=>e.status===404?null:Promise.reject(e));
  if(!stage)throw new HttpError(404,'Stage introuvable.');
  if(body.action==='delete'&&stage.deleted_at||body.action==='restore'&&!stage.deleted_at)return Response.json({ok:true,unchanged:true});
  const now=new Date().toISOString();
  const freeLock=field=>({$or:[{[field]:{$exists:false}},{[field]:null},{[field]:''}]});
  const state=stage.deleted_at?{deleted_at:stage.deleted_at}:{$or:[{deleted_at:{$exists:false}},{deleted_at:null},{deleted_at:''}]};
  const query={id,$and:[state,freeLock('registration_lock'),{$or:[...freeLock('convocation_lock').$or,{convocation_lock_until:{$lt:now}}]}]};
  const result=await svc.entities.Stage.updateMany(query,{$set:{deleted_at:body.action==='delete'?now:null,is_open:false,manual_reopen:false}});
  if(result?.success!==true||result.updated!==1)throw new HttpError(409,'Une inscription, un envoi ou une modification du stage est en cours. Rechargez la page puis réessayez.');
  try{await svc.entities.AuditLog.create({actor_id:user.id,actor_email:user.email,action:body.action==='delete'?'stage_trashed':'stage_restored',resource:'Stage:'+id,result:'ok',context:stage.code||''});}catch{console.error('[stageLifecycle] Audit unavailable');}
  return Response.json({ok:true,stage_id:id,deleted:body.action==='delete'});
 }catch(e){return errorResponse(e,'stageLifecycle');}
}
