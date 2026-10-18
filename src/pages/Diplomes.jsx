import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { Plus, Trash2, FileText, Pencil } from 'lucide-react';

function raeStatus(date) {
  if (!date) return null;
  const d = new Date(date);
  const now = new Date();
  if (d < now) return { label: 'Expiré', color: 'bg-red-100 text-red-700' };
  const months = (d - now) / (1000 * 60 * 60 * 24 * 30);
  if (months <= 6) return { label: 'À renouveler', color: 'bg-amber-100 text-amber-700' };
  return { label: 'OK', color: 'bg-green-100 text-green-700' };
}

export default function Diplomes() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const { items: categories } = useCollection('DiplomeCategory', { is_active: true }, 'ordre', 100);
  const { items: diplomes, reload } = useCollection('ProfileDiplome', { profile_id: profile?.id }, '-created_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1).then((r) => setProfile(r[0] || null));
  }, [user]);

  const upload = async (file) => {
    const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
    return file_url;
  };

  const add = async (data) => {
    try { await base44.entities.ProfileDiplome.create({ ...data, profile_id: profile.id }); toast({ title: 'Diplôme ajouté' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const del = async (id) => { await base44.entities.ProfileDiplome.delete(id); reload(); };
  const [editDiplome, setEditDiplome] = useState(null);
  const edit = async (data) => {
    try { await base44.entities.ProfileDiplome.update(editDiplome.id, data); toast({ title: 'Diplôme modifié' }); setEditDiplome(null); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  if (!profile) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Mes diplômes</h1><p className="text-slate-500 mt-1">Justificatifs et renouvellement RAE.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Ajouter</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Nouveau diplôme</DialogTitle></DialogHeader><DiplomeForm categories={categories} onUpload={upload} onSubmit={add} /></DialogContent>
        </Dialog>
      </div>
      <Dialog open={!!editDiplome} onOpenChange={(o) => !o && setEditDiplome(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier le diplôme</DialogTitle></DialogHeader>
          {editDiplome && <DiplomeForm categories={categories} onUpload={upload} onSubmit={edit} initial={editDiplome} submitLabel="Enregistrer" />}
        </DialogContent>
      </Dialog>
      <div className="space-y-3">
        {diplomes.map((d) => {
          const cat = categories.find((c) => c.id === d.category_id);
          const rae = cat?.requires_rae ? raeStatus(d.rae_date) : null;
          return (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900">{cat ? cat.name : d.other_name || 'Autre'}</div>
                {cat?.requires_rae && d.rae_date && <div className="text-xs text-slate-500 mt-0.5">RAE : {formatDateShort(d.rae_date)}</div>}
                {d.justificatif_url && <a href={d.justificatif_url} target="_blank" rel="noreferrer" className="text-sm text-amber-600 hover:underline inline-flex items-center gap-1 mt-1"><FileText className="w-4 h-4" />Justificatif</a>}
              </div>
              <div className="flex items-center gap-2">
                {rae && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${rae.color}`}>{rae.label}</span>}
                <button onClick={() => setEditDiplome(d)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Modifier"><Pencil className="w-4 h-4" /></button>
                <button onClick={() => del(d.id)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          );
        })}
        {diplomes.length === 0 && <div className="text-center text-slate-400 py-10">Aucun diplôme.</div>}
      </div>
    </div>
  );
}

function DiplomeForm({ categories, onUpload, onSubmit, initial, submitLabel = 'Ajouter' }) {
  const [form, setForm] = useState(() => ({
    category_id: initial?.category_id || (initial?.other_name ? 'other' : ''),
    other_name: initial?.other_name || '',
    rae_date: initial?.rae_date || '',
    justificatif_url: initial?.justificatif_url || '',
  }));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const isOther = form.category_id === 'other';
  const cat = categories.find((c) => c.id === form.category_id);

  const submit = (e) => {
    e.preventDefault();
    if (!form.category_id) return;
    setSaving(true);
    onSubmit({ category_id: isOther ? null : form.category_id, other_name: isOther ? form.other_name : null, rae_date: cat?.requires_rae ? form.rae_date : null, justificatif_url: form.justificatif_url || null });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Catégorie</Label>
        <select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.category_id} onChange={(e) => set('category_id', e.target.value)} required>
          <option value="">—</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.requires_rae ? ' (RAE)' : ''}</option>)}
          <option value="other">Autre</option>
        </select>
      </div>
      {isOther && <div className="space-y-1.5"><Label>Nom du diplôme</Label><Input value={form.other_name} onChange={(e) => set('other_name', e.target.value)} required /></div>}
      {cat?.requires_rae && <div className="space-y-1.5"><Label>Date RAE</Label><Input type="date" value={form.rae_date} onChange={(e) => set('rae_date', e.target.value)} /></div>}
      <div className="space-y-1.5"><Label>Justificatif</Label>
        <Input type="file" accept="application/pdf,image/*" onChange={async (e) => { if (e.target.files[0]) { const url = await onUpload(e.target.files[0]); set('justificatif_url', url); } }} />
        {form.justificatif_url && <div className="text-xs text-green-600">Fichier chargé</div>}
      </div>
      <DialogFooter><Button type="submit" disabled={saving}>{submitLabel}</Button></DialogFooter>
    </form>
  );
}