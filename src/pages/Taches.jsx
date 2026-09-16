import { useCollection } from '@/lib/useCollection';
import { formatDateShort } from '@/lib/format';

const STATUS_COLOR = { pending: 'bg-slate-100 text-slate-500', running: 'bg-amber-100 text-amber-700', succeeded: 'bg-green-100 text-green-700', failed: 'bg-red-100 text-red-700' };

export default function Taches() {
  const { items } = useCollection('BackgroundJob', {}, '-last_run', 100);

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Tâches & conservation</h1><p className="text-slate-500 mt-1">Tâches de fond et opérations planifiées.</p></div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Tâche</th><th className="text-left font-medium px-5 py-2.5">Ressource</th><th className="text-left font-medium px-5 py-2.5">État</th><th className="text-left font-medium px-5 py-2.5">Dernière exécution</th><th className="text-left font-medium px-5 py-2.5">Tentatives</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{j.name}</td>
                  <td className="px-5 py-3 text-slate-600 font-mono">{j.resource || '—'}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[j.status] || 'bg-slate-100 text-slate-500'}`}>{j.status}</span></td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(j.last_run)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{j.attempts || 0}</td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">Aucune tâche enregistrée.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}