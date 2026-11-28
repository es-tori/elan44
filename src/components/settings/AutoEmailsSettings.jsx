import { useMemo, useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { AUTO_EMAILS } from '@/lib/autoEmails';
import { STAGE_SUBTYPES } from '@/lib/stageSubtypes';
import AutoEmailEditor from '@/components/settings/AutoEmailEditor';

const variantKey = (key, subtype) => `${key}|${subtype || ''}`;

export default function AutoEmailsSettings() {
  const { items, reload } = useCollection('EmailTemplate', {}, '-created_date', 100);
  const [activeKey, setActiveKey] = useState(AUTO_EMAILS[0].key);
  const [subtype, setSubtype] = useState('');

  const byVariant = useMemo(() => {
    const list = Array.isArray(items) ? items : (items?.items || []);
    const map = {};
    for (const t of list) if (t?.key) map[variantKey(t.key, t.subtype)] = t;
    return map;
  }, [items]);

  const entry = AUTO_EMAILS.find((e) => e.key === activeKey) || AUTO_EMAILS[0];
  const record = byVariant[variantKey(entry.key, subtype)] || null;
  const common = byVariant[variantKey(entry.key, '')] || null;
  const customised = Object.keys(byVariant).some((k) => k.startsWith(`${entry.key}|`));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-1 space-y-2">
        <h2 className="font-semibold text-slate-900">Emails automatiques</h2>
        <p className="text-xs text-slate-500">
          Modifiez l'objet, le message et les documents joints de chaque email, sans toucher au code. Chaque email
          peut être décliné par type de stage.
        </p>
        {AUTO_EMAILS.map((e) => (
          <button
            key={e.key}
            onClick={() => setActiveKey(e.key)}
            className={`w-full text-left p-3 rounded-lg border transition ${activeKey === e.key ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-900 text-sm">{e.label}</span>
              <span className={`shrink-0 text-[11px] px-1.5 py-0.5 rounded-full ${customised ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                {customised ? 'personnalisé' : 'défaut'}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">{e.key}</div>
          </button>
        ))}
      </div>

      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
          <label className="text-sm font-medium text-slate-800" htmlFor="email-subtype">Type de stage</label>
          <select
            id="email-subtype"
            value={subtype}
            onChange={(e) => setSubtype(e.target.value)}
            className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
          >
            <option value="">Tous les types de stage (modèle commun)</option>
            {STAGE_SUBTYPES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            {subtype
              ? `Contenu et documents propres aux stages « ${subtype} ». À l'envoi, ce contenu remplace le modèle commun.`
              : 'Contenu utilisé pour tous les types de stage qui n\'ont pas leur propre version.'}
          </p>
        </div>

        <AutoEmailEditor
          entry={entry}
          record={record}
          fallback={common}
          subtype={subtype}
          onSaved={reload}
        />
      </div>
    </div>
  );
}