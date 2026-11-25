import { Plus, Trash2 } from 'lucide-react';
import MobileSelect from '@/components/ui/mobile-select';
import ConditionValueField from '@/components/forms/ConditionValueField';
import { SOURCES, OPERATORS, ACTION_TYPES, optionKey } from '@/lib/formConditions';

const LOGIC_OPTIONS = [
  { value: 'all', label: 'Toutes les conditions — ET' },
  { value: 'any', label: 'Au moins une condition — OU' },
];

export default function ConditionRuleCard({ rule, fields, paymentMethods, stages, onChange, onDelete }) {
  const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
  const actions = Array.isArray(rule.actions) ? rule.actions : [];
  const fieldOptions = fields.map((f) => ({ value: f.id, label: f.label || f.id }));

  const setCondition = (i, next) => onChange({ ...rule, conditions: conditions.map((c, j) => (j === i ? next : c)) });
  const setAction = (i, next) => onChange({ ...rule, actions: actions.map((a, j) => (j === i ? next : a)) });

  const addCondition = () => onChange({
    ...rule,
    conditions: [...conditions, { source: 'field', field_id: fields[0]?.id || '', operator: 'eq', value: '' }],
  });
  const addAction = () => onChange({
    ...rule,
    actions: [...actions, { type: 'visibility', mode: 'show', target_id: fields[0]?.id || '' }],
  });

  return (
    <div className="border border-slate-200 rounded-lg p-3 space-y-3 bg-slate-50/40">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Si</span>
        <MobileSelect
          value={rule.logic === 'any' ? 'any' : 'all'}
          onChange={(v) => onChange({ ...rule, logic: v })}
          className="h-8 w-64 text-xs"
          options={LOGIC_OPTIONS}
        />
        <button type="button" onClick={onDelete} className="ml-auto min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 rounded text-red-600 hover:bg-red-50" aria-label="Supprimer la règle">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2">
        {conditions.map((condition, i) => {
          const source = condition.source || 'field';
          return (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <MobileSelect
                value={source}
                onChange={(v) => setCondition(i, { source: v, field_id: v === 'field' ? (fields[0]?.id || '') : undefined, operator: condition.operator || 'eq', value: '' })}
                className="h-9 w-52 text-xs"
                options={SOURCES}
              />
              {source === 'field' && (
                <MobileSelect
                  value={condition.field_id || ''}
                  onChange={(v) => setCondition(i, { ...condition, field_id: v, value: '', values: undefined })}
                  className="h-9 w-56 text-xs"
                  options={[{ value: '', label: '— Question —' }, ...fieldOptions]}
                />
              )}
              <MobileSelect
                value={condition.operator || 'eq'}
                onChange={(v) => setCondition(i, { ...condition, operator: v })}
                className="h-9 w-48 text-xs"
                options={OPERATORS}
              />
              <ConditionValueField
                condition={condition}
                fields={fields}
                paymentMethods={paymentMethods}
                stages={stages}
                onChange={(next) => setCondition(i, next)}
              />
              <button type="button" onClick={() => onChange({ ...rule, conditions: conditions.filter((_, j) => j !== i) })} className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Retirer la condition">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
        <button type="button" onClick={addCondition} className="text-xs text-amber-600 font-medium hover:underline inline-flex items-center gap-1">
          <Plus className="w-3 h-3" /> Ajouter une condition
        </button>
      </div>

      <div className="border-t border-slate-200 pt-3 space-y-2">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Alors</span>
        {actions.map((action, i) => {
          const target = fields.find((f) => f.id === action.target_id);
          const keys = Array.isArray(action.option_keys) ? action.option_keys : [];
          return (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <MobileSelect
                value={`${action.type}:${action.mode}`}
                onChange={(v) => {
                  const [type, mode] = v.split(':');
                  setAction(i, { ...action, type, mode, option_keys: type === 'options' ? action.option_keys : undefined });
                }}
                className="h-9 w-56 text-xs"
                options={ACTION_TYPES}
              />
              <MobileSelect
                value={action.target_id || ''}
                onChange={(v) => setAction(i, { ...action, target_id: v, option_keys: undefined })}
                className="h-9 flex-1 min-w-[180px] text-xs"
                options={[{ value: '', label: '— Question cible —' }, ...fieldOptions]}
              />
              {action.type === 'options' && (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 w-full pl-1">
                  {(target?.options || []).length === 0 && <span className="text-xs text-slate-400">Cette question n'a pas d'options.</span>}
                  {(target?.options || []).map((o) => {
                    const key = optionKey(o);
                    return (
                      <label key={key} className="flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={keys.includes(key)}
                          onChange={(e) => setAction(i, { ...action, option_keys: e.target.checked ? [...keys, key] : keys.filter((k) => k !== key) })}
                        />
                        {o}
                      </label>
                    );
                  })}
                </div>
              )}
              <button type="button" onClick={() => onChange({ ...rule, actions: actions.filter((_, j) => j !== i) })} className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Retirer l'action">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
        <button type="button" onClick={addAction} className="text-xs text-amber-600 font-medium hover:underline inline-flex items-center gap-1">
          <Plus className="w-3 h-3" /> Ajouter une action
        </button>
      </div>
    </div>
  );
}