import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Pencil, Trash2, Archive, RotateCcw } from 'lucide-react';

export default function DiplomeCategoryManager() {
  const { items: categories, reload } = useCollection('DiplomeCategory', {}, 'ordre', 100);
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameCat, setRenameCat] = useState(null);
  const [renameName, setRenameName] = useState('');
  const [deleteCat, setDeleteCat] = useState(null);
  const [checking, setChecking] = useState(null);

  const create = async (data) => {
    try {
      await base44.entities.DiplomeCategory.create(data);
      toast({ title: 'Catégorie créée' });
      setCreateOpen(false);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const rename = async () => {
    if (!renameName.trim()) return;
    try {
      await base44.entities.DiplomeCategory.update(renameCat.id, { name: renameName.trim() });
      toast({ title: 'Catégorie renommée' });
      setRenameCat(null);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const requestDelete = async (cat) => {
    setChecking(cat.id);
    try {
      const res = await base44.entities.ProfileDiplome.filter({ category_id: cat.id }, '-created_date', 1);
      const inUse = Array.isArray(res) ? res.length > 0 : !!(res && res.items && res.items.length);
      setDeleteCat({ cat, inUse });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setChecking(null);
    }
  };

  const confirmDelete = async () => {
    try {
      await base44.entities.DiplomeCategory.delete(deleteCat.cat.id);
      toast({ title: 'Catégorie supprimée' });
      setDeleteCat(null);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const archive = async (cat) => {
    try {
      await base44.entities.DiplomeCategory.update(cat.id, { is_active: false });
      toast({ title: 'Catégorie archivée' });
      setDeleteCat(null);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const reactivate = async (cat) => {
    try {
      await base44.entities.DiplomeCategory.update(cat.id, { is_active: true });
      toast({ title: 'Catégorie réactivée' });
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const active = categories.filter((c) => c.is_active);
  const archived = categories.filter((c) => !c.is_active);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Catégories de diplômes</h2>
          <p className="text-xs text-slate-500 mt-0.5">Gérez les catégories proposées dans les formulaires de diplôme.</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="w-4 h-4 mr-1" />Ajouter</Button>
      </div>
      <div className="divide-y divide-slate-100">
        {active.map((c) => (
          <div key={c.id} className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-slate-900 truncate">{c.name}</span>
              {c.requires_rae && <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">RAE</span>}
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Active</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={() => { setRenameCat(c); setRenameName(c.name); }} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Renommer"><Pencil className="w-4 h-4" /></button>
              <button onClick={() => archive(c)} className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50" title="Archiver"><Archive className="w-4 h-4" /></button>
              <button onClick={() => requestDelete(c)} disabled={checking === c.id} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
        {archived.length > 0 && (
          <div className="px-5 py-2 bg-slate-50">
            <div className="text-xs uppercase text-slate-400 font-medium mb-1">Archivées</div>
            {archived.map((c) => (
              <div key={c.id} className="py-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-500 line-through truncate">{c.name}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-200 text-slate-600">Archivée</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={() => reactivate(c)} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Réactiver"><RotateCcw className="w-4 h-4" /></button>
                  <button onClick={() => requestDelete(c)} disabled={checking === c.id} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        {categories.length === 0 && <div className="px-5 py-8 text-center text-slate-400 text-sm">Aucune catégorie.</div>}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouvelle catégorie</DialogTitle></DialogHeader>
          <CreateForm onSubmit={create} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!renameCat} onOpenChange={(o) => !o && setRenameCat(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Renommer la catégorie</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nom</Label><Input value={renameName} onChange={(e) => setRenameName(e.target.value)} autoFocus /></div>
          </div>
          <DialogFooter><Button onClick={rename}>Renommer</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteCat} onOpenChange={(o) => !o && setDeleteCat(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{deleteCat?.inUse ? 'Catégorie utilisée' : 'Supprimer la catégorie'}</DialogTitle></DialogHeader>
          {deleteCat?.inUse ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">La catégorie « {deleteCat.cat.name} » est utilisée par des diplômes existants. La suppression est impossible pour préserver les données. Vous pouvez l'archiver : elle disparaîtra des formulaires mais les diplômes existants restent intacts.</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteCat(null)}>Annuler</Button>
                <Button onClick={() => archive(deleteCat.cat)}><Archive className="w-4 h-4 mr-1" />Archiver</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">Supprimer la catégorie « {deleteCat?.cat?.name} » ? Cette action est définitive.</p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDeleteCat(null)}>Annuler</Button>
                <Button variant="destructive" onClick={confirmDelete}>Supprimer</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateForm({ onSubmit }) {
  const [name, setName] = useState('');
  const [requiresRae, setRequiresRae] = useState(false);
  const [ordre, setOrdre] = useState(0);
  const [saving, setSaving] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    onSubmit({ name: name.trim(), requires_rae: requiresRae, ordre: Number(ordre) || 0, is_active: true });
    setSaving(false);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5"><Label>Nom</Label><Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></div>
      <div className="space-y-1.5"><Label>Ordre</Label><Input type="number" value={ordre} onChange={(e) => setOrdre(e.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={requiresRae} onChange={(e) => setRequiresRae(e.target.checked)} />
        Nécessite un renouvellement RAE
      </label>
      <DialogFooter><Button type="submit" disabled={saving}>Créer</Button></DialogFooter>
    </form>
  );
}