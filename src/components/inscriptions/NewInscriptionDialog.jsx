import { useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort,formatEUR } from '@/lib/format';
import { resolveForm,STATIC_FIELD_IDS } from '@/lib/formConditions';
import FormFileField from '@/components/inscriptions/FormFileField';
import SignaturePad from '@/components/inscriptions/SignaturePad';

const EMPTY={stage_id:'',first_name:'',last_name:'',email:'',phone:'',birth_date:'',payment_method:'',status:'pending',amount_paid:'',message:'',internal_notes:''};
const fieldClass='h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900';
export default function NewInscriptionDialog({open,onClose,stages,onCreated}){
 const {items:methods}=useCollection('PaymentMethod',{is_active:true},'order',50);
 const {items:forms,loading:formLoading,error:formError}=useCollection('InscriptionForm',{is_active:true,is_default:true},'-created_date',1);
 const definition=forms[0],{toast}=useToast();
 const [form,setForm]=useState(EMPTY),[answers,setAnswers]=useState({}),[uploads,setUploads]=useState({}),[signatures,setSignatures]=useState({}),[uploading,setUploading]=useState({}),[saving,setSaving]=useState(false);
 const session=useRef(''),sessionPromise=useRef(null),signatureFiles=useRef({});
 const pendingUploads=Object.values(uploading).some(Boolean),busy=saving||pendingUploads;
 const reset=()=>{setForm(EMPTY);setAnswers({});setUploads({});setSignatures({});setUploading({});session.current='';sessionPromise.current=null;signatureFiles.current={};};
 useEffect(()=>{if(!open)reset();},[open]);
 const stageOptions=useMemo(()=>stages.filter(s=>!s.deleted_at).slice().sort((a,b)=>String(b.start_date||'').localeCompare(String(a.start_date||''))),[stages]);
 const stage=stageOptions.find(s=>s.id===form.stage_id);
 const set=(key,value)=>setForm(f=>({...f,[key]:value}));
 const fields=(definition?.fields||[]).filter(f=>!STATIC_FIELD_IDS.includes(f.id));
 const resolved=resolveForm(definition,{values:answers,payment_method:form.payment_method,stage:stage?{id:stage.id,type:stage.type,subtype:stage.subtype,start_date:stage.start_date}:null,birth_date:form.birth_date});
 const visible=fields.filter(f=>resolved.visible[f.id]!==false),required=f=>resolved.required[f.id]===true;
 const conditionKey=JSON.stringify({visible:resolved.visible,options:resolved.allowedOptions});
 useEffect(()=>{
  setAnswers(previous=>{
   const next={...previous};let changed=false;
   for(const f of fields){
    if(resolved.visible[f.id]===false){if(f.id in next){delete next[f.id];changed=true;}continue;}
    const allowed=resolved.allowedOptions[f.id];if(!allowed)continue;
    if(Array.isArray(next[f.id])){const kept=next[f.id].filter(v=>allowed.includes(v));if(kept.length!==next[f.id].length){next[f.id]=kept;changed=true;}}
    else if(typeof next[f.id]==='string'&&next[f.id]&&!allowed.includes(next[f.id])){delete next[f.id];changed=true;}
   }
   return changed?next:previous;
  });
  const clean=previous=>{const next={...previous};let changed=false;for(const f of fields)if(resolved.visible[f.id]===false&&f.id in next){delete next[f.id];changed=true;}return changed?next:previous;};
  setUploads(clean);setSignatures(clean);
 },[conditionKey]); // eslint-disable-line react-hooks/exhaustive-deps
 const ensureSession=async()=>{
  if(session.current)return session.current;
  if(!sessionPromise.current)sessionPromise.current=(async()=>{const r=await base44.functions.invoke('publicInscription',{action:'upload_session'});if(r.data?.error)throw new Error(r.data.error);session.current=r.data.session_id;return session.current;})().catch(e=>{sessionPromise.current=null;throw e;});
  return sessionPromise.current;
 };
 const submit=async e=>{
  e.preventDefault();if(busy)return;
  if(!stage){toast({title:'Sélectionnez un stage',variant:'destructive'});return;}
  if(formError||!definition){toast({title:'Formulaire indisponible',description:'Rechargez la configuration avant de créer le dossier.',variant:'destructive'});return;}
  const missing=visible.find(f=>{
   if(!required(f))return false;
   if(f.type==='file')return !(uploads[f.id]||[]).length;
   if(f.type==='signature')return !signatures[f.id];
   const v=resolved.values[f.id];return v==null||v===''||Array.isArray(v)&&!v.length||f.type==='agreement'&&v!==true;
  });
  if(missing){toast({title:'Champ obligatoire',description:missing.label,variant:'destructive'});return;}
  setSaving(true);
  try{
   const files={},activeAnswers={};
   for(const f of visible){
    if(f.type==='file'){if(uploads[f.id]?.length)files[f.id]=uploads[f.id].map(u=>u.id);}
    else if(f.type==='signature'&&signatures[f.id]){
     const value=signatures[f.id],cached=signatureFiles.current[f.id];
     if(cached?.value===value)files[f.id]=[cached.id];
     else{
      const sessionId=await ensureSession(),blob=await(await fetch(value)).blob(),file=new File([blob],'signature-'+f.id+'.png',{type:'image/png'});
      const {file_uri}=await base44.integrations.Core.UploadPrivateFile({file});
      const r=await base44.functions.invoke('publicInscription',{action:'register_upload',session_id:sessionId,field_id:f.id,file_uri,file_name:file.name,mime:'image/png',size:file.size});
      if(r.data?.error)throw new Error(r.data.error);
      signatureFiles.current[f.id]={value,id:r.data.id};files[f.id]=[r.data.id];
     }
    }else if(!['file','signature'].includes(f.type)&&resolved.values[f.id]!==undefined)activeAnswers[f.id]=resolved.values[f.id];
   }
   const r=await base44.functions.invoke('adminInscription',{action:'create',...form,amount_paid:form.amount_paid===''?0:Number(form.amount_paid),answers:activeAnswers,files,session_id:session.current||undefined});
   if(r.data?.error)throw new Error(r.data.error);
   toast({title:'Dossier créé',description:r.data?.inscription?.reference});onCreated?.(r.data.inscription);reset();onClose();
  }catch(err){toast({title:'Création impossible',description:err.response?.data?.error||err.message,variant:'destructive'});}
  finally{setSaving(false);}
 };
 const renderField=f=>{
  const id='manual-'+f.id,val=answers[f.id]??'',options=resolved.allowedOptions[f.id]??f.options??[];
  const change=value=>setAnswers(a=>({...a,[f.id]:value}));
  if(f.type==='file')return <FormFileField field={f} value={uploads[f.id]||[]} onChange={next=>setUploads(u=>({...u,[f.id]:next}))} ensureSession={ensureSession} disabled={saving} onBusyChange={value=>setUploading(u=>({...u,[f.id]:value}))}/>;
  if(f.type==='signature')return <SignaturePad value={signatures[f.id]||null} onChange={value=>setSignatures(s=>({...s,[f.id]:value}))} disabled={saving}/>;
  if(f.type==='longtext')return <Textarea id={id} value={val} required={required(f)} onChange={e=>change(e.target.value)} rows={3}/>;
  if(f.type==='select')return <select id={id} className={fieldClass} value={val} required={required(f)} onChange={e=>change(e.target.value)}><option value="">— Sélectionnez —</option>{options.map(o=><option key={o} value={o}>{o}</option>)}</select>;
  if(f.type==='radio')return <div>{options.map(o=><label key={o} className="flex items-center gap-2 text-sm"><input type="radio" name={id} value={o} checked={val===o} required={required(f)} onChange={()=>change(o)}/>{o}</label>)}</div>;
  if(f.type==='checkbox'){const a=Array.isArray(val)?val:[];return <div>{options.map(o=><label key={o} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.includes(o)} onChange={e=>change(e.target.checked?[...a,o]:a.filter(x=>x!==o))}/>{o}</label>)}</div>;}
  if(f.type==='agreement')return <div><label className="flex items-start gap-2 text-sm"><input id={id} type="checkbox" checked={val===true} required={required(f)} onChange={e=>change(e.target.checked)}/><span>Accord recueilli auprès du stagiaire{f.agreement_url&&<> — <a href={f.agreement_url} target="_blank" rel="noreferrer" className="text-amber-700 underline">consulter le document</a></>}</span></label><p className="text-xs text-slate-500">Ne cochez que si cet accord a effectivement été recueilli.</p></div>;
  return <Input id={id} type={['email','tel','number','date'].includes(f.type)?f.type:'text'} value={val} required={required(f)} onChange={e=>change(e.target.value)}/>;
 };
 return <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Nouvelle inscription</DialogTitle></DialogHeader>
  <form onSubmit={submit} className="space-y-5">
   <div className="space-y-1.5"><Label htmlFor="stage">Stage *</Label><select id="stage" value={form.stage_id} required disabled={busy} className={fieldClass} onChange={e=>set('stage_id',e.target.value)}><option value="">— Sélectionnez un stage —</option>{stageOptions.map(s=><option key={s.id} value={s.id}>{s.code} — {s.public_label||s.subtype} — du {formatDateShort(s.start_date)}{s.is_open?'':' (fermé)'}</option>)}</select></div>
   <fieldset disabled={busy} className="space-y-4"><legend className="font-semibold mb-3">Identité du stagiaire</legend><div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
    {[['first_name','Prénom','text'],['last_name','Nom','text'],['email','Email','email'],['phone','Téléphone','tel'],['birth_date','Date de naissance','date']].map(([key,label,type])=><div key={key} className="space-y-1.5"><Label htmlFor={key}>{label} *</Label><Input id={key} type={type} required value={form[key]} onChange={e=>set(key,e.target.value)}/></div>)}
   </div></fieldset>
   <fieldset disabled={busy} className="space-y-3"><legend className="font-semibold mb-3">Règlement enregistré par le bureau</legend>
    <div><Label htmlFor="payment_method">Moyen de paiement *</Label><select id="payment_method" required className={fieldClass} value={form.payment_method} onChange={e=>set('payment_method',e.target.value)}><option value="">— Sélectionnez —</option>{methods.map(m=><option key={m.id} value={m.key}>{m.label}</option>)}</select></div>
    <div><Label htmlFor="amount_paid">Montant déjà encaissé à l’ajout (€)</Label><Input id="amount_paid" type="number" min="0" step="0.01" placeholder="0" value={form.amount_paid} onChange={e=>set('amount_paid',e.target.value)}/></div>
    <p className="font-medium tabular-nums">{formatEUR(Number(form.amount_paid)||0)} / {formatEUR(Number(stage?.price)||0)}</p><p className="text-xs text-slate-500">Le tarif est repris du stage. Aucun paiement carte ni prélèvement en trois fois n’est déclenché par cette saisie.</p>
   </fieldset>
   {formLoading?<p>Chargement des questions du formulaire…</p>:formError||!definition?<p role="alert" className="text-red-700">Le formulaire d’inscription n’a pas pu être chargé.</p>:<fieldset disabled={busy||!stage} className="grid grid-cols-1 sm:grid-cols-2 gap-4"><legend className="font-semibold mb-3">{definition.title||'Informations complémentaires'}</legend>{visible.map(f=><div key={f.id} data-field-id={f.id} className={'space-y-1.5 '+(f.full_width||['file','signature'].includes(f.type)?'sm:col-span-2':'')}><Label htmlFor={'manual-'+f.id}>{f.label}{required(f)?' *':''}</Label>{renderField(f)}</div>)}</fieldset>}
   <fieldset disabled={busy} className="space-y-3"><legend className="font-semibold">Gestion administrative</legend>
    <div><Label htmlFor="status">Statut du dossier</Label><select id="status" value={form.status} onChange={e=>set('status',e.target.value)} className={fieldClass}><option value="pending">En attente</option><option value="validated">Validée</option></select></div>
    <div><Label htmlFor="message">Message du stagiaire</Label><Textarea id="message" rows={2} value={form.message} onChange={e=>set('message',e.target.value)}/></div>
    <div><Label htmlFor="internal_notes">Notes internes</Label><Textarea id="internal_notes" rows={2} value={form.internal_notes} onChange={e=>set('internal_notes',e.target.value)}/></div>
   </fieldset>
   <DialogFooter className="gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={busy}>Annuler</Button><Button type="submit" disabled={busy||formLoading||!!formError||!definition}>{saving?'Création…':pendingUploads?'Dépôt des pièces…':'Créer le dossier'}</Button></DialogFooter>
  </form>
 </DialogContent></Dialog>;
}
