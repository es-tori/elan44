import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import OrgLogo from '@/components/OrgLogo';
import { CheckCircle2, XCircle, Loader2, AlertCircle } from 'lucide-react';

export default function PaiementRetour() {
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get('session_id');
  const cancelled = params.get('cancelled') === 'true';
  const [status, setStatus] = useState(cancelled ? 'cancelled' : 'checking');
  const [planInfo, setPlanInfo] = useState(null);

  useEffect(() => {
    if (cancelled) return;
    if (!sessionId) { setStatus('failed'); return; }
    let cancelledPoll = false;
    let tries = 0;
    const poll = async () => {
      tries++;
      try {
        // Fix 7: Use session_id (validated server-side via Stripe) instead of ins_id
        const res = await base44.functions.invoke('stripePayment', { action: 'public_status_by_session', session_id: sessionId });
        const data = res.data;
        if (data.installment_plan) setPlanInfo(data.installment_plan);
        if (data.latest === 'succeeded') {
          if (!cancelledPoll) setStatus(data.installment_plan?.status === 'active' ? 'partial' : 'succeeded');
          return;
        }
        if (data.latest === 'failed') { if (!cancelledPoll) setStatus('failed'); return; }
        if (data.installment_plan?.status === 'action_required') { if (!cancelledPoll) setStatus('action_required'); return; }
      } catch (e) { /* keep checking */ }
      if (cancelledPoll || tries >= 20) { if (tries >= 20 && !cancelledPoll) setStatus('failed'); return; }
      setTimeout(poll, 3000);
    };
    poll();
    return () => { cancelledPoll = true; };
  }, [sessionId, cancelled]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <Link to="/" className="flex items-center gap-2.5"><OrgLogo className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="flex-1 flex items-center justify-center px-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-center max-w-md w-full">
          {status === 'checking' && <><Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto" /><h1 className="text-xl font-semibold text-slate-900 mt-4">Vérification du paiement…</h1><p className="text-slate-500 mt-2">Nous confirmons votre règlement auprès de Stripe.</p></>}
          {status === 'succeeded' && <><div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">Paiement confirmé</h1><p className="text-slate-500 mt-2">Votre règlement a bien été encaissé. Votre dossier est mis à jour.</p></>}
          {status === 'partial' && <><div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">1ère échéance payée</h1><p className="text-slate-500 mt-2">Votre premier paiement est confirmé. Les 2 échéances suivantes seront prélevées automatiquement à +1 et +2 mois.</p></>}
          {status === 'action_required' && <><div className="w-14 h-14 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto"><AlertCircle className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">Authentification requise</h1><p className="text-slate-500 mt-2">Votre banque requiert une authentification pour finaliser le paiement.</p>{planInfo?.next_action_url && <a href={planInfo.next_action_url} className="inline-block mt-4 px-6 py-2 bg-amber-500 text-white rounded-lg text-sm font-medium hover:bg-amber-600">S'authentifier</a>}</>}
          {(status === 'failed' || status === 'cancelled') && <><div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto"><XCircle className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">{status === 'cancelled' ? 'Paiement annulé' : 'Paiement échoué'}</h1><p className="text-slate-500 mt-2">Votre dossier reste en attente. Vous pourrez réessayer le règlement plus tard.</p></>}
          <Link to="/" className="inline-block mt-6 text-sm text-amber-600 font-medium hover:underline">Retour à l'accueil</Link>
        </div>
      </main>
    </div>
  );
}