import { Input } from '@/components/ui/input';
import MobileSelect from '@/components/ui/mobile-select';
import { OPERATORS_WITHOUT_VALUE } from '@/lib/formConditions';
import { STAGE_SUBTYPES } from '@/lib/stageSubtypes';

const REF_OPTIONS = [
  { value: 'today', label: "À la date du jour" },
  { value: 'stage_start', label: 'Au début de la session' },
];

export default function ConditionValueField({ condition, fields, paymentMethods, stages, onChange }) {
  const source = condition.source || 'field';
  const operator = condition.operator || 'eq';
  if (OPERATORS_WITHOUT_VALUE.includes(operator)) return null;

  const multiple = operator === 'in' || operator === 'all';
  const patch = (next) => onChange({ ...condition, ...next });

  if (source === 'payment_method') {
    return (
      <MobileSelect
        value={condition.value || ''}
        onChange={(v) => patch({ value: v })}
        className="h-9 flex-1 min-w-[180px]"
        options={[{ value: '', label: '— Choisir —' }, ...paymentMethods.map((m) => ({ value: m.key, label: m.label }))]}
      />
    );
  }

  if (source === 'formation') {
    return (
      <MobileSelect
        value={condition.value || ''}
        onChange={(v) => patch({ value: v })}
        className="h-9 flex-1 min-w-[180px]"
        options={[{ value: '', label: '— Choisir —' }, { value: 'BAFA', label: 'BAFA' }, { value: 'BAFD', label: 'BAFD' }]}
      />
    );
  }

  if (source === 'subtype') {
    const known = [...new Set([...STAGE_SUBTYPES, ...stages.map((s) => s.subtype).filter(Boolean)])];
    return (
      <MobileSelect
        value={condition.value || ''}
        onChange={(v) => patch({ value: v })}
        className="h-9 flex-1 min-w-[200px]"
        options={[{ value: '', label: '— Choisir —' }, ...known.map((s) => ({ value: s, label: s }))]}
      />
    );
  }

  if (source === 'stage') {
    return (
      <MobileSelect
        value={condition.value || ''}
        onChange={(v) => patch({ value: v })}
        className="h-9 flex-1 min-w-[220px]"
        options={[{ value: '', label: '— Choisir —' }, ...stages.map((s) => ({ value: s.id, label: `${s.code || s.id} — ${s.subtype || ''}` }))]}
      />
    );
  }

  if (source === 'age') {
    return (
      <div className="flex flex-wrap items-center gap-2 flex-1">
        <Input type="number" min={0} max={130} className="h-9 w-24" value={condition.value ?? ''} onChange={(e) => patch({ value: e.target.value })} />
        <span className="text-xs text-slate-500">ans, calculé</span>
        <MobileSelect
          value={REF_OPTIONS.some((o) => o.value === condition.ref) ? condition.ref : 'fixed'}
          onChange={(v) => patch({ ref: v === 'fixed' ? new Date().toISOString().slice(0, 10) : v })}
          className="h-9 w-52"
          options={[...REF_OPTIONS, { value: 'fixed', label: 'À une date précise' }]}
        />
        {!REF_OPTIONS.some((o) => o.value === condition.ref) && (
          <Input type="date" className="h-9 w-40" value={condition.ref || ''} onChange={(e) => patch({ ref: e.target.value })} />
        )}
      </div>
    );
  }

  if (source === 'birth_date') {
    return <Input type="date" className="h-9 w-44" value={condition.value || ''} onChange={(e) => patch({ value: e.target.value })} />;
  }

  const field = fields.find((f) => f.id === condition.field_id);
  const options = Array.isArray(field?.options) ? field.options : [];

  if (options.length) {
    if (multiple || field.type === 'checkbox') {
      const selected = Array.isArray(condition.values) ? condition.values : (condition.value ? [condition.value] : []);
      return (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 flex-1">
          {options.map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={selected.includes(o)}
                onChange={(e) => patch({ values: e.target.checked ? [...selected, o] : selected.filter((x) => x !== o) })}
              />
              {o}
            </label>
          ))}
        </div>
      );
    }
    return (
      <MobileSelect
        value={condition.value || ''}
        onChange={(v) => patch({ value: v })}
        className="h-9 flex-1 min-w-[180px]"
        options={[{ value: '', label: '— Choisir une réponse —' }, ...options.map((o) => ({ value: o, label: o }))]}
      />
    );
  }

  if (field?.type === 'number' || field?.type === 'date') {
    return (
      <Input
        type={field.type === 'date' ? 'date' : 'number'}
        className="h-9 w-44"
        value={condition.value ?? ''}
        onChange={(e) => patch({ value: e.target.value })}
      />
    );
  }

  return <Input className="h-9 flex-1 min-w-[160px]" placeholder="Valeur attendue" value={condition.value ?? ''} onChange={(e) => patch({ value: e.target.value })} />;
}