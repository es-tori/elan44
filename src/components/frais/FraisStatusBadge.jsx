import { FRAIS_STATUS, fraisStatusMeta } from '@/lib/fraisStatus';

export default function FraisStatusBadge({ frais }) {
  const meta = fraisStatusMeta(frais);
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${meta.className}`}>
      {meta.label}
    </span>
  );
}

export function HistoryList({ frais }) {
  const history = Array.isArray(frais?.history) ? [...frais.history].reverse() : [];
  if (history.length === 0) {
    return <p className="text-sm text-slate-400">Aucune action enregistrée.</p>;
  }
  const labels = {
    ajout: 'Ajout du justificatif',
    remplacement: 'Remplacement du justificatif',
    validation: 'Frais validé',
    refus: 'Frais refusé',
    demande_remplacement: 'Frais refusé',
  };
  return (
    <ol className="space-y-3">
      {history.map((h, i) => {
        const status = FRAIS_STATUS[h.status];
        return (
          <li key={`${h.at}-${i}`} className="border-l-2 border-slate-200 pl-3">
            <div className="text-sm font-medium text-slate-800">{labels[h.action] || h.action}</div>
            <div className="text-xs text-slate-500">
              {h.at ? new Date(h.at).toLocaleString('fr-FR') : '—'}
              {h.author_name ? ` · ${h.author_name}` : ''}
              {status ? ` · ${status.label}` : ''}
            </div>
            {h.comment ? <div className="text-sm text-slate-700 mt-1 bg-slate-50 rounded-md px-2 py-1.5">{h.comment}</div> : null}
            {h.file_name ? <div className="text-xs text-slate-400 mt-0.5">Fichier : {h.file_name}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}