import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FileText, Printer, Loader2 } from 'lucide-react';
import { formatDate, statusColor, statusLabel } from '@/lib/format';
import { toast } from '@/components/ui/use-toast';

function pdfBlobUrl(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}

export default function StageFiches({ stageId }) {
  const [items, setItems] = useState([]);
  const [canBulk, setCanBulk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    base44.functions.invoke('stageFiches', { action: 'list', stage_id: stageId })
      .then((r) => { setItems(r?.data?.items || []); setCanBulk(!!r?.data?.can_bulk); })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [stageId]);

  const open = async (ids) => {
    // Fenêtre ouverte tout de suite : sinon le navigateur bloque la fenêtre après l'attente.
    const win = window.open('', '_blank');
    setBusy(true);
    try {
      const r = await base44.functions.invoke('stageFiches', { action: 'pdf', stage_id: stageId, inscription_ids: ids });
      const url = pdfBlobUrl(r.data.base64);
      if (win) win.location.href = url; else window.location.href = url;
    } catch (e) {
      if (win) win.close();
      toast({ title: 'Impression impossible', description: e?.response?.data?.error || 'Réessayez dans un instant.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allSelected = items.length > 0 && selected.size === items.length;

  if (loading) return <div className="text-slate-400 text-sm">Chargement…</div>;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-100">
        <div className="font-semibold text-slate-900">Fiches d'inscription ({items.length})</div>
        {canBulk && items.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy || selected.size === 0} onClick={() => open([...selected])}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Imprimer la sélection ({selected.size})
            </Button>
            <Button size="sm" disabled={busy} onClick={() => open(items.map((i) => i.id))}>
              <Printer className="w-4 h-4" /> Tout imprimer
            </Button>
          </div>
        )}
      </div>
      <div className="divide-y divide-slate-100">
        {canBulk && items.length > 0 && (
          <label className="flex items-center gap-3 px-5 py-2.5 text-xs text-slate-500 bg-slate-50 cursor-pointer">
            <Checkbox checked={allSelected} onCheckedChange={(c) => setSelected(c ? new Set(items.map((i) => i.id)) : new Set())} />
            Tout sélectionner
          </label>
        )}
        {items.map((i) => (
          <div key={i.id} className="flex items-center gap-3 px-5 py-3">
            {canBulk && <Checkbox checked={selected.has(i.id)} onCheckedChange={() => toggle(i.id)} aria-label={`Sélectionner ${i.first_name} ${i.last_name}`} />}
            <FileText className="w-4 h-4 text-amber-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-900 truncate">{i.first_name} {i.last_name}</div>
              <div className="text-xs text-slate-500">{i.reference} · inscrit le {formatDate(i.created_date)}</div>
            </div>
            <span className={`hidden sm:inline px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => open([i.id])} className="min-h-[44px]">
              <Printer className="w-4 h-4" /> {canBulk ? 'Imprimer' : 'Voir la fiche'}
            </Button>
          </div>
        ))}
        {items.length === 0 && <div className="px-5 py-8 text-center text-slate-400 text-sm">Aucune fiche pour ce stage.</div>}
      </div>
    </div>
  );
}