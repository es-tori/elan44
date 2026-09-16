import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import SolarBadge from '@/components/SolarBadge';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

export default function PaiementRetour() {
  const params = new URLSearchParams(window.location.search);
  const insId = params.get('ins');
  const success = params.get('success') === 'true';
  const cancelled = params.get('cancelled') === 'true';
  const [status, setStatus] = useState(cancelled ? 'cancelled' : 'checking');
  const navigate = useNavigate();

  useEffect(() => {
    if (cancelled) return;
    if (!insId) { setStatus('failed'); return; }
    let cancelledPoll = false;
    let tries = 0;
    const poll = async () => {
      tries++;
      try {
        const res = await base44.functions.invoke('stripePayment', { action: 'status', inscriptionId: insId });
        const latest = (res.data?.attempts || [])[0];
        if (latest?.status === 'succeeded') { if (!cancelledPoll) setStatus('succeeded'); return; }
        if (latest?.status === 'failed') { if (!cancelledPoll) setStatus('failed'); return; }
      } catch (e) { /* keep checking */ }
      if (cancelledPoll || tries >= 20) { if (tries >= 20 && !cancelledPoll) setStatus('failed'); return; }
      setTimeout(poll, 3000);
    };
    poll();
    return () => { cancelledPoll = true; };
  }, [insId, cancelled]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white">
        <Link to="/" className="flex items-center gap-2.5"><SolarBadge className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="flex-1 flex items-center justify-center px-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-center max-w-md w-full">
          {status === 'checking' && <><Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto" /><h1 className="text-xl font-semibold text-slate-900 mt-4">Vérification du paiement…</h1><p className="text-slate-500 mt-2">Nous confirmons votre règlement auprès de Stripe.</p></>}
          {status === 'succeeded' && <><div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">Paiement confirmé</h1><p className="text-slate-500 mt-2">Votre règlement a bien été encaissé. Votre dossier est mis à jour.</p></>}
          {(status === 'failed' || status === 'cancelled') && <><div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto"><XCircle className="w-8 h-8" /></div><h1 className="text-xl font-semibold text-slate-900 mt-4">{status === 'cancelled' ? 'Paiement annulé' : 'Paiement échoué'}</h1><p className="text-slate-500 mt-2">Votre dossier reste en attente. Vous pourrez réessayer le règlement plus tard.</p></>}
          <Link to="/" className="inline-block mt-6 text-sm text-amber-600 font-medium hover:underline">Retour à l'accueil</Link>
        </div>
      </main>
    </div>
  );
}