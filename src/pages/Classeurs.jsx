import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Folder, File } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';

const SUBTYPES = ['BAFA Formation Générale', 'BAFA Approfondissement', 'BAFA Qualification', 'BAFD Formation Générale', 'BAFD Perfectionnement'];

export default function Classeurs() {
  const [tab, setTab] = useState('templates');
  const { items, reload } = useCollection('Classeur', {}, '-created_date', 100);
  const { items: files } = useCollection('ClasseurFile', {}, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const list = items.filter((c) => tab === 'templates' ? c.is_template : !c.is_template);

  const create = async (data) => {
    try { await base44.entities.Classeur.create({ ...data, is_template: tab === 'templates' }); toast({ title: 'Classeur créé' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const upload = async (classeurId, file) => {
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.ClasseurFile.create({ classeur_id: classeurId, name: file.name, file_uri, mime: file.type, size: file.size });
      reload();
      toast({ title: 'Fichier ajouté' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Classeurs</h1><p className="text-slate-500 mt-1">Modèles et classeurs de stage.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Nouveau classeur</DialogTitle></DialogHeader><ClasseurForm isTemplate={tab === 'templates'} onCreate={create} /></DialogContent>
        </Dialog>
      </div>
      <div className="flex gap-2">
        {[['templates', 'Classeurs types'], ['stages', 'Classeurs de stage']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {list.map((c) => {
          const cFiles = files.filter((f) => f.classeur_id === c.id);
          return (
            <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-center gap-2"><Folder className="w-5 h-5 text-amber-500" /><div className="font-semibold text-slate-900">{c.name}</div></div>
              {c.description && <p className="text-sm text-slate-500 mt-1">{c.description}</p>}
              <div className="text-xs text-slate-400 mt-2">{cFiles.length} fichier(s) · {c.subtype || 'stage'}</div>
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
        })}
        {list.length === 0 && <div className="col-span-full text-center text-slate-400 py-10">Aucun classeur.</div>}
      </div>
    </div>
  );
}

function ClasseurForm({ isTemplate, onCreate }) {
  const [form, setForm] = useState({ name: '', description: '', subtype: SUBTYPES[0] });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (!form.name) return; onCreate(form); };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
      <div className="space-y-1.5"><Label>Description</Label><Input value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
      {isTemplate && <div className="space-y-1.5"><Label>Sous-type</Label>
        <select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.subtype} onChange={(e) => set('subtype', e.target.value)}>
          {SUBTYPES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>}
      <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
    </form>
  );
}