import { useCollection } from '@/lib/useCollection';
import { formatDateShort } from '@/lib/format';

export default function AuditLogPage() {
  const { items } = useCollection('AuditLog', {}, '-created_date', 200);

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Journal de sécurité</h1><p className="text-slate-500 mt-1">Événements sensibles (append-only).</p></div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Date</th>
                <th className="text-left font-medium px-5 py-2.5">Acteur</th>
                <th className="text-left font-medium px-5 py-2.5">Action</th>
                <th className="text-left font-medium px-5 py-2.5">Ressource</th>
                <th className="text-left font-medium px-5 py-2.5">Résultat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(l.created_date)}</td>
                  <td className="px-5 py-3 text-slate-600">{l.actor_email || l.actor_id || '—'}</td>
                  <td className="px-5 py-3 font-mono text-slate-900">{l.action}</td>
                  <td className="px-5 py-3 text-slate-600 font-mono">{l.resource}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${l.result === 'ok' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{l.result}</span></td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">Aucun événement.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}