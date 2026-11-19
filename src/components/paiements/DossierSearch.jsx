import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useCollection } from '@/lib/useCollection';
import { formatEUR } from '@/lib/format';

const normalize = (v) => String(v || '').toLowerCase();

export default function DossierSearch({ selectedId, onSelect }) {
  const [q, setQ] = useState('');
  const { items, loading } = useCollection('Inscription', { deleted_at: { $exists: false } }, '-created_date', 1000);

  const results = useMemo(() => {
    const needle = normalize(q).trim();
    const list = needle
      ? items.filter((i) =>
          normalize(i.reference).includes(needle) ||
          normalize(`${i.first_name} ${i.last_name}`).includes(needle) ||
          normalize(i.email).includes(needle)
        )
      : items;
    return list.slice(0, 8);
  }, [items, q]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Référence, nom ou e-mail du stagiaire…"
          className="pl-9"
        />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
        {loading && <div className="px-3 py-4 text-sm text-slate-400 text-center">Chargement…</div>}
        {!loading && results.length === 0 && <div className="px-3 py-4 text-sm text-slate-400 text-center">Aucun dossier trouvé.</div>}
        {results.map((i) => (
          <button
            key={i.id}
            type="button"
            onClick={() => onSelect(i)}
            className={`w-full text-left px-3 py-2.5 text-sm transition-colors ${selectedId === i.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'}`}
          >
            <div className="font-mono">{i.reference}</div>
            <div className={`text-xs ${selectedId === i.id ? 'text-slate-300' : 'text-slate-500'}`}>
              {i.first_name} {i.last_name} · {formatEUR(i.amount_paid)} réglés
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}