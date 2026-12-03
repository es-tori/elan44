import {newDiplomaDraft,nextRequiredCategory} from '@/lib/memberDiplomaDraft';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const day=v=>v?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium'}).format(new Date(v.length===10?v+'T12:00:00Z':v)):'—';
const instant=v=>new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
const blankJourney={kind:'stage',stage_type:'BAFA',start_date:'',end_date:'',organisation:'',children_count:'',acm_type:'',notes:''};
export default function MemberDossierPanel({profileId,onChanged}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[categories,setCategories]=useState([]),[comment,setComment]=useState(''),[reviewed,setReviewed]=useState([]),[opened,setOpened]=useState([]);
 const [diploma,setDiploma]=useState(()=>newDiplomaDraft()),[journey,setJourney]=useState(null);
 const qc=useQueryClient();
 const call=async body=>{const r=await base44.functions.invoke('memberDossier',{...body,profile_id:profileId});if(r.data?.error)throw new Error(r.data.error);return r.data;};
 const reload=async()=>{const next=await call({action:'get'});setData(next);setReviewed([]);setOpened([]);};
 useEffect(()=>{reload().catch(e=>setError(e.message));base44.entities.DiplomeCategory.list('ordre',200).then(setCategories).catch(e=>setError(e.message));},[profileId]); // eslint-disable-line react-hooks/exhaustive-deps
 const run=async(body,after)=>{setBusy(true);setError('');try{await call(body);after?.();await reload();await qc.invalidateQueries({queryKey:['coll','Profile']});onChanged?.();}catch(e){setError(e.response?.data?.error||e.message);}finally{setBusy(false);}};
 const upload=async file=>{
  if(!file)return;
  setBusy(true);setError('');
  try{
   if(file.size>5*1024*1024)throw new Error('Le fichier dépasse 5 Mo.');
   const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
   const r=await call({action:'upload',file:{name:file.name,mime:file.type,size:file.size,base64}});
   setDiploma(d=>({...d,document_id:r.document_id}));
  }catch(e){setError(e.response?.data?.error||e.message);}finally{setBusy(false);}
 };
 const openDocument=async id=>{try{const r=await call({action:'download',id});window.open(r.signed_url||r.legacy_url,'_blank','noopener,noreferrer');setOpened(a=>[...a,id]);}catch(e){setError(e.response?.data?.error||e.message);}};
 if(!data)return <div role="status">{error||'Chargement du dossier…'}</div>;
 const p=data.profile;
 const superseded=new Set(data.diplomas.map(d=>d.supersedes_id).filter(Boolean));
 const current=data.diplomas.filter(d=>!d.archived_at&&!superseded.has(d.id));
 const required=current.filter(d=>data.requirements.includes(categories.find(c=>c.id===d.category_id)?.name?.toUpperCase()));
 const cat=categories.find(c=>c.id===diploma.category_id);
 const events={profile_edit:'Profil corrigé',submit:'Demande soumise',approve:'Demande approuvée',refuse:'Demande refusée',diplome_save:'Diplôme enregistré',diplome_archive:'Diplôme retiré',journey_save:'Parcours enregistré',journey_archive:'Entrée de parcours retirée'};
 return <section className="space-y-5 bg-white border rounded-xl p-5">
  <h2 className="font-semibold text-lg">Demande de compte et parcours</h2>
  <p className="text-sm">Diplômes requis : {data.requirements.join(' + ')||'Aucun pour ce profil'}{data.requirements.includes('BAFD')?' ; RAE valide pour le BAFD.':'.'}</p>
  <p className="text-sm">État : {({submitted:'En attente de décision',refused:'Refusée — à corriger',approved:'Approuvée',draft:'À compléter'})[p.application_state]||(p.validation_status==='validated'||p.status==='active'&&p.validation_status==null?'Compte déjà approuvé':'À compléter')}</p>
  {error&&<p role="alert" className="text-red-700 bg-red-50 p-3 rounded">{error}</p>}
  <div className="space-y-3">
   <h3 className="font-semibold">Diplômes et justificatifs privés</h3>
   {current.map(d=><div key={d.id} className="border rounded p-3 space-y-2">
    <div>{categories.find(c=>c.id===d.category_id)?.name||d.other_name}{d.rae_date?' · RAE jusqu’au '+day(d.rae_date):''}</div>
    {d.document_id?<Button variant="outline" size="sm" onClick={()=>openDocument(d.id)}>Consulter le justificatif</Button>:<div><p className="text-amber-800 text-sm">{d.legacy_proof?'Ancienne pièce conservée. ':''}Redéposer un justificatif pour toute nouvelle validation.</p>{d.legacy_proof&&<Button size="sm" variant="outline" onClick={()=>openDocument(d.id)}>Consulter l’ancienne pièce non vérifiée</Button>}</div>}
    <div className="flex gap-2"><Button disabled={busy} size="sm" variant="outline" onClick={()=>setDiploma({...d,document_id:d.document_id||'',draft_key:crypto.randomUUID()})}>Remplacer / corriger</Button><Button disabled={busy} size="sm" variant="outline" onClick={()=>run({action:'diplome_archive',id:d.id})}>Retirer</Button></div>
   </div>)}
   <div className="flex flex-wrap gap-2">
    {data.requirements.map(name=>{const category=categories.find(c=>String(c.name).trim().toUpperCase()===name);const exists=current.some(d=>d.category_id===category?.id&&d.document_id);return <div key={name} className="border rounded p-2 text-sm"><span>{name} : {exists?'fourni':'à fournir'}</span>{!exists&&category&&<Button type="button" disabled={busy} size="sm" variant="outline" className="ml-2" onClick={()=>setDiploma(newDiplomaDraft(category.id))}>Ajouter le {name}</Button>}</div>;})}
    <Button type="button" disabled={busy} variant="outline" onClick={()=>setDiploma(newDiplomaDraft())}>Ajouter un autre diplôme</Button>
   </div>
   <form aria-label="Ajouter ou modifier un diplôme" className="space-y-3 border rounded p-3" onSubmit={e=>{e.preventDefault();run({action:'diplome_save',id:diploma.id,data:diploma},()=>setDiploma(newDiplomaDraft(nextRequiredCategory(data.requirements,categories,current,diploma.category_id))));}}>
    <p className="text-sm font-medium">{diploma.id?'Modifier le diplôme existant':'Ajouter un diplôme supplémentaire'}</p>
    {diploma.id&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setDiploma(newDiplomaDraft())}>Annuler la modification / ajouter un diplôme</Button>}
    <Label htmlFor="diploma-category">Diplôme</Label>
    <select id="diploma-category" className="w-full border rounded p-2" required disabled={busy||!!diploma.id} value={diploma.category_id??'other'} onChange={e=>setDiploma(newDiplomaDraft(e.target.value==='other'?null:e.target.value))}>
     <option value="" disabled>Choisir</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}<option value="other">Autre diplôme</option>
    </select>
    {diploma.category_id===null&&<Input aria-label="Nom du diplôme" placeholder="Nom du diplôme" required value={diploma.other_name||''} onChange={e=>setDiploma(d=>({...d,other_name:e.target.value}))}/>}
    {(cat?.requires_rae||cat?.name?.toUpperCase()==='BAFD')&&<div><Label>Date de validité RAE</Label><Input type="date" required value={diploma.rae_date||''} onChange={e=>setDiploma(d=>({...d,rae_date:e.target.value}))}/></div>}
    <Label>Justificatif (PDF, PNG ou JPEG, 5 Mo maximum)</Label><Input key={diploma.draft_key} aria-label="Justificatif du diplôme" type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy} onChange={e=>upload(e.target.files[0])}/>
    {diploma.document_id&&<p className="text-sm text-green-700">Pièce privée chargée.</p>}
    <Button disabled={busy||!diploma.document_id} type="submit">{diploma.id?'Enregistrer une nouvelle version':'Ajouter le diplôme'}</Button>
   </form>
  </div>
  {!profileId&&p.application_state!=='submitted'&&!(p.validation_status==='validated'||p.status==='active'&&p.validation_status==null)&&<Button disabled={busy} onClick={()=>run({action:'submit'})}>Soumettre {p.application_state==='refused'?'à nouveau':'ma demande'}</Button>}
  {data.can_review&&<div className="space-y-3 border-t pt-4">
   <h3 className="font-semibold">Décision du bureau</h3>
   <p className="text-sm">Consultez les pièces et vérifiez qu’elles correspondent réellement aux diplômes déclarés.</p>
   {required.map(d=><label key={d.id} className="flex gap-2 text-sm"><input type="checkbox" disabled={!opened.includes(d.id)||busy} checked={reviewed.includes(d.id)} onChange={e=>setReviewed(a=>e.target.checked?[...a,d.id]:a.filter(id=>id!==d.id))}/>J’ai consulté et vérifié le {categories.find(c=>c.id===d.category_id)?.name} et sa validité.</label>)}
   <Button disabled={busy||p.application_state!=='submitted'||reviewed.length<data.requirements.length} onClick={()=>run({action:'approve',expected_revision:p.application_revision,reviewed_diploma_ids:reviewed})}>Approuver la demande</Button>
   <Label htmlFor="refusal-comment">Commentaire obligatoire en cas de refus / invalidation</Label><Textarea id="refusal-comment" maxLength={5000} value={comment} onChange={e=>setComment(e.target.value)}/>
   <Button variant="outline" disabled={busy||!comment.trim()} onClick={()=>run({action:'refuse',comment,expected_revision:p.application_revision},()=>setComment(''))}>Refuser / invalider la demande</Button>
  </div>}
  <div className="border-t pt-4 space-y-3">
   <h3 className="font-semibold">Parcours de stage, d’animation et de direction</h3>
   <p className="text-xs text-slate-500">Les stages attribués dans Élan sont ajoutés automatiquement. Une affectation ne certifie pas la présence ni l’obtention d’un diplôme.</p>
   {p.parcours&&<details className="bg-slate-50 p-3 rounded"><summary className="font-medium cursor-pointer">Ancien parcours — consultation uniquement</summary><p className="whitespace-pre-wrap mt-2">{p.parcours}</p></details>}
   {['stage','animation','direction'].map(kind=><div key={kind} className="space-y-2"><h4 className="font-medium">{({stage:'Parcours de stage',animation:'Parcours d’animation',direction:'Parcours de direction'})[kind]}</h4>
    {data.journeys.filter(j=>j.kind===kind&&!j.archived_at).map(j=><div key={j.id} className="border rounded p-3 text-sm">
     <p>{j.stage_type||j.acm_type} · {day(j.start_date)} → {day(j.end_date)} · {j.organisation}</p>
     {j.kind!=='stage'&&<p>Enfants (environ) : {j.children_count??'non renseigné'}</p>}
     <p className="text-xs text-slate-500">{j.source==='elan'?'Stage Élan attribué · '+(j.period==='upcoming'?'à venir / en cours':'passé'):'Saisie manuelle'}</p>{j.notes&&<p>{j.notes}</p>}
     {j.source==='manual'&&<div className="flex gap-2 mt-2"><Button variant="outline" size="sm" disabled={busy} onClick={()=>setJourney(j)}>Modifier</Button><Button variant="outline" size="sm" disabled={busy} onClick={()=>run({action:'journey_archive',id:j.id})}>Retirer</Button></div>}
    </div>)}
    <Button variant="outline" size="sm" disabled={busy} onClick={()=>setJourney({...blankJourney,kind})}>Ajouter une entrée</Button>
   </div>)}
   {journey&&<form className="border rounded p-3 space-y-3" onSubmit={e=>{e.preventDefault();run({action:'journey_save',id:journey.id,data:journey},()=>setJourney(null));}}>
    <h4 className="font-semibold">Entrée manuelle — {journey.kind}</h4>
    <Label>Début</Label><Input type="date" required value={journey.start_date} onChange={e=>setJourney(j=>({...j,start_date:e.target.value}))}/>
    <Label>Fin</Label><Input type="date" required min={journey.start_date} value={journey.end_date} onChange={e=>setJourney(j=>({...j,end_date:e.target.value}))}/>
    <Label>Organisme</Label><Input required maxLength={200} value={journey.organisation} onChange={e=>setJourney(j=>({...j,organisation:e.target.value}))}/>
    {journey.kind==='stage'?<><Label>Type de stage</Label><select className="w-full border rounded p-2" value={journey.stage_type} onChange={e=>setJourney(j=>({...j,stage_type:e.target.value}))}><option>BAFA</option><option>BAFD</option></select></>:<><Label>Nombre approximatif d’enfants (facultatif si inconnu)</Label><Input type="number" min="0" max="100000" value={journey.children_count??''} onChange={e=>setJourney(j=>({...j,children_count:e.target.value}))}/><Label>Type d’ACM</Label><Input required maxLength={150} value={journey.acm_type} onChange={e=>setJourney(j=>({...j,acm_type:e.target.value}))}/></>}
    {journey.kind!=='stage'&&<><Label>Notes</Label><Textarea maxLength={3000} value={journey.notes||''} onChange={e=>setJourney(j=>({...j,notes:e.target.value}))}/></>}
    <div className="flex gap-2"><Button disabled={busy}>Enregistrer</Button><Button type="button" variant="outline" onClick={()=>setJourney(null)}>Annuler</Button></div>
   </form>}
  </div>
  <details className="border-t pt-4" open={p.application_state==='refused'}><summary className="cursor-pointer font-semibold">Historique des demandes et décisions</summary>
   {[...(p.application_history||[])].reverse().map(e=><div key={e.id} className="border-b py-3 text-sm"><p>{events[e.action]||e.action} · {instant(e.at)}</p><p className="text-xs text-slate-500">{e.actor_email||e.actor_id} · demande {e.revision||0}</p>{e.comment&&<p className="mt-1 whitespace-pre-wrap bg-amber-50 p-2 rounded">{e.comment}</p>}{e.diploma_ids?.length>0&&<div className="flex flex-wrap gap-2">{e.diploma_ids.map(id=><Button key={id} variant="outline" size="sm" onClick={()=>openDocument(id)}>Pièce de cette décision</Button>)}</div>}</div>)}
   {data.diplomas.length>current.length&&<p className="text-xs text-slate-500 mt-2">{data.diplomas.length-current.length} version(s) antérieure(s) de diplôme conservée(s).</p>}
  </details>
 </section>;
}
