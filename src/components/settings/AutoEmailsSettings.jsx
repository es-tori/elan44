import { useMemo, useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { AUTO_EMAILS } from '@/lib/autoEmails';
import AutoEmailEditor from '@/components/settings/AutoEmailEditor';

export default function AutoEmailsSettings() {
  const { items, reload } = useCollection('EmailTemplate', {}, '-created_date', 100);
  const [activeKey, setActiveKey] = useState(AUTO_EMAILS[0].key);

  const byKey = useMemo(() => {
    const list = Array.isArray(items) ? items : (items?.items || []);
    const map = {};
    for (const t of list) if (t?.key && !map[t.key]) map[t.key] = t;
    return map;
  }, [items]);

  const entry = AUTO_EMAILS.find((e) => e.key === activeKey) || AUTO_EMAILS[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-1 space-y-2">
        <h2 className="font-semibold text-slate-900">Emails automatiques</h2>
        <p className="text-xs text-slate-500">
          Modifiez l'objet et le contenu des emails envoyés par Élan, sans toucher au code. Les variables entre
          accolades sont remplacées automatiquement à l'envoi.
        </p>
        {AUTO_EMAILS.map((e) => {
          const rec = byKey[e.key];
          const custom = rec && rec.is_active !== false;
          return (
            <button
              key={e.key}
              onClick={() => setActiveKey(e.key)}
              className={`w-full text-left p-3 rounded-lg border transition ${activeKey === e.key ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-900 text-sm">{e.label}</span>
                <span className={`shrink-0 text-[11px] px-1.5 py-0.5 rounded-full ${custom ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                  {custom ? 'personnalisé' : 'défaut'}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{e.key}</div>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-2">
        <AutoEmailEditor entry={entry} record={byKey[entry.key]} onSaved={reload} />
      </div>
    </div>
  );
}