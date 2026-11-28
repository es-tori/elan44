import { useState, useEffect, useMemo } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Save, Plus, Trash2, Mail } from 'lucide-react';

const VARIABLES = ['first_name', 'last_name', 'reference', 'email', 'link', 'stage_code', 'stage_label', 'start_date', 'end_date'];

export default function EmailTemplates() {
  const { items: allItems, reload } = useCollection('EmailTemplate', {}, '-created_date', 100);
  // Les versions par type de stage se règlent depuis Paramètres > Emails automatiques.
  const items = useMemo(() => allItems.filter((t) => !t.subtype), [allItems]);
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (items.length > 0 && !selectedId) {
      setSelectedId(items[0].id);
      setDraft(items[0]);
    }
  }, [items.length]);

  useEffect(() => {
    const sel = items.find((t) => t.id === selectedId);
    if (sel) setDraft(sel);
  }, [selectedId, items]);

  const set = (k, v) => setDraft((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (!draft?.id) return;
    setSaving(true);
    try {
      await base44.entities.EmailTemplate.update(draft.id, {
        label: draft.label,
        key: draft.key,
        subject: draft.subject,
        html: draft.html,
        description: draft.description,
        is_active: draft.is_active !== false,
        available_variables: VARIABLES,
      });
      toast({ title: 'Modèle enregistré' });
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
    setSaving(false);
  };

  const createNew = async () => {
    try {
      const t = await base44.entities.EmailTemplate.create({
        key: `modele-${Date.now()}`,
        label: 'Nouveau modèle',
        subject: '',
        html: '',
        is_active: false,
        available_variables: VARIABLES,
      });
      reload();
      setSelectedId(t.id);
      setDraft(t);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`Supprimer le modèle « ${t.label} » ?`)) return;
    try {
      await base44.entities.EmailTemplate.delete(t.id);
      reload();
      setSelectedId(null);
      setDraft(null);
      toast({ title: 'Modèle supprimé' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const insertVar = (v) => {
    set('html', `${draft.html || ''}{{${v}}}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-1 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Modèles d'emails</h2>
          <button onClick={createNew} className="text-sm text-amber-600 font-medium hover:underline inline-flex items-center gap-1">
            <Plus className="w-4 h-4" />Nouveau
          </button>
        </div>
        <p className="text-xs text-slate-500">Les modèles <span className="font-mono">relance</span>, <span className="font-mono">validation</span> et <span className="font-mono">convocation</span> sont utilisés automatiquement par l'application.</p>
        {items.map((t) => (
          <button
            key={t.id}
            onClick={() => setSelectedId(t.id)}
            className={`w-full text-left p-3 rounded-lg border ${selectedId === t.id ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-900 text-sm">{t.label}</span>
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${t.is_active === false ? 'bg-slate-100 text-slate-400' : 'bg-green-100 text-green-700'}`}>
                {t.is_active === false ? 'inactif' : 'actif'}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-mono mt-0.5">{t.key}</div>
          </button>
        ))}
        {items.length === 0 && <div className="text-center text-slate-400 py-6 text-sm">Aucun modèle.</div>}
      </div>

      <div className="lg:col-span-2 space-y-4">
        {draft ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Modifier le modèle</h2>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => remove(draft)} className="text-red-600 border-red-200 hover:bg-red-50">
                  <Trash2 className="w-4 h-4 mr-1" />Supprimer
                </Button>
                <Button onClick={save} disabled={saving}>
                  <Save className="w-4 h-4 mr-1" />{saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Libellé</Label>
                <Input value={draft.label || ''} onChange={(e) => set('label', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Clé (identifiant technique)</Label>
                <Input value={draft.key || ''} onChange={(e) => set('key', e.target.value)} className="font-mono" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Sujet</Label>
              <Input value={draft.subject || ''} onChange={(e) => set('subject', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Corps (HTML)</Label>
              <textarea
                value={draft.html || ''}
                onChange={(e) => set('html', e.target.value)}
                rows={12}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Variables disponibles (cliquer pour insérer dans le corps)</Label>
              <div className="flex flex-wrap gap-1.5">
                {VARIABLES.map((v) => (
                  <button
                    key={v}
                    onClick={() => insertVar(v)}
                    className="text-xs px-2 py-1 rounded-md bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-700 font-mono"
                  >
                    {`{{${v}}}`}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={draft.is_active !== false} onChange={(e) => set('is_active', e.target.checked)} />
              Modèle actif (utilisé pour l'envoi automatique)
            </label>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-400">
            <Mail className="w-8 h-8 mx-auto mb-2 opacity-40" />
            Sélectionnez un modèle à modifier.
          </div>
        )}
      </div>
    </div>
  );
}