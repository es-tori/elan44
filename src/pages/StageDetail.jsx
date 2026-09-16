import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { formatEUR, formatDate, statusColor, statusLabel } from '@/lib/format';
import { useCollection } from '@/lib/useCollection';
import { ArrowLeft, MapPin } from 'lucide-react';

export default function StageDetail() {
  const { id } = useParams();
  const [stage, setStage] = useState(null);
  const [loading, setLoading] = useState(true);
  const { items: inscriptions } = useCollection('Inscription', { stage_id: id }, '-created_date', 200);
  const { items: lieux } = useCollection('Lieu', {}, '-created_date', 100);

  useEffect(() => {
    base44.entities.Stage.get(id).then(setStage).catch(() => setStage(null)).finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="text-slate-400">Chargement…</div>;
  if (!stage) return (
    <div className="text-slate-500">
      Stage introuvable. <Link to="/stages" className="text-amber-600">Retour</Link>
    </div>
  );
  const lieu = lieux.find((l) => l.id === stage.lieu_id);

  return (
    <div className="space-y-6">
      <Link to="/stages" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Retour aux stages
      </Link>

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-mono text-sm text-slate-500">{stage.code}</div>
            <h1 className="text-2xl font-semibold text-slate-900 mt-1">{stage.subtype}</h1>
            <p className="text-slate-500 mt-1">{formatDate(stage.start_date)} → {formatDate(stage.end_date)} · {stage.housing}</p>
            {lieu && (
              <p className="text-slate-500 text-sm mt-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {lieu.name}, {lieu.region}
              </p>
            )}
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold tabular-nums text-slate-900">{formatEUR(stage.price)}</div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${stage.is_open ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
              {stage.is_open ? 'Ouvert' : 'Fermé'}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">
          Inscriptions ({inscriptions.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Stagiaire</th>
                <th className="text-left font-medium px-5 py-2.5">Email</th>
                <th className="text-left font-medium px-5 py-2.5">Paiement</th>
                <th className="text-left font-medium px-5 py-2.5">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inscriptions.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{i.first_name} {i.last_name}</td>
                  <td className="px-5 py-3 text-slate-600">{i.email}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</td>
                  <td className="px-5 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
                  </td>
                </tr>
              ))}
              {inscriptions.length === 0 && (
                <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-400">Aucune inscription.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}