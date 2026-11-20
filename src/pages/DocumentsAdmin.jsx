import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { logAction } from '@/lib/audit';
import { Plus, FileText } from 'lucide-react';

export default function DocumentsAdmin({ embedded = false }) {
  const { items, reload } = useCollection('SignatureDocument', {}, '-created_date', 100);
  const { items: versions } = useCollection('SignatureDocumentVersion', {}, '-published_date', 100);
  const { items: signatures } = useCollection('DocumentSignature', {}, '-signed_at', 500);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const create = async (data) => {
    try {
      const doc = await base44.entities.SignatureDocument.create({ title: data.title, description: data.description, is_active: true, assignment_mode: 'all', current_version: 1 });
      await base44.entities.SignatureDocumentVersion.create({ document_id: doc.id, version_number: 1, file_uri: data.file_uri, file_name: data.file_name, published_date: new Date().toISOString() });
      await logAction('signature_doc.created', `doc:${doc.id}`);
      toast({ title: 'Document créé' });
      setOpen(false);
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const onFile = async (file, setKv) => {
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      setKv('file_uri', file_uri);
      setKv('file_name', file.name);
    } catch (e) { toast({ title: 'Upload échoué', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!embedded && (
          <div><h1 className="text-2xl font-semibold text-slate-900">Documents à signer</h1><p className="text-slate-500 mt-1">Créez et suivez les documents signés.</p></div>
        )}
        <div className="ml-auto">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau document</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Nouveau document à signer</DialogTitle></DialogHeader>
              <DocForm onCreate={create} onFile={onFile} />
            </DialogContent>
          </Dialog>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {items.map((d) => {
          const docVersions = versions.filter((v) => v.document_id === d.id);
          const signed = signatures.filter((s) => docVersions.some((v) => v.id === s.version_id)).length;
          return (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{d.title}</div>
                  {d.description && <p className="text-sm text-slate-500 mt-1">{d.description}</p>}
                  <div className="text-xs text-slate-400 mt-2">Version {d.current_version} · {docVersions.length} version(s)</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${d.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>{d.is_active ? 'Actif' : 'Inactif'}</span>
              </div>
              <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                <FileText className="w-4 h-4 text-slate-400" /> {signed} signature(s)
                {d.deadline && <span className="ml-auto text-xs text-slate-400">Échéance {formatDateShort(d.deadline)}</span>}
              </div>
            </div>
          );
        })}
        {items.length === 0 && <div className="col-span-full text-center text-slate-400 py-10">Aucun document.</div>}
      </div>
    </div>
  );
}

function DocForm({ onCreate, onFile }) {
  const [form, setForm] = useState({ title: '', description: '', file_uri: '', file_name: '' });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (!form.title || !form.file_uri) return; setSaving(true); onCreate(form); setSaving(false); };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Titre *</Label><Input value={form.title} onChange={(e) => set('title', e.target.value)} required /></div>
      <div className="space-y-1.5"><Label>Description</Label><Textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2} /></div>
      <div className="space-y-1.5"><Label>Fichier (PDF / image) *</Label>
        <Input type="file" accept="application/pdf,image/*" onChange={(e) => e.target.files[0] && onFile(e.target.files[0], set)} />
        {form.file_name && <div className="text-xs text-slate-500 mt-1">{form.file_name}</div>}
      </div>
      <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Création…' : 'Créer'}</Button></DialogFooter>
    </form>
  );
}