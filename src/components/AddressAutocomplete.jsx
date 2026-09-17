import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';

export default function AddressAutocomplete({ onSelect, placeholder, value, onChange }) {
  const controlled = value !== undefined;
  const [internalQ, setInternalQ] = useState('');
  const q = controlled ? value : internalQ;
  const setQ = (v) => { if (controlled) onChange?.(v); else setInternalQ(v); };

  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (q.length < 3) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=5`);
        const data = await res.json();
        setResults(data.features || []);
        setOpen(true);
      } catch (e) {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer.current);
  }, [q]);

  useEffect(() => {
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const choose = (f) => {
    const p = f.properties;
    const ctx = (p.context || '').split(',').map((s) => s.trim());
    const region = ctx[2] || ctx[1] || '';
    const address = p.name && p.name !== p.city ? p.name : p.label;
    onSelect?.({ address, postal_code: p.postcode || '', city: p.city || '', region });
    setQ(p.label);
    setOpen(false);
  };

  return (
    <div className="relative" ref={boxRef}>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder || 'Rechercher une adresse…'}
        autoComplete="off"
      />
      {loading && (
        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">…</div>
      )}
      {open && results.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
          {results.map((f, i) => (
            <button
              type="button"
              key={i}
              onClick={() => choose(f)}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-slate-50 border-b border-slate-100 last:border-0"
            >
              <div className="text-slate-900">{f.properties.label}</div>
              <div className="text-xs text-slate-400">{f.properties.context}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}