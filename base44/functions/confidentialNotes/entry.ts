import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { HttpError, requireAdmin } from '../../shared/authGuard.js';

// Notes never enter mail, notifications, ordinary audit messages or error logs.
// Existing rows are untouched; each explicit edit appends the previous version.
const fail=(status,message)=>{throw new HttpError(status,message);};
const id=value=>{if(typeof value!=='string'||!value.trim()||value.length>100)fail(400,'Identifiant invalide');return value.trim();};
const list=r=>Array.isArray(r)?r:r?.items||[];
async function get(entity,key){try{return await entity.get(key);}catch(e){if(e.status===404)fail(404,'Enregistrement introuvable');throw e;}}
export default async function(req){
 if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405});
 try{
  const base44=createClientFromRequest(req),user=await requireAdmin(base44),svc=base44.asServiceRole;
  const body=await req.json().catch(()=>({})),action=body.action;
  if(!['list','create','update','f2f_update'].includes(action))fail(400,'Action non autorisée');
  if(action==='list'){
   const profileId=id(body.profile_id),rows=[];
   for(let skip=0;;skip+=200){const page=list(await svc.entities.ProfileInternalNote.filter({profile_id:profileId},'-created_date',200,skip));rows.push(...page);if(page.length<200)break;}
   return Response.json({items:rows});
  }
  const note=typeof body.note==='string'?body.note.trim():'';
  if(!note&&action!=='f2f_update')fail(400,'La note est obligatoire');
  if(note.length>10000)fail(400,'La note dépasse 10 000 caractères');
  if(action==='create'){
   const profileId=id(body.profile_id),profile=await get(svc.entities.Profile,profileId);
   if(!['formateur','directeur'].includes(profile.business_role)||profile.deleted_at)fail(400,'Fiche formateur/directeur requise');
   const row=await svc.entities.ProfileInternalNote.create({profile_id:profile.id,note,author_id:user.id,history:[]});
   return Response.json({ok:true,id:row.id});
  }
  const isF2f=action==='f2f_update',entity=isF2f?svc.entities.F2fParticipant:svc.entities.ProfileInternalNote;
  const row=await get(entity,id(body.id));
  if(typeof body.expected_note!=='string'||body.expected_note!==(row.note||''))fail(409,'La note a changé. Rechargez la fiche avant de modifier.');
  if(note===(row.note||''))return Response.json({ok:true,id:row.id,unchanged:true});
  const at=new Date().toISOString(),event={at,actor_id:user.id,previous_note:row.note||'',previous_author_id:isF2f?(row.note_updated_by||null):(row.updated_by||row.author_id||null),previous_date:isF2f?(row.note_updated_at||null):(row.edited_at||row.created_date||null),record_created_by_id:row.created_by_id||null};
  // The comparison includes metadata so concurrent edits cannot silently replace
  // one another. The history and new text change in the same database write.
  const query={id:row.id,...(row.note==null?{$or:[{note:{$exists:false}},{note:null}]}:{note:row.note}),...(row.updated_date?{updated_date:row.updated_date}:{})};
  const changed=await entity.updateMany(query,{$set:isF2f?{note,note_updated_by:user.id,note_updated_at:at}:{note,updated_by:user.id,edited_at:at},$push:{[isF2f?'note_history':'history']:event}});
  if(changed?.success!==true||changed.updated!==1)fail(409,'Modification simultanée. Rechargez la fiche.');
  return Response.json({ok:true,id:row.id});
 }catch(error){
  if(error?.expose===true&&error.status>=400&&error.status<500)return Response.json({error:error.message},{status:error.status});
  // SDK errors can contain request bodies. Do not log these confidential inputs.
  console.error('[confidentialNotes] Operation failed');
  return Response.json({error:'Impossible de traiter la note confidentielle. Réessayez plus tard.'},{status:500});
 }
}
