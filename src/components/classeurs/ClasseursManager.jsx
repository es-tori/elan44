import { useState, useEffect } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Folder, File } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';
import MobileSelect from '@/components/ui/mobile-select';

export default function ClasseursManager({ ownerType, owners }) {
  const isStage = ownerType === 'stage';
  const ownerField = isStage ? 'stage_id' : 'profile_id';
  const { items, reload } = useCollection('Classeur', {}, '-created_date', 200);
  const { items: files } = useCollection('ClasseurFile', {}, '-created_date', 500);
  const { toast } = useToast();
  const [ownerId, setOwnerId] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ownerId && owners.length) setOwnerId(owners[0].id);
  }, [owners, ownerId]);

  const owned = items.filter((c) => !c.is_template && c[ownerField] === ownerId);
  const templates = isStage ? items.filter((c) => c.is_template) : [];
  const currentOwner = owners.find((o) => o.id === ownerId);

  const upload = async (classeurId, file) => {
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.ClasseurFile.create({ classeur_id: classeurId, name: file.name, file_uri, mime: file.type, size: file.size });
      reload();
      toast({ title: 'Fichier ajouté' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const create = async (data) => {
    try {
      const payload = data.is_template ? { ...data } : { ...data, [ownerField]: ownerId };
      await base44.entities.Classeur.create(payload);
      toast({ title: 'Classeur créé' });
      setOpen(false);
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const renderCard = (c) => {
    const cFiles = files.filter((f) => f.classeur_id === c.id);
    return (
      <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-2"><Folder className="w-5 h-5 text-amber-500" /><div className="font-semibold text-slate-900">{c.name}</div></div>
        {c.description && <p className="text-sm text-slate-500 mt-1">{c.description}</p>}
        <div className="text-xs text-slate-400 mt-2">{cFiles.length} fichier(s){c.subtype ? ` · ${c.subtype}` : ''}</div>
        <div className="mt-3 space-y-1">
          {cFiles.map((f) => (
            <PrivateFileLink key={f.id} file_uri={f.file_uri} file_url={f.file_url} label={f.name} className="flex items-center gap-2 text-sm text-slate-600 hover:text-amber-600" icon={File} />
          ))}
        </div>
        <label className="mt-3 inline-block">
          <span className="text-sm text-amber-600 font-medium hover:underline cursor-pointer">+ Ajouter un fichier</span>
          <input type="file" className="hidden" onChange={(e) => e.target.files[0] && upload(c.id, e.target.files[0])} />
        </label>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5 min-w-[240px]">
          <Label className="text-slate-500">{isStage ? 'Stage' : 'Formateur / directeur'}</Label>
          <MobileSelect
            value={ownerId}
            onChange={setOwnerId}
            placeholder="Sélectionner…"
            className="h-10"
            options={owners.length ? owners.map((o) => ({ value: o.id, label: o.label })) : [{ value: '', label: 'Aucun' }]}
          />
        </div>
        <Button onClick={() => setOpen(true)} disabled={!ownerId && !isStage}><Plus className="w-4 h-4 mr-2" />Nouveau classeur</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {owned.map(renderCard)}
        {owned.length === 0 && (
          <div className="col-span-full text-center text-slate-400 py-8">
            {ownerId ? `Aucun classeur pour ce ${isStage ? 'stage' : 'formateur'}.` : 'Sélectionnez un élément pour voir ses classeurs.'}
          </div>
        )}
      </div>

      {isStage && templates.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Classeurs types</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{templates.map(renderCard)}</div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau classeur{currentOwner ? ` — ${currentOwner.label}` : ''}</DialogTitle></DialogHeader>
          <ClasseurForm isStage={isStage} onCreate={create} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ClasseurForm({ isStage, onCreate }) {
  const [form, setForm] = useState({ name: '', description: '', is_template: false });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (!form.name) return; onCreate(form); };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
      <div className="space-y-1.5"><Label>Description</Label><Input value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
      {isStage && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <Checkbox checked={form.is_template} onCheckedChange={(v) => set('is_template', !!v)} /> Classeur type (modèle réutilisable)
        </label>
      )}
      <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
    </form>
  );
}