import { AlertTriangle, Plus } from 'lucide-react';
import ConditionRuleCard from '@/components/forms/ConditionRuleCard';
import { findConditionCycle, newRuleId } from '@/lib/formConditions';

export default function ConditionRulesEditor({ fields, rules, paymentMethods = [], stages = [], onChange }) {
  const list = Array.isArray(rules) ? rules : [];
  const cycle = findConditionCycle({ fields, rules: list });
  const labelOf = (id) => fields.find((f) => f.id === id)?.label || id;

  const addRule = () => onChange([
    ...list,
    {
      id: newRuleId(),
      logic: 'all',
      conditions: [{ source: 'field', field_id: fields[0]?.id || '', operator: 'eq', value: '' }],
      actions: [{ type: 'visibility', mode: 'show', target_id: fields[0]?.id || '' }],
    },
  ]);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Règles conditionnelles</h2>
          <p className="text-xs text-slate-500 mt-1">
            Affichez, masquez ou rendez obligatoires des questions selon les réponses, le mode de règlement, la formation,
            le sous-type de session, la session choisie, la date de naissance ou l'âge.
          </p>
        </div>
        <button type="button" onClick={addRule} className="text-sm text-amber-600 font-medium hover:underline inline-flex items-center gap-1 shrink-0">
          <Plus className="w-4 h-4" /> Ajouter une règle
        </button>
      </div>

      {cycle && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Dépendance circulaire : {cycle.map(labelOf).join(' → ')}. Retirez l'une de ces conditions avant d'enregistrer.
          </span>
        </div>
      )}

      {list.length === 0 && (
        <p className="text-sm text-slate-400 py-3">Aucune règle. Les questions restent toutes affichées.</p>
      )}

      {list.map((rule, i) => (
        <ConditionRuleCard
          key={rule.id || i}
          rule={rule}
          fields={fields}
          paymentMethods={paymentMethods}
          stages={stages}
          onChange={(next) => onChange(list.map((r, j) => (j === i ? next : r)))}
          onDelete={() => onChange(list.filter((_, j) => j !== i))}
        />
      ))}
    </div>
  );
}