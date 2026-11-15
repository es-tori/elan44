import { useMemo, useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { effectiveFraisStatus } from '@/lib/fraisStatus';
import FraisValidationRow from '@/components/frais/FraisValidationRow';
import { formatEUR } from '@/lib/format';

const FILTERS = [
  ['a_verifier', 'À vérifier'],
  ['remplacement_demande', 'Nouveau justificatif demandé'],
  ['valide', 'Validé'],
  ['all', 'Tous'],
];

export default function FraisValidation() {
  const { items: fraisList, reload } = useCollection('StageFrais', {}, '-created_date', 300);
  const { items: stages } = useCollection('Stage', {}, '-start_date', 200);
  const { items: profiles } = useCollection('Profile', {}, '-created_date', 200);
  const [filter, setFilter] = useState('a_verifier');

  const stageById = useMemo(() => Object.fromEntries(stages.map((s) => [s.id, s])), [stages]);
  const profileById = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, p])), [profiles]);

  const withStatus = fraisList.map((f) => ({ frais: f, status: effectiveFraisStatus(f) }));
  const counts = {
    a_verifier: withStatus.filter((x) => x.status === 'a_verifier').length,
    remplacement_demande: withStatus.filter((x) => x.status === 'remplacement_demande').length,
    valide: withStatus.filter((x) => x.status === 'valide').length,
  };
  const rows = withStatus
    .filter((x) => filter === 'all' || x.status === filter)
    .sort((a, b) => String(b.frais.ticket_date || '').localeCompare(String(a.frais.ticket_date || '')));

  const total = rows.reduce((s, x) => s + (x.frais.amount || 0), 0);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Justificatifs de frais</h2>
        <p className="text-sm text-slate-500 mt-1">Contrôlez les justificatifs déposés par les formateurs, puis validez ou demandez une nouvelle version.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${filter === key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}
          >
            {label}{key !== 'all' ? ` (${counts[key]})` : ` (${withStatus.length})`}
          </button>
        ))}
        <span className="ml-auto text-sm text-slate-500">Total affiché : <span className="font-medium text-slate-900 tabular-nums">{formatEUR(total)}</span></span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {rows.map(({ frais }) => {
          const profile = profileById[frais.profile_id];
          const memberName = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Formateur inconnu';
          const stage = stageById[frais.stage_id];
          return (
            <FraisValidationRow
              key={frais.id}
              frais={frais}
              memberName={memberName || 'Formateur inconnu'}
              stageLabel={stage?.code || '—'}
              onChanged={reload}
            />
          );
        })}
        {rows.length === 0 && <div className="px-5 py-10 text-center text-slate-400">Aucun frais dans cette catégorie.</div>}
      </div>
    </div>
  );
}