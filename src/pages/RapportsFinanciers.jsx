import { useCollection } from '@/lib/useCollection';
import { usePaymentLedger } from '@/hooks/usePaymentLedger';
import { formatEUR } from '@/lib/format';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import { Download } from 'lucide-react';

export default function RapportsFinanciers() {
  const { items: stages } = useCollection('Stage', {}, '-start_date', 200);
  const { items: inscriptions } = useCollection('Inscription', {}, '-created_date', 500);
  const { items: frais } = useCollection('StageFrais', {}, '-created_date', 500);
  const { byStage } = usePaymentLedger('live');

  const activeIns = inscriptions.filter((i) => !i.deleted_at);
  const rows = stages.map((s) => {
    const ins = activeIns.filter((i) => i.stage_id === s.id);
    const ca = byStage[s.id] || 0;
    const du = ins.reduce((sum, i) => sum + Math.max(0, (i.contract_amount || 0) - (i.amount_paid || 0)), 0);
    const f = frais.filter((t) => t.stage_id === s.id).reduce((sum, t) => sum + (t.amount || 0), 0);
    return { id: s.id, code: s.code, subtype: s.subtype, ca, du, frais: f, net: ca - f, count: ins.length };
  }).filter((r) => r.ca > 0 || r.frais > 0 || r.count > 0);

  const totalCA = rows.reduce((s, r) => s + r.ca, 0);
  const totalFrais = rows.reduce((s, r) => s + r.frais, 0);
  const totalDu = rows.reduce((s, r) => s + r.du, 0);
  const totalNet = totalCA - totalFrais;

  const exportData = (type) => {
    const headers = ['Stage', 'Sous-type', 'Inscriptions', 'Encaissé (Stripe)', 'Reste dû', 'Frais', 'Net'];
    const data = rows.map((r) => [r.code, r.subtype, r.count, r.ca, r.du, r.frais, r.net]);
    if (type === 'csv') downloadCSV('rapports-financiers', [headers, ...data]);
    else downloadPDF('rapports-financiers', 'Suivi financier', headers, data);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Suivi financier</h1><p className="text-slate-500 mt-1">Chiffre d'affaires et notes de frais par session.</p></div>
        <div className="flex gap-2">
          <button onClick={() => exportData('csv')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
          <button onClick={() => exportData('pdf')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Encaissé (Stripe)', formatEUR(totalCA), 'text-green-700'], ['Reste à encaisser', formatEUR(totalDu), 'text-amber-700'], ['Notes de frais', formatEUR(totalFrais), 'text-red-700'], ['Résultat net', formatEUR(totalNet), 'text-slate-900']].map(([l, v, t]) => (
          <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className={`text-xl font-semibold tabular-nums mt-1 ${t}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Stage</th><th className="text-left font-medium px-5 py-2.5">Sous-type</th><th className="text-right font-medium px-5 py-2.5">Inscriptions</th><th className="text-right font-medium px-5 py-2.5">CA encaissé</th><th className="text-right font-medium px-5 py-2.5">Reste dû</th><th className="text-right font-medium px-5 py-2.5">Frais</th><th className="text-right font-medium px-5 py-2.5">Net</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono font-medium text-slate-900">{r.code}</td>
                  <td className="px-5 py-3 text-slate-600">{r.subtype}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-600">{r.count}</td>
                  <td className="px-5 py-3 text-right tabular-nums font-medium text-green-700">{formatEUR(r.ca)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-amber-700">{formatEUR(r.du)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-red-700">{formatEUR(r.frais)}</td>
                  <td className="px-5 py-3 text-right tabular-nums font-semibold text-slate-900">{formatEUR(r.net)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">Aucune donnée financière.</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td className="px-5 py-3" colSpan={3}>Totaux</td>
                  <td className="px-5 py-3 text-right tabular-nums text-green-700">{formatEUR(totalCA)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-amber-700">{formatEUR(totalDu)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-red-700">{formatEUR(totalFrais)}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatEUR(totalNet)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono font-medium text-slate-900">{r.code}</div>
                <div className="text-sm text-slate-500">{r.subtype}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Net</div>
                <div className="font-semibold tabular-nums text-slate-900">{formatEUR(r.net)}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-sm border-t border-slate-100 pt-2">
              <div><span className="text-slate-400">Inscriptions</span> <span className="text-slate-600">{r.count}</span></div>
              <div><span className="text-slate-400">CA</span> <span className="text-green-700 font-medium">{formatEUR(r.ca)}</span></div>
              <div><span className="text-slate-400">Reste dû</span> <span className="text-amber-700">{formatEUR(r.du)}</span></div>
              <div><span className="text-slate-400">Frais</span> <span className="text-red-700">{formatEUR(r.frais)}</span></div>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="text-center text-slate-400 py-10">Aucune donnée financière.</div>}
        {rows.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-slate-500 font-medium">CA encaissé</span> <span className="text-green-700 font-semibold tabular-nums">{formatEUR(totalCA)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500 font-medium">Reste à encaisser</span> <span className="text-amber-700 font-semibold tabular-nums">{formatEUR(totalDu)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500 font-medium">Notes de frais</span> <span className="text-red-700 font-semibold tabular-nums">{formatEUR(totalFrais)}</span></div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="text-slate-900 font-semibold">Résultat net</span> <span className="text-slate-900 font-semibold tabular-nums">{formatEUR(totalNet)}</span></div>
          </div>
        )}
      </div>
    </div>
  );
}