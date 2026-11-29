import InscriptionDates from '@/components/inscriptions/InscriptionDates';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import OrgLogo from '@/components/OrgLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatEUR, formatDate, statusColor, statusLabel } from '@/lib/format';
import { Search, CreditCard, Loader2, AlertCircle, CheckCircle2, Clock, Download } from 'lucide-react';

export default function InscriptionSuivi() {
  const urlParams = new URLSearchParams(window.location.search);
  const [reference, setReference] = useState(urlParams.get('ref') || '');
  const [accessToken, setAccessToken] = useState(
    urlParams.get('t') || (urlParams.get('ref') ? window.localStorage.getItem(`elan_suivi_${urlParams.get('ref')}`) || '' : ''),
  );
  const [email, setEmail] = useState('');
  const [data, setData] = useState(null);
  const [payStatus, setPayStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [linkSent, setLinkSent] = useState(false);

  const requestLink = async () => {
    setLoading(true); setError(''); setLinkSent(false);
    try {
      await base44.functions.invoke('publicInscription', { action: 'request_access_link', reference, email });
      setLinkSent(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Envoi indisponible. Réessayez plus tard.');
    } finally { setLoading(false); }
  };

  const downloadInvoice = async () => {
    if (!data) return;
    setDownloading(true); setError('');
    try {
      const res = await base44.functions.invoke('invoiceDownload', {
        reference: data.dossier.reference,
        access_token: data.access_token,
      });
      const base64 = res.data?.base64;
      if (!base64) throw new Error('Facture indisponible');
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = res.data.filename || 'facture.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError('Facture indisponible pour le moment.');
    } finally { setDownloading(false); }
  };

  const pay = async () => {
    setPaying(true);
    try {
      const res = await base44.functions.invoke('stripePayment', {
        action: 'public_create_session',
        reference: data.dossier.reference,
        email,
        access_token: data.access_token,
      });
      if (res.data?.url) { window.location.href = res.data.url; return; }
      setError(res.data?.error || 'Paiement indisponible');
    } catch (err) {
      setError(err.response?.data?.error || 'Paiement indisponible');
    } finally { setPaying(false); }
  };

  const search = async (e) => {
    e.preventDefault();
    setLoading(true); setError(''); setData(null); setPayStatus(null);
    try {
      const res = await base44.functions.invoke('publicInscription', { action: 'lookup', reference, email, access_token: accessToken });
      if (res.data?.dossier) {
        setData(res.data);
        if (res.data.access_token) {
          setAccessToken(res.data.access_token);
          window.localStorage.setItem(`elan_suivi_${res.data.dossier.reference}`, res.data.access_token);
        }
        try {
          const payRes = await base44.functions.invoke('stripePayment', { action: 'public_status', reference, email, access_token: res.data.access_token });
          setPayStatus(payRes.data);
        } catch (e) { /* ignore */ }
      } else setError(res.data?.error || 'Dossier introuvable');
    } catch (err) {
      setError(err.response?.data?.error || 'Dossier introuvable');
    } finally { setLoading(false); }
  };

  const plan = payStatus?.installment_plan;
  const remaining = data ? (data.dossier.contract_amount || 0) - (data.dossier.amount_paid || 0) : 0;
  const isPaid = data ? (data.dossier.contract_amount || 0) > 0 && remaining <= 0.005 : false;

  return (
    <div className="palette-light min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <Link to="/" className="flex items-center gap-2.5"><OrgLogo className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Suivi de mon dossier</h1>
        <p className="text-slate-500 mt-1">Consultez votre inscription avec votre lien personnel, votre référence et votre email.</p>
        <form onSubmit={search} className="mt-6 bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="space-y-1.5"><Label>Référence</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="INS-..." required /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <Button type="submit" disabled={loading} className="w-full"><Search className="w-4 h-4 mr-2" />{loading ? 'Recherche…' : 'Consulter mon dossier'}</Button>
          <Button type="button" variant="outline" disabled={loading || !reference || !email} onClick={requestLink} className="w-full">Recevoir mon lien de suivi par email</Button>
        </form>
        {linkSent && <div role="status" className="mt-4 p-4 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">Si ces informations correspondent à un dossier, un lien personnel sera envoyé à l'adresse enregistrée.</div>}
        {error && <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
        {data && (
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
            <InscriptionDates inscription={data.dossier} />

            {plan && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {plan.status === 'completed' ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : plan.status === 'action_required' ? <AlertCircle className="w-4 h-4 text-amber-500" /> : <Clock className="w-4 h-4 text-slate-400" />}
                  Échéancier 3× {plan.status === 'completed' ? 'terminé' : plan.status === 'action_required' ? 'authentification requise' : plan.status === 'failed' ? 'échec' : 'en cours'}
                </div>
                <div className="space-y-1">
                  {plan.installment_amounts?.map((amt, i) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className={i < plan.installments_paid ? 'text-green-700' : 'text-slate-600'}>
                        Échéance {i + 1}/{plan.installment_count} — {formatDate(plan.installment_dates?.[i])}
                        {i === 0 ? ' (immédiate)' : ' (automatique)'}
                        {i < plan.installments_paid ? ' ✓' : ''}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">{formatEUR(amt)}</span>
                    </div>
                  ))}
                </div>
                {plan.status === 'action_required' && plan.next_action_url && (
                  <a href={plan.next_action_url} className="inline-block px-4 py-2 bg-amber-500 text-white rounded-lg text-sm font-medium hover:bg-amber-600">S'authentifier pour finaliser le paiement</a>
                )}
              </div>
            )}

            {remaining > 0 && !plan && (
              <Button onClick={pay} disabled={paying} className="w-full">
                {paying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CreditCard className="w-4 h-4 mr-2" />}
                {paying ? 'Redirection…' : `Payer le solde en ligne (${formatEUR(remaining)})`}
              </Button>
            )}
            {remaining > 0 && plan && plan.status === 'pending' && (
              <Button onClick={pay} disabled={paying} className="w-full">
                {paying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CreditCard className="w-4 h-4 mr-2" />}
                {paying ? 'Redirection…' : `Payer la 1ère échéance (${formatEUR(plan.installment_amounts?.[0] || 0)})`}
              </Button>
            )}
            {isPaid && (
              <Button variant="outline" onClick={downloadInvoice} disabled={downloading} className="w-full">
                {downloading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
                {downloading ? 'Préparation…' : 'Télécharger ma facture acquittée'}
              </Button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}