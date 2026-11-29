import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';
import { Button } from '@/components/ui/button';
import ConvocationTable from '@/components/inscriptions/ConvocationTable';

export default function ConvocationPanel({ stageId, inscriptionId }) {
  const { user } = useAuth(), admin = isAdmin(user);
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[summary,setSummary]=useState(null);
  const refresh=useCallback(async()=>{
    if(!admin||!stageId)return;
    const r=await base44.functions.invoke('stageConvocations',{action:'preview',stage_id:stageId,inscription_id:inscriptionId});
    if(r.data?.error)throw new Error(r.data.error);
    setData(r.data);
  },[admin,stageId,inscriptionId]);
  useEffect(()=>{let active=true;refresh().catch(e=>active&&setError(e.response?.data?.error||e.message));return()=>{active=false;};},[refresh]);
  if(!admin||!stageId)return null;
  const items=data?.items||[];
  const ready=items.filter(i=>i.eligible&&['pending','prepared'].includes(i.status)&&i.attempts<3);
  const retry=items.filter(i=>i.eligible&&i.retryable);
  const uncertain=items.filter(i=>i.status==='uncertain');
  const sent=items.filter(i=>i.status==='sent').length;
  const run=async(action,selection)=>{
    if(!data||busy)return;
    if(!inscriptionId&&action!=='reconcile'&&!window.confirm('Envoyer cette version de la convocation à '+selection.length+' stagiaire(s) ? Les destinataires déjà servis seront ignorés.'))return;
    setBusy(true);setError('');
    const totals={sent:0,failed:0,uncertain:0,skipped:0};
    try{
      for(let n=0;n<selection.length;n+=8){
        const r=await base44.functions.invoke('stageConvocations',{action,stage_id:stageId,version:data.version,inscription_ids:selection.slice(n,n+8).map(i=>i.inscription_id)});
        if(r.data?.error)throw new Error(r.data.error);
        for(const result of r.data.results||[])if(result.status in totals)totals[result.status]++;
        setSummary({...totals});
        if(r.data.halted)throw new Error(r.data.halted);
      }
    }catch(e){setError(e.response?.data?.error||e.message);setSummary({...totals});}
    finally{try{await refresh();}catch(e){setError(e.response?.data?.error||e.message);}setBusy(false);}
  };
  const newVersion=async()=>{
    if(!window.confirm('Créer une nouvelle version pour ce stage ? Tous les inscrits pourront recevoir cette nouvelle version après une nouvelle confirmation d’envoi. Vérifiez d’abord le modèle et les pièces jointes.'))return;
    setBusy(true);setError('');setSummary(null);
    try{await base44.functions.invoke('stageConvocations',{action:'new_version',stage_id:stageId});await refresh();}
    catch(e){setError(e.response?.data?.error||e.message);}finally{setBusy(false);}
  };
  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-slate-900">Convocations</h3>{data&&<span className="text-xs text-slate-500">Version {data.version.slice(0,8).toUpperCase()}</span>}</div>
    <p className="text-sm text-slate-500">Sont concernés les dossiers entièrement réglés, ni refusés ni annulés. Chaque stagiaire reçoit un email individuel.</p>
    {data?.cancelled&&<p className="text-sm text-amber-700">Stage annulé ou supprimé : aucun envoi ni rappel.</p>}
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {!data&&!error&&<p className="text-sm text-slate-500">Chargement…</p>}
    {data&&<p className="text-sm text-slate-600">{sent} envoyé(s) · {ready.length} à envoyer · {retry.length} échec(s) à reprendre · {items.filter(i=>['uncertain','legacy'].includes(i.status)).length} à vérifier</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy||!ready.length||data?.cancelled} onClick={()=>run('send',ready)}>{busy?'Traitement…':inscriptionId?'Envoyer la convocation':'Envoyer les '+ready.length+' convocations manquantes'}</Button>
      <Button variant="outline" disabled={busy||!retry.length||data?.cancelled} onClick={()=>run('retry_failed',retry)}>Reprendre les échecs ({retry.length})</Button>
      <Button variant="outline" disabled={busy||!uncertain.length} onClick={()=>run('reconcile',uncertain)}>Vérifier les envois incertains</Button>
      <Button variant="ghost" disabled={busy} onClick={()=>refresh().catch(e=>setError(e.response?.data?.error||e.message))}>Actualiser</Button>
      {!inscriptionId&&<Button variant="ghost" disabled={busy||!data||data.cancelled} onClick={newVersion}>Nouvelle version</Button>}
    </div>
    {summary&&<p role="status" className="rounded-lg bg-slate-50 p-3 text-sm">Récapitulatif : {summary.sent} envoyé(s), {summary.failed} échec(s), {summary.uncertain} à vérifier, {summary.skipped} ignoré(s).</p>}
    {items.some(i=>['uncertain','legacy'].includes(i.status))&&<p className="text-xs text-amber-700">Un historique ou un résultat incertain n’est jamais renvoyé automatiquement. Vérifiez les messages envoyés dans Gmail. La vérification automatique nécessite un accès de lecture à la boîte connectée.</p>}
    <ConvocationTable items={items} />
    {data?.history?.length>0&&<details><summary className="cursor-pointer text-sm font-medium text-slate-600">Historique de toutes les versions ({data.history.length})</summary><ConvocationTable items={data.history} history /></details>}
  </section>;
}
