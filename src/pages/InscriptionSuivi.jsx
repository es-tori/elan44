import { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import OrgLogo from '@/components/OrgLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatEUR, formatDate, statusColor, statusLabel } from '@/lib/format';
import { Search, CreditCard, Loader2 } from 'lucide-react';

export default function InscriptionSuivi() {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);

  const pay = async () => {
    setPaying(true);
    try {
      const res = await base44.functions.invoke('stripePayment', {
        action: 'public_create_session',
        reference: data.dossier.reference,
        email,
      });
      if (res.data?.url) { window.location.href = res.data.url; return; }
      setError(res.data?.error || 'Paiement indisponible');
    } catch (err) {
      setError(err.response?.data?.error || 'Paiement indisponible');
    } finally { setPaying(false); }
  };

  const search = async (e) => {
    e.preventDefault();
    setLoading(true); setError(''); setData(null);
    try {
      const res = await base44.functions.invoke('publicInscription', { action: 'lookup', reference, email });
      if (res.data?.dossier) setData(res.data);
      else setError(res.data?.error || 'Dossier introuvable');
    } catch (err) {
      setError(err.response?.data?.error || 'Dossier introuvable');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white">
        <Link to="/" className="flex items-center gap-2.5"><OrgLogo className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Suivi de mon dossier</h1>
        <p className="text-slate-500 mt-1">Retrouvez votre inscription avec votre référence et votre email.</p>
        <form onSubmit={search} className="mt-6 bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="space-y-1.5"><Label>Référence</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="INS-..." required /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <Button type="submit" disabled={loading} className="w-full"><Search className="w-4 h-4 mr-2" />{loading ? 'Recherche…' : 'Consulter mon dossier'}</Button>
        </form>
        {error && <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
        {data && (() => {
          const remaining = (data.dossier.contract_amount || 0) - (data.dossier.amount_paid || 0);
          return (
          <div className="mt-6 bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-mono text-sm text-slate-500">{data.dossier.reference}</div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusColor(data.dossier.status)}`}>{statusLabel(data.dossier.status)}</span>
            </div>
            <div className="font-semibold text-slate-900 text-lg">{data.dossier.first_name} {data.dossier.last_name}</div>
            {data.stage && <div className="text-sm text-slate-600">{data.stage.subtype} · {formatDate(data.stage.start_date)} → {formatDate(data.stage.end_date)} · {data.stage.housing}</div>}
            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100">
              {[['Montant dû', formatEUR(data.dossier.contract_amount)], ['Encaissé', formatEUR(data.dossier.amount_paid)], ['Restant', formatEUR(remaining)]].map(([l, v]) => (
                <div key={l}><div className="text-xs text-slate-500">{l}</div><div className="font-semibold tabular-nums text-slate-900">{v}</div></div>
              ))}
            </div>
            <div className="text-xs text-slate-400">Dossier créé le {formatDate(data.dossier.created_date)}</div>
            {remaining > 0 && (
              <Button onClick={pay} disabled={paying} className="w-full">
                {paying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CreditCard className="w-4 h-4 mr-2" />}
                {paying ? 'Redirection…' : `Payer le solde en ligne (${formatEUR(remaining)})`}
              </Button>
            )}
          </div>
          );
        })()}
      </main>
    </div>
  );
}