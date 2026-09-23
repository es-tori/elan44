import { useEffect, useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, CheckCircle2, XCircle, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function StripeConnectionStatus() {
  const [state, setState] = useState('loading');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');

  const check = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const res = await base44.functions.invoke('stripeStatus', {});
      const data = res.data;
      if (data.connected) {
        setState('connected');
        setInfo(data);
      } else if (data.reason === 'no_key') {
        setState('not_configured');
      } else {
        setState('error');
        setError(data.reason === 'api_error' ? 'Clé Stripe invalide ou refusée par Stripe.' : 'Vérification impossible.');
      }
    } catch (e) {
      setState('error');
      setError(e.message || 'Erreur de communication avec le serveur.');
    }
  }, []);

  useEffect(() => { check(); }, [check]);

  if (state === 'loading') {
    return (
      <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
        Vérification de la connexion Stripe…
      </div>
    );
  }

  if (state === 'connected') {
    return (
      <div className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <CheckCircle2 className="w-5 h-5 text-green-600" />
          <span className="font-semibold text-green-800">Connexion Stripe vérifiée</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${info?.mode === 'live' ? 'bg-green-200 text-green-900' : 'bg-amber-200 text-amber-900'}`}>
            {info?.mode === 'live' ? 'Live' : 'Test'}
          </span>
          {info?.charges_enabled === false && (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">Paiements désactivés côté Stripe</span>
          )}
        </div>
        <p className="text-xs text-green-700">
          La clé serveur est valide. Le paiement carte est opérationnel. Le paiement en 3× sans frais est implémenté : 1ère échéance immédiate puis 2 débits automatiques à +1 et +2 mois (Subscription Schedule end_behavior=cancel, exactement 3 échéances). Activez-le dans la liste ci-dessus.
        </p>
        <Button variant="outline" size="sm" onClick={check} className="h-7 text-xs">
          <RefreshCw className="w-3 h-3 mr-1" /> Revérifier
        </Button>
      </div>
    );
  }

  if (state === 'not_configured') {
    return (
      <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">
        <AlertCircle className="w-5 h-5 text-amber-500" />
        Clé Stripe non configurée côté serveur. Les paiements en ligne ne fonctionneront pas.
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
      <div className="flex items-center gap-2">
        <XCircle className="w-5 h-5 text-red-500" />
        {error || 'Erreur de vérification.'}
      </div>
      <Button variant="outline" size="sm" onClick={check} className="h-7 text-xs">
        <RefreshCw className="w-3 h-3 mr-1" /> Réessayer
      </Button>
    </div>
  );
}