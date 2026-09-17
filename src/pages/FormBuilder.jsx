import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Trash2, Pencil, ArrowUp, ArrowDown, Copy, ExternalLink } from 'lucide-react';

const FTYPES = ['text', 'longtext', 'email', 'tel', 'number', 'date', 'select', 'radio', 'checkbox', 'file', 'agreement'];
const TYPE_LABELS = { text: 'Texte court', longtext: 'Texte long', email: 'Email', tel: 'Téléphone', number: 'Nombre', date: 'Date', select: 'Liste déroulante', radio: 'Choix unique', checkbox: 'Choix multiple', file: 'Fichier', agreement: 'Acceptation (case à cocher)' };

export default function FormBuilder() {
  const { items, reload } = useCollection('InscriptionForm', {}, '-created_date', 100);
  const { toast } = useToast();
  const [editing, setEditing] = useState(null);

  const create = async () => {
    try {
      const f = await base44.entities.InscriptionForm.create({ title: 'Nouveau formulaire', is_active: false, is_default: false, fields: [] });
      reload();
      setEditing(f);
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const save = async (form) => {
    try { await base44.entities.InscriptionForm.update(editing.id, form); toast({ title: 'Enregistré' }); reload(); setEditing(null); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const setDefault = async (f) => {
    try { await base44.entities.InscriptionForm.updateMany({ is_default: true }, { $set: { is_default: false } }); await base44.entities.InscriptionForm.update(f.id, { is_default: true }); reload(); toast({ title: 'Formulaire par défaut' }); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const toggle = async (f) => { await base44.entities.InscriptionForm.update(f.id, { is_active: !f.is_active }); reload(); };
  const remove = async (f) => {
    if (!window.confirm(`Supprimer le formulaire « ${f.title} » ?`)) return;
    try { await base44.entities.InscriptionForm.delete(f.id); reload(); toast({ title: 'Formulaire supprimé' }); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const origin = window.location.origin;
  const copyLink = (url) => { navigator.clipboard?.writeText(url); toast({ title: 'Lien copé' }); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Formulaires d'inscription</h1><p className="text-slate-500 mt-1">Configurez les champs collectés publiquement.</p></div>
        <Button onClick={create}><Plus className="w-4 h-4 mr-2" />Nouveau formulaire</Button>
      </div>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
        <div className="text-sm font-semibold text-amber-900">Liens publics à partager</div>
        {[
          { label: 'Inscription en ligne', url: `${origin}/inscription` },
          { label: 'Suivi de dossier', url: `${origin}/inscription/suivi` },
        ].map((l) => (
          <div key={l.label} className="flex items-center gap-2 text-sm">
            <span className="text-slate-600 w-32 shrink-0">{l.label}</span>
            <code className="text-xs bg-white px-2 py-1 rounded border border-amber-200 flex-1 truncate">{l.url}</code>
            <button onClick={() => copyLink(l.url)} className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-100" title="Copier"><Copy className="w-4 h-4" /></button>
            <a href={l.url} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-100" title="Ouvrir"><ExternalLink className="w-4 h-4" /></a>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {items.map((f) => (
          <div key={f.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-900">{f.title} {f.is_default && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Par défaut</span>}</div>
              <div className="text-xs text-slate-500 mt-0.5">{(f.fields || []).length} champ(s) · {f.is_active ? 'Actif' : 'Inactif'}</div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(f)}><Pencil className="w-4 h-4" /></Button>
              {!f.is_default && <Button size="sm" variant="outline" onClick={() => setDefault(f)}>Défaut</Button>}
              <Button size="sm" variant="outline" onClick={() => toggle(f)}>{f.is_active ? 'Désactiver' : 'Activer'}</Button>
              <Button size="sm" variant="outline" onClick={() => remove(f)} className="text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></Button>
            </div>
          </div>
        ))}
        {items.length === 0 && <div className="text-center text-slate-400 py-10">Aucun formulaire.</div>}
      </div>
      {editing && <FormEditor form={editing} onClose={() => setEditing(null)} onSave={save} />}
    </div>
  );
}

function FormEditor({ form, onClose, onSave }) {
  const [f, setF] = useState({ ...form });
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const addField = () => set('fields', [...(f.fields || []), { id: `f${Date.now()}`, label: '', type: 'text', required: false, full_width: false, options: [] }]);
  const upd = (i, k, v) => set('fields', (f.fields || []).map((x, j) => j === i ? { ...x, [k]: v } : x));
  const del = (i) => set('fields', (f.fields || []).filter((_, j) => j !== i));
  const move = (i, dir) => {
    const arr = [...(f.fields || [])];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    set('fields', arr);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Éditer le formulaire</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label>Titre</Label><Input value={f.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Description</Label><Input value={f.description || ''} onChange={(e) => set('description', e.target.value)} /></div>
          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="flex items-center justify-between"><Label>Champs</Label><button onClick={addField} className="text-sm text-amber-600 font-medium hover:underline">+ Ajouter</button></div>
            {(f.fields || []).map((field, i) => (
              <div key={field.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex gap-2">
                  <Input placeholder="Libellé public" value={field.label} onChange={(e) => upd(i, 'label', e.target.value)} />
                  <select className="w-36 h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={field.type} onChange={(e) => upd(i, 'type', e.target.value)}>
                    {FTYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                  </select>
                  <div className="flex flex-col">
                    <button type="button" onClick={() => move(i, -1)} className="p-1 text-slate-400 hover:text-slate-700"><ArrowUp className="w-3 h-3" /></button>
                    <button type="button" onClick={() => move(i, 1)} className="p-1 text-slate-400 hover:text-slate-700"><ArrowDown className="w-3 h-3" /></button>
                  </div>
                  <button type="button" onClick={() => del(i)} className="p-2 text-red-600"><Trash2 className="w-4 h-4" /></button>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <label className="flex items-center gap-1"><input type="checkbox" checked={field.required} onChange={(e) => upd(i, 'required', e.target.checked)} />Obligatoire</label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={field.full_width} onChange={(e) => upd(i, 'full_width', e.target.checked)} />Pleine largeur</label>
                </div>
                {(field.type === 'select' || field.type === 'radio') && (
                  <Input placeholder="Options séparées par des virgules" value={(field.options || []).join(', ')} onChange={(e) => upd(i, 'options', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
                )}
                {field.type === 'agreement' && (
                  <Input placeholder="URL du document lié" value={field.agreement_url || ''} onChange={(e) => upd(i, 'agreement_url', e.target.value)} />
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>Afficher si</span>
                  <select className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs" value={field.condition?.field_id || ''} onChange={(e) => upd(i, 'condition', { ...field.condition, field_id: e.target.value, value: field.condition?.value || '' })}>
                    <option value="">toujours</option>
                    {(f.fields || []).filter((x, j) => j < i && ['select', 'radio', 'checkbox'].includes(x.type)).map((x) => <option key={x.id} value={x.id}>{x.label || 'Champ'}</option>)}
                  </select>
                  {field.condition?.field_id && (
                    <Input className="h-8 w-40 text-xs" placeholder="réponse attendue" value={field.condition?.value || ''} onChange={(e) => upd(i, 'condition', { ...field.condition, value: e.target.value })} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter><Button onClick={() => onSave(f)}>Enregistrer</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}