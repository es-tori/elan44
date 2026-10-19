import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort } from '@/lib/format';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import { Download } from 'lucide-react';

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

export default function Paiements() {
  const { items: attempts } = useCollection('PaymentAttempt', {}, '-created_date', 200);
  const { items: inscriptions } = useCollection('Inscription', {}, '-created_date', 200);
  const { items: stages } = useCollection('Stage', {}, '-created_date', 100);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');

  const activeIns = inscriptions.filter((i) => !i.deleted_at);
  const insById = Object.fromEntries(activeIns.map((i) => [i.id, i]));
  const stageLabel = (id) => stages.find((x) => x.id === id)?.code || '—';

  const validAttempts = attempts.filter((a) => insById[a.inscription_id]);
  const rows = validAttempts.map((a) => {
    const ins = insById[a.inscription_id];
    return {
      id: a.id, date: a.created_date, reference: ins?.reference || '—',
      stagiaire: ins ? `${ins.first_name} ${ins.last_name}` : '—',
      stage: ins ? stageLabel(ins.stage_id) : '—',
      mode: a.mode, amount: a.amount, status: a.status,
    };
  })
    .filter((r) => filter === 'all' || r.status === filter)
    .filter((r) => !q || r.reference.toLowerCase().includes(q.toLowerCase()) || r.stagiaire.toLowerCase().includes(q.toLowerCase()));

  const encaisse = validAttempts.filter((a) => a.status === 'succeeded').reduce((s, a) => s + (a.amount || 0), 0);
  const attente = validAttempts.filter((a) => ['created', 'pending', 'action_required'].includes(a.status)).reduce((s, a) => s + (a.amount || 0), 0);
  const echoue = validAttempts.filter((a) => ['failed', 'expired'].includes(a.status)).length;

  const exportData = (type) => {
    const headers = ['Date', 'Référence', 'Stagiaire', 'Stage', 'Mode', 'Montant', 'Statut'];
    const data = rows.map((r) => [formatDateShort(r.date), r.reference, r.stagiaire, r.stage, r.mode, r.amount, r.status]);
    if (type === 'csv') downloadCSV('paiements', [headers, ...data]);
    else downloadPDF('paiements', 'Suivi des paiements', headers, data);
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Paiements</h1><p className="text-slate-500 mt-1">Suivi des transactions et encaissements.</p></div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Encaissé', formatEUR(encaisse), 'text-green-700'], ['En attente', formatEUR(attente), 'text-amber-700'], ['Échecs', echoue, 'text-red-700'], ['Transactions', validAttempts.length, 'text-slate-900']].map(([l, v, t]) => (
          <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className={`text-xl font-semibold tabular-nums mt-1 ${t}`}>{v}</div>
          </div>
        ))}
      </div>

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
              <tr><th className="text-left font-medium px-5 py-2.5">Date</th><th className="text-left font-medium px-5 py-2.5">Référence</th><th className="text-left font-medium px-5 py-2.5">Stagiaire</th><th className="text-left font-medium px-5 py-2.5">Stage</th><th className="text-left font-medium px-5 py-2.5">Mode</th><th className="text-right font-medium px-5 py-2.5">Montant</th><th className="text-left font-medium px-5 py-2.5">Statut</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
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
              {rows.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">Aucune transaction.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {rows.map((r) => (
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
              <div><span className="text-slate-400">Mode</span> <span className="text-slate-600 capitalize">{r.mode}</span></div>
              <div><span className="text-slate-400">Montant</span> <span className="font-medium text-slate-900">{formatEUR(r.amount)}</span></div>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="text-center text-slate-400 py-10">Aucune transaction.</div>}
      </div>
    </div>
  );
}