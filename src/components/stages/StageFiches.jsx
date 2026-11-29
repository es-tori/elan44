import InscriptionDates from '@/components/inscriptions/InscriptionDates';
import { isAdministrator as hasAdminAccess } from '@/lib/accessRoles';
import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Eye, FileText, Printer, Loader2, Pencil, Mail } from 'lucide-react';
import { statusColor, statusLabel } from '@/lib/format';
import { toast } from '@/components/ui/use-toast';
import { openFichePdf } from '@/lib/fichePdf';
import InscriptionFicheDialog from '@/components/inscriptions/InscriptionFicheDialog';
import FicheViewDialog from '@/components/inscriptions/FicheViewDialog';
import InscriptionEmailsDialog from '@/components/inscriptions/InscriptionEmailsDialog';

export default function StageFiches({ stageId, stageCode }) {
  const [items, setItems] = useState([]);
  const [canBulk, setCanBulk] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(null);
  const [viewId, setViewId] = useState(null);
  const [emailsId, setEmailsId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, me] = await Promise.all([
        base44.functions.invoke('stageFiches', { action: 'list', stage_id: stageId }),
        base44.auth.me().catch(() => null),
      ]);
      setItems(res?.data?.items || []);
      setCanBulk(!!res?.data?.can_bulk);
      setIsAdmin(hasAdminAccess(me));
    } catch (e) {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [stageId]);

  useEffect(() => { load(); }, [load]);

  const open = async (ids) => {
    setBusy(true);
    try {
      await openFichePdf(stageId, ids);
    } catch (e) {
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
        <div className="font-semibold text-slate-900">
          Fiches d'inscription{stageCode ? ` — ${stageCode}` : ''} ({items.length})
        </div>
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
              <div className="text-xs text-slate-500">{i.reference}</div>
              <InscriptionDates inscription={i} compact />
            </div>
            <span className={`hidden sm:inline px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
            <Button size="sm" variant="ghost" onClick={() => setEmailsId(i.id)} className="min-h-[44px]" title="Aperçu des emails">
              <Mail className="w-4 h-4" />
            </Button>
            {isAdmin && (
              <Button size="sm" variant="ghost" onClick={() => setEditId(i.id)} className="min-h-[44px]" title="Modifier la fiche">
                <Pencil className="w-4 h-4" />
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setViewId(i.id)} className="min-h-[44px]" title="Afficher la fiche en grand">
              <Eye className="w-4 h-4" /> Visualiser
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => open([i.id])} className="min-h-[44px]" title="Imprimer la fiche">
              <Printer className="w-4 h-4" /> Imprimer
            </Button>
          </div>
        ))}
        {items.length === 0 && <div className="px-5 py-8 text-center text-slate-400 text-sm">Aucune fiche pour ce stage.</div>}
      </div>

      <FicheViewDialog
        inscriptionId={viewId}
        onClose={() => setViewId(null)}
      />
      <InscriptionFicheDialog
        inscriptionId={editId}
        onClose={() => setEditId(null)}
        onSaved={load}
      />
      <InscriptionEmailsDialog
        inscriptionId={emailsId}
        onClose={() => setEmailsId(null)}
      />
    </div>
  );
}
