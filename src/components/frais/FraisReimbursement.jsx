import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';

const labels={pending:'À envoyer',prepared:'À envoyer',sending:'En cours',sent:'Confirmé par Gmail',failed:'Échec',uncertain:'Résultat incertain — vérifier Gmail'};
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day;};
const date=v=>v?new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'}).format(new Date(v)):'—';
export default function FraisReimbursement({frais,onChanged}){
 const {user}=useAuth();
 if(!isAdmin(user))return null;
 return <ReimbursementAdmin frais={frais} onChanged={onChanged}/>;
}
function ReimbursementAdmin({frais,onChanged}){
 const [open,setOpen]=useState(false),[scope,setScope]=useState('owner'),[operation,setOperation]=useState('send'),[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false),[confirmedResend,setConfirmedResend]=useState(false),[reason,setReason]=useState(''),[amount,setAmount]=useState(''),[paidOn,setPaidOn]=useState(today),[paidConfirmed,setPaidConfirmed]=useState(false),[recap,setRecap]=useState(null);
 const call=async body=>{const r=await base44.functions.invoke('reimbursementEmails',{frais_id:frais.id,scope,operation,...body});if(r.data?.error)throw new Error(r.data.error);return r.data;};
 const preview=()=>call({action:'preview'});
 useEffect(()=>{if(!open)return;let cancelled=false;setData(null);setError('');setConfirmed(false);setConfirmedResend(false);setRecap(null);preview().then(d=>{if(!cancelled)setData(d);}).catch(e=>{if(!cancelled)setError(e.response?.data?.error||e.message);});return()=>{cancelled=true;};},[open,scope,operation,frais.id]); // eslint-disable-line react-hooks/exhaustive-deps
 const markPaid=async()=>{setBusy(true);setError('');try{await call({action:'mark_paid',confirmed:paidConfirmed,amount:Number(amount),payment_date:paidOn});setPaidConfirmed(false);setData(await preview());onChanged?.();}catch(e){setError(e.response?.data?.error||e.message);}finally{setBusy(false);}};
 const send=async()=>{
  setBusy(true);setError('');setConfirmed(false);setRecap(null);
  const results=[];
  try{
   let current=data,remaining=current.recipients.filter(r=>r.selected).map(r=>r.profile_id);
   const signature=d=>JSON.stringify({version:d.version,reimbursement:d.reimbursement,recipients:d.recipients.map(r=>[r.profile_id,r.recipient,r.message])});
   const approved=signature(current);
   while(remaining.length){
    if(signature(current)!==approved)throw new Error('Les destinataires ont changé : vérifiez la nouvelle liste avant de poursuivre.');
    const response=await call({action:'send',confirmed:true,version:current.version,approval_token:current.approval_token,target_ids:remaining,confirm_resend:confirmedResend,resend_reason:reason});
    results.push(...response.results);
    if(!response.attempted_ids.length)break;
    remaining=remaining.filter(id=>!response.attempted_ids.includes(id));
    current=await preview();setData(current);
   }
   setRecap({sent:results.filter(r=>r.status==='sent').length,failed:results.filter(r=>r.status==='failed').length,uncertain:results.filter(r=>r.status==='uncertain').length});
  }catch(e){setError((e.response?.data?.error||e.message)+' Consultez l’historique avant de réessayer.');try{setData(await preview());}catch{/* The server keeps uncertain attempts blocked. */}}
  finally{setBusy(false);onChanged?.();}
 };
 const targets=data?.recipients?.filter(r=>r.selected)||[];
 return <>
  <Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Remboursement / e-mail</Button>
  <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Remboursement de frais — {frais.category}</DialogTitle></DialogHeader>
   <div className="space-y-4">
    {error&&<p role="alert" className="text-red-700 bg-red-50 p-3 rounded">{error}</p>}
    {!data&&!error&&<p>Chargement du remboursement…</p>}
    {data&&!data.eligible&&<div className="space-y-3">
     <p className="text-amber-800">{data.reason}</p>
     {data.can_confirm&&<><p className="text-sm">Enregistrez cette confirmation uniquement après réalisation du remboursement. Cette action ne déclenche aucun virement ni aucun e-mail.</p>
      <label className="block text-sm">Montant effectivement remboursé (€)<Input type="number" step="0.01" min="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label className="block text-sm">Date effective du remboursement<Input type="date" max={today()} value={paidOn} onChange={e=>setPaidOn(e.target.value)}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={paidConfirmed} onChange={e=>setPaidConfirmed(e.target.checked)}/>Je confirme que ce remboursement a effectivement été réalisé.</label>
      <Button disabled={busy||!paidConfirmed||!amount||!paidOn} onClick={markPaid}>Enregistrer le remboursement effectué</Button>
     </>}
    </div>}
    {data?.eligible&&<>
     <p className="text-sm font-medium">Remboursement effectué · {data.reimbursement.reference} · {data.reimbursement.amount.toFixed(2).replace('.',',')} € · date : {data.reimbursement.paid_on.split('-').reverse().join('/')}</p>
     <label className="block text-sm">Destinataires<select className="block w-full border rounded p-2 mt-1" disabled={busy} value={scope} onChange={e=>setScope(e.target.value)}><option value="owner">Formateur/directeur concerné</option><option value="stage">Équipe formateurs/directeurs du stage</option></select></label>
     <label className="block text-sm">Action<select className="block w-full border rounded p-2 mt-1" disabled={busy} value={operation} onChange={e=>setOperation(e.target.value)}><option value="send">Envoyer aux destinataires non servis</option><option value="retry_failed">Réessayer uniquement les envois en échec</option><option value="resend">Nouvel envoi volontaire, avec motif</option></select></label>
     <p className="text-xs text-slate-500">Chaque personne reçoit un message individuel. Seul le bénéficiaire reçoit son montant ; l’information au reste de l’équipe contient la référence et le statut.</p>
     <div className="space-y-2">{data.recipients.map(r=><div key={r.recipient} className="border rounded p-3 text-sm"><p className="font-medium">{r.name||'Membre'} — {r.recipient}</p><p>{labels[r.status]||r.status}{r.selected?' · sélectionné':''}</p>{r.selected&&<details className="mt-2"><summary className="cursor-pointer">Prévisualiser son message</summary><p className="font-medium mt-2">{r.message.subject}</p><div className="text-sm" dangerouslySetInnerHTML={{__html:r.message.html}}/></details>}</div>)}</div>
     {data.warnings.map((w,i)=><p key={i} className="text-sm text-amber-800">{w.name||'Membre'} : {w.reason}</p>)}
     {!data.recipients.length&&<p>Aucun destinataire éligible.</p>}
     {operation==='resend'&&<><label className="block text-sm">Motif du nouvel envoi<Input value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmedResend} onChange={e=>setConfirmedResend(e.target.checked)}/>Je demande volontairement un nouvel envoi, qui sera historisé.</label></>}
     <label className="flex gap-2 text-sm"><input type="checkbox" disabled={busy||!targets.length} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>J’ai vérifié les {targets.length} destinataire(s) sélectionné(s) et le contenu des messages.</label>
     <Button disabled={busy||!confirmed||!targets.length||operation==='resend'&&(!confirmedResend||reason.trim().length<3)} onClick={send}>{busy?'Envoi et suivi…':'Confirmer et envoyer à '+targets.length+' personne(s)'}</Button>
     {recap&&<p role="status" className={recap.failed||recap.uncertain?'text-amber-800':'text-green-700'}>{recap.sent} envoi(s) confirmé(s), {recap.failed} échec(s), {recap.uncertain} résultat(s) incertain(s). Les résultats incertains exigent une vérification dans Gmail.</p>}
     <details className="border-t pt-3"><summary className="cursor-pointer font-medium">Historique des envois</summary>{data.history.map(h=><div key={h.id} className="text-sm border-b py-2"><p>{h.recipient} · {labels[h.status]||h.status}</p><p>Déclenché par {h.requested_by_label||h.requested_by} · {date(h.requested_at)} · tentatives : {h.attempts||0}</p>{h.provider_id&&<p>Identifiant Gmail : {h.provider_id}</p>}{h.resend_reason&&<p>Motif du nouvel envoi : {h.resend_reason}</p>}{h.last_error&&<p className="text-amber-800">{h.last_error}</p>}{h.history?.map((a,i)=><p key={i} className="text-xs text-slate-500">{date(a.at)} · {a.actor_label||a.actor_id} · {labels[a.status]||a.status}</p>)}</div>)}</details>
    </>}
   </div>
  </DialogContent></Dialog>
 </>;
}
