import { inscriptionDateLabels } from '@/lib/inscriptionDates';

export default function InscriptionDates({ inscription, compact = false }) {
  const dates = inscriptionDateLabels(inscription);
  return <dl className={compact ? 'space-y-1 text-xs text-slate-600' : 'grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm'}>
    <div><dt className="font-medium text-slate-500">Pré-inscrit le</dt><dd className="tabular-nums">{dates.preregistered}</dd></div>
    <div><dt className="font-medium text-slate-500">Inscrit le</dt><dd className="tabular-nums">{dates.registered}</dd></div>
  </dl>;
}
