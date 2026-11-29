import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireAdmin, HttpError } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';
import { resolveAppOrigin } from '../../shared/appOrigin.js';
import { previewConvocations, sendConvocations, reconcileConvocations, newConvocationVersion, markConvocationRemindersRead } from '../../shared/convocations.js';
export default async function(req) {
  if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405,headers:{Allow:'POST'}});
  try {
    const base44=createClientFromRequest(req), user=await requireAdmin(base44);
    const body=await req.json().catch(()=>({}));
    if(body.action==='mark_read')return Response.json(await markConvocationRemindersRead(base44.asServiceRole,user,body.notification_id));
    const stageId=typeof body.stage_id==='string'?body.stage_id.trim():'';
    if(!stageId||stageId.length>100)throw new HttpError(400,'Stage requis.');
    if(body.action==='preview')return Response.json(await previewConvocations(base44,stageId,body.inscription_id));
    if(body.action==='send'||body.action==='retry_failed')return Response.json(await sendConvocations(base44,{stageId,inscriptionIds:body.inscription_ids,version:body.version,retryFailed:body.action==='retry_failed'},resolveAppOrigin(req)));
    if(body.action==='reconcile')return Response.json(await reconcileConvocations(base44,stageId,body.inscription_ids));
    if(body.action==='new_version')return Response.json(await newConvocationVersion(base44,stageId));
    throw new HttpError(400,'Action inconnue.');
  } catch(error){return errorResponse(error,'stageConvocations');}
}
