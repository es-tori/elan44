import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { RotateCcw, Trash2 } from 'lucide-react';

export default function Corbeille() {
  const { items: stages, reload: r1 } = useCollection('Stage', {}, '-deleted_at', 200);
  const { items: lieux, reload: r2 } = useCollection('Lieu', {}, '-deleted_at', 200);
  const { items: f2f, reload: r3 } = useCollection('F2fSession', {}, '-deleted_at', 200);
  const { items: classeurs, reload: r4 } = useCollection('Classeur', {}, '-deleted_at', 200);
  const { items: inscriptions, reload: r5 } = useCollection('Inscription', {}, '-deleted_at', 200);
  const { toast } = useToast();

  const deletedStages = stages.filter((s) => s.deleted_at);
  const deletedLieux = lieux.filter((l) => l.deleted_at);
  const deletedF2f = f2f.filter((s) => s.deleted_at);
  const deletedClasseurs = classeurs.filter((c) => c.deleted_at);
  const deletedInscriptions = inscriptions.filter((i) => i.deleted_at);

  const restore = async (entity, id, reloadFn) => {
    try { if(entity==='Stage'){const r=await base44.functions.invoke('stageLifecycle',{action:'restore',stage_id:id,confirmed:true});if(r.data?.error)throw new Error(r.data.error);}else{await base44.entities[entity].update(id, { deleted_at: null });}reloadFn();toast({title:'Restauré',description:entity==='Stage'?'Le stage reste fermé aux inscriptions. Vous pouvez le rouvrir depuis sa fiche.':undefined}); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const purge = async (entity, id, reloadFn) => {
    try { await base44.entities[entity].delete(id); reloadFn(); toast({ title: 'Supprimé définitivement' }); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const daysLeft = (date) => {
    if (!date) return null;
    const purge = new Date(new Date(date).getTime() + 30 * 24 * 60 * 60 * 1000);
    return Math.max(0, Math.ceil((purge - new Date()) / (24 * 60 * 60 * 1000)));
  };

  const rows = [
    ...deletedStages.map((s) => ({ entity: 'Stage', id: s.id, label: s.code, date: s.deleted_at, r: r1 })),
    ...deletedLieux.map((l) => ({ entity: 'Lieu', id: l.id, label: l.name, date: l.deleted_at, r: r2 })),
    ...deletedF2f.map((s) => ({ entity: 'F2fSession', id: s.id, label: `F2F ${formatDateShort(s.session_date)}`, date: s.deleted_at, r: r3 })),
    ...deletedClasseurs.map((c) => ({ entity: 'Classeur', id: c.id, label: c.name, date: c.deleted_at, r: r4 })),
    ...deletedInscriptions.map((i) => ({ entity: 'Inscription', id: i.id, label: `${i.first_name} ${i.last_name} (${i.reference || ''})`, date: i.deleted_at, r: r5 })),
  ];

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Corbeille</h1><p className="text-slate-500 mt-1">Éléments supprimés (rétention 30 jours).</p></div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Élément</th><th className="text-left font-medium px-5 py-2.5">Catégorie</th><th className="text-left font-medium px-5 py-2.5">Supprimé le</th><th className="text-left font-medium px-5 py-2.5">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{r.label}</td>
                  <td className="px-5 py-3 text-slate-600">{r.entity}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">
                    <div>{formatDateShort(r.date)}</div>
                    {r.date && <div className="text-xs text-slate-400">Suppr. définitive dans {daysLeft(r.date)} j</div>}
                  </td>
                  <td className="px-5 py-3 flex gap-1">
                    <button onClick={() => restore(r.entity, r.id, r.r)} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Restaurer"><RotateCcw className="w-4 h-4" /></button>
                    <button onClick={() => purge(r.entity, r.id, r.r)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Supprimer définitivement"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-400">Corbeille vide.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}