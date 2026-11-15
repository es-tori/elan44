import { useMemo, useState } from 'react';
import { formatEUR, formatDateShort } from '@/lib/format';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import { Download, AlertTriangle } from 'lucide-react';
import { usePaymentLedger } from '@/hooks/usePaymentLedger';
import { ANOMALY_LABEL } from '@/lib/paymentLedger';

const STATUS_COLOR = {
  succeeded: 'bg-green-100 text-green-700',
  pending: 'bg-amber-100 text-amber-700',
  created: 'bg-slate-100 text-slate-500',
  action_required: 'bg-blue-100 text-blue-700',
  failed: 'bg-red-100 text-red-700',
  expired: 'bg-slate-100 text-slate-500',
};
const STATUS_LABEL = {
  succeeded: 'Réussi', pending: 'En cours', created: 'Créé',
  action_required: 'Action requise', failed: 'Échoué', expired: 'Expiré',
};
const FILTERS = [['all', 'Tous'], ['succeeded', 'Réussis'], ['pending', 'En cours'], ['failed', 'Échoués']];
const MODES = [['live', 'Réel'], ['test', 'Test'], ['all', 'Tous environnements']];

export default function Paiements() {
  const [mode, setMode] = useState('live');
  const { rows, counted, anomalies, totals, dossiers, modes, anomalyTotals, loading } = usePaymentLedger(mode);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');

  const display = useMemo(
    () => counted.map((r) => ({
      id: r.attempt.id,
      date: r.attempt.created_date,
      reference: r.inscription?.reference || '—',
      stagiaire: r.inscription ? `${r.inscription.first_name} ${r.inscription.last_name}` : '—',
      stage: r.stage?.code || '—',
      mode: r.mode,
      amount: r.attempt.amount,
      status: r.attempt.status,
    })),
    [counted]
  );

  const rowsFiltered = display
    .filter((r) => filter === 'all' || (filter === 'failed' ? ['failed', 'expired'].includes(r.status) : filter === 'pending' ? ['created', 'pending', 'action_required'].includes(r.status) : r.status === filter))
    .filter((r) => !q || r.reference.toLowerCase().includes(q.toLowerCase()) || r.stagiaire.toLowerCase().includes(q.toLowerCase()));

  const exportData = (type) => {
    const headers = ['Date', 'Référence', 'Stagiaire', 'Stage', 'Environnement', 'Montant', 'Statut'];
    const data = rowsFiltered.map((r) => [formatDateShort(r.date), r.reference, r.stagiaire, r.stage, r.mode, r.amount, STATUS_LABEL[r.status] || r.status]);
    if (type === 'csv') downloadCSV('paiements', [headers, ...data]);
    else downloadPDF('paiements', 'Suivi des paiements', headers, data);
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Paiements</h1><p className="text-slate-500 mt-1">Suivi des transactions et encaissements.</p></div>

      <div className="flex flex-wrap items-center gap-2">
        {MODES.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setMode(key)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${mode === key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}
          >
            {label}{key === 'live' ? ` (${modes.live})` : key === 'test' ? ` (${modes.test})` : ` (${rows.length})`}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Encaissé', formatEUR(totals.encaisse), 'text-green-700'], ['En attente', formatEUR(totals.attente), 'text-amber-700'], ['Échecs', totals.echecs, 'text-red-700'], ['Transactions', totals.transactions, 'text-slate-900']].map(([l, v, t]) => (
          <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className={`text-xl font-semibold tabular-nums mt-1 ${t}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600 space-y-1">
        <div className="font-medium text-slate-900">Rapprochement avec les dossiers</div>
        <p>
          Encaissé Stripe (comptabilisé) : <span className="font-medium text-slate-900 tabular-nums">{formatEUR(totals.encaisse)}</span> ·
          Montant saisi sur les dossiers actifs : <span className="tabular-nums">{formatEUR(dossiers.montantSaisiActif)}</span>
          {dossiers.montantSaisiSupprime > 0 ? <> · Dossiers en corbeille : <span className="tabular-nums">{formatEUR(dossiers.montantSaisiSupprime)}</span></> : null}
        </p>
        <p className="text-xs text-slate-500">
          Un écart est normal si un paiement manuel a été saisi sur un dossier, si le montant saisi est plafonné au montant du contrat, ou si des enregistrements figurent dans les anomalies ci-dessous.
        </p>
      </div>

      {anomalies.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-amber-100 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-amber-800">
              <AlertTriangle className="w-4 h-4" /> {anomalies.length} enregistrement(s) à vérifier
            </div>
            <span className="text-sm text-amber-800 tabular-nums">Montant concerné : {formatEUR(anomalyTotals)}</span>
          </div>
          <ul className="divide-y divide-slate-100 text-sm">
            {anomalies.map((r) => (
              <li key={r.attempt.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-slate-900 font-medium">{ANOMALY_LABEL[r.anomaly]}</div>
                  <div className="text-xs text-slate-500">
                    {formatDateShort(r.attempt.created_date)} · {r.inscription?.reference || r.attempt.inscription_id?.slice(0, 8) || '—'} · {r.attempt.mode || 'live'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums text-slate-900">{formatEUR(r.attempt.amount)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[r.attempt.status] || 'bg-slate-100 text-slate-500'}`}>
                    {STATUS_LABEL[r.attempt.status] || r.attempt.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="px-5 py-2 text-xs text-slate-500 border-t border-slate-100">
            Ces enregistrements sont conservés, exclus des totaux et signalés uniquement pour vérification.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-lg text-sm font-medium ${filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher référence, stagiaire…" className="ml-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm w-full sm:w-64" />
        <button onClick={() => exportData('csv')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
        <button onClick={() => exportData('pdf')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Date</th><th className="text-left font-medium px-5 py-2.5">Référence</th><th className="text-left font-medium px-5 py-2.5">Stagiaire</th><th className="text-left font-medium px-5 py-2.5">Stage</th><th className="text-left font-medium px-5 py-2.5">Environnement</th><th className="text-right font-medium px-5 py-2.5">Montant</th><th className="text-left font-medium px-5 py-2.5">Statut</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rowsFiltered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(r.date)}</td>
                  <td className="px-5 py-3 font-mono text-slate-900">{r.reference}</td>
                  <td className="px-5 py-3 text-slate-700">{r.stagiaire}</td>
                  <td className="px-5 py-3 font-mono text-slate-600">{r.stage}</td>
                  <td className="px-5 py-3 text-slate-600 capitalize">{r.mode}</td>
                  <td className="px-5 py-3 text-right tabular-nums font-medium text-slate-900">{formatEUR(r.amount)}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[r.status] || 'bg-slate-100 text-slate-500'}`}>{STATUS_LABEL[r.status] || r.status}</span></td>
                </tr>
              ))}
              {rowsFiltered.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">{loading ? 'Chargement…' : 'Aucune transaction.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {rowsFiltered.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-slate-900 text-sm">{r.reference}</div>
                <div className="text-sm text-slate-500">{r.stagiaire}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[r.status] || 'bg-slate-100 text-slate-500'}`}>{STATUS_LABEL[r.status] || r.status}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-sm border-t border-slate-100 pt-2">
              <div><span className="text-slate-400">Date</span> <span className="text-slate-600">{formatDateShort(r.date)}</span></div>
              <div><span className="text-slate-400">Stage</span> <span className="font-mono text-slate-600">{r.stage}</span></div>
              <div><span className="text-slate-400">Env.</span> <span className="text-slate-600 capitalize">{r.mode}</span></div>
              <div><span className="text-slate-400">Montant</span> <span className="font-medium text-slate-900">{formatEUR(r.amount)}</span></div>
            </div>
          </div>
        ))}
        {rowsFiltered.length === 0 && <div className="text-center text-slate-400 py-10">{loading ? 'Chargement…' : 'Aucune transaction.'}</div>}
      </div>
    </div>
  );
}