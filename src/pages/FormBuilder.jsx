import { PUBLIC_APP_ORIGIN } from '@/lib/publicAppOrigin';
import { useState, useEffect } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Trash2, ArrowUp, ArrowDown, Copy, ExternalLink, Save } from 'lucide-react';
import FormPreview from '@/components/FormPreview';
import EmailTemplates from '@/components/EmailTemplates';
import MobileSelect from '@/components/ui/mobile-select';
import ConditionRulesEditor from '@/components/forms/ConditionRulesEditor';
import { findConditionCycle, newRuleId } from '@/lib/formConditions';

const FTYPES = ['text', 'longtext', 'email', 'tel', 'number', 'date', 'select', 'radio', 'checkbox', 'file', 'signature', 'agreement'];
const TYPE_LABELS = { text: 'Texte court', longtext: 'Texte long', email: 'Email', tel: 'Téléphone', number: 'Nombre', date: 'Date', select: 'Liste déroulante', radio: 'Choix unique', checkbox: 'Choix multiple', file: 'Fichier', signature: 'Signature manuscrite', agreement: 'Acceptation (case à cocher)' };
const DEFAULT_ACCEPT = ['application/pdf', 'image/jpeg', 'image/png'];
const ACCEPT_OPTIONS = [
  { mime: 'application/pdf', label: 'PDF' },
  { mime: 'image/jpeg', label: 'JPEG' },
  { mime: 'image/png', label: 'PNG' },
];

export default function FormBuilder() {
  const { items, loading, error, reload } = useCollection('InscriptionForm', {}, '-created_date', 100);
  const { items: payMethods } = useCollection('PaymentMethod', {}, 'order', 50);
  const { items: allStages } = useCollection('Stage', {}, '-start_date', 100);
  const { toast } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState('edit');

  useEffect(() => {
    if (items.length > 0 && !form) {
      const def = items.find((f) => f.is_default) || items[0];
      const fields = (def.fields || []).map((f) => ({ ...f }));
      const rules = (Array.isArray(def.rules) ? def.rules : []).map((r) => ({ ...r }));
      // Les conditions historiques (une question, une valeur) sont reprises
      // comme règles : mêmes effets, un seul moteur ensuite.
      for (const field of fields) {
        const condition = field.condition;
        if (!condition?.field_id) continue;
        const covered = rules.some((r) => (r.actions || []).some((a) => a.target_id === field.id && a.type === 'visibility'));
        if (!covered) {
          const byPayment = condition.field_id === 'payment_method';
          rules.push({
            id: newRuleId(),
            logic: 'all',
            conditions: [{
              source: byPayment ? 'payment_method' : 'field',
              field_id: byPayment ? undefined : condition.field_id,
              operator: 'eq',
              value: condition.value || '',
            }],
            actions: [{ type: 'visibility', mode: 'show', target_id: field.id }],
          });
        }
        delete field.condition;
      }
      setForm({ ...def, fields, rules });
    }
  }, [items.length]);

  useEffect(() => {
    if (!loading && !error && items.length === 0 && !form) {
      (async () => {
        try {
          const f = await base44.entities.InscriptionForm.create({ title: "Formulaire d'inscription", is_active: true, is_default: true, fields: [] });
          reload();
          setForm({ ...f, fields: [] });
        } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
      })();
    }
  }, [items.length, loading, error]);

  const set = (k, v) => setForm((s) => ({ ...s, [k]: v }));
  const save = async () => {
    if (!form?.id) return;
    if (findConditionCycle(form)) {
      toast({ title: 'Conditions circulaires', description: "Deux questions dépendent l'une de l'autre. Corrigez les règles avant d'enregistrer.", variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await base44.entities.InscriptionForm.update(form.id, form);
      toast({ title: 'Formulaire enregistré' });
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
    setSaving(false);
  };
  const toggle = async () => {
    const next = !form.is_active;
    set('is_active', next);
    try { await base44.entities.InscriptionForm.update(form.id, { is_active: next }); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  // Identifiant stable : généré une seule fois à la création du champ.
  const addField = () => set('fields', [...(form.fields || []), { id: `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, label: '', type: 'text', required: false, full_width: false, options: [] }]);
  const upd = (i, k, v) => set('fields', (form.fields || []).map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  // Le passage au type « Fichier » pose des limites explicites par défaut :
  // dépôt simple, 1 fichier, 5 Mo, PDF / JPEG / PNG.
  const setType = (i, type) => set('fields', (form.fields || []).map((x, j) => {
    if (j !== i) return x;
    const next = { ...x, type };
    if (type === 'file') {
      next.file_multiple = x.file_multiple ?? false;
      next.file_max_files = x.file_max_files ?? 1;
      next.file_max_size_mb = x.file_max_size_mb ?? 5;
      next.file_accept = Array.isArray(x.file_accept) && x.file_accept.length ? x.file_accept : [...DEFAULT_ACCEPT];
    }
    return next;
  }));
  const del = (i) => set('fields', (form.fields || []).filter((_, j) => j !== i));
  const move = (i, dir) => {
    const arr = [...(form.fields || [])];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    set('fields', arr);
  };

  const origin = PUBLIC_APP_ORIGIN;
  const copyLink = (url) => { navigator.clipboard?.writeText(url); toast({ title: 'Lien copé' }); };

  if (!form) return <div className="text-center text-slate-400 py-20">Chargement du formulaire…</div>;
  const fields = form.fields || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Formulaire d'inscription</h1>
          <p className="text-slate-500 mt-1">Configurez les informations collectées lors de l'inscription en ligne.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 overflow-hidden">
            <button type="button" onClick={() => setView('edit')} className={`px-3 py-1.5 text-sm font-medium ${view === 'edit' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Édition</button>
            <button type="button" onClick={() => setView('preview')} className={`px-3 py-1.5 text-sm font-medium ${view === 'preview' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Aperçu</button>
            <button type="button" onClick={() => setView('emails')} className={`px-3 py-1.5 text-sm font-medium ${view === 'emails' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>Emails</button>
          </div>
          <Button variant="outline" onClick={toggle}>{form.is_active ? 'Désactiver' : 'Activer'}</Button>
          <Button onClick={save} disabled={saving}><Save className="w-4 h-4 mr-2" />{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
        </div>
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
            <button onClick={() => copyLink(l.url)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-700 hover:bg-amber-100" title="Copier" aria-label="Copier le lien"><Copy className="w-4 h-4" /></button>
            <a href={l.url} target="_blank" rel="noreferrer" className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-700 hover:bg-amber-100" title="Ouvrir" aria-label="Ouvrir le lien"><ExternalLink className="w-4 h-4" /></a>
          </div>
        ))}
        <div className="pt-3 border-t border-amber-200 space-y-2">
          <div className="text-sm font-semibold text-amber-900">Intégration WordPress (iframe)</div>
          <p className="text-xs text-amber-700">Collez ce code dans un bloc « HTML personnalisé » de votre site WordPress. Il utilise l’adresse publiée d’Élan, qui n’expire pas comme les liens d’aperçu.</p>
          <div className="flex items-start gap-2">
            <pre className="text-xs bg-white px-3 py-2 rounded border border-amber-200 flex-1 overflow-x-auto whitespace-pre-wrap break-all">{`<iframe src="${origin}/inscription" style="width:100%;height:850px;border:0;" title="Inscription OFAC"></iframe>`}</pre>
            <button onClick={() => { navigator.clipboard?.writeText(`<iframe src="${origin}/inscription" style="width:100%;height:850px;border:0;" title="Inscription OFAC"></iframe>`); toast({ title: "Code d'intégration copié" }); }} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-700 hover:bg-amber-100 shrink-0" title="Copier" aria-label="Copier le code d'intégration"><Copy className="w-4 h-4" /></button>
          </div>
          <p className="text-xs text-amber-700">Si un ancien code affiche « Preview Session Expired », remplacez-le entièrement par celui-ci sur votre site.</p>
        </div>
      </div>

      <div className={`bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 ${view === 'edit' ? '' : 'hidden'}`}>
        <h2 className="font-semibold text-slate-900">Paramètres du formulaire</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label>Titre affiché aux stagiaires</Label><Input value={form.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Description</Label><Input value={form.description || ''} onChange={(e) => set('description', e.target.value)} placeholder="Texte d'aide affiché en haut du formulaire" /></div>
        </div>
      </div>

      <div className={`bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3 ${view === 'edit' ? '' : 'hidden'}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Champs collectés</h2>
          <button onClick={addField} className="text-sm text-amber-600 font-medium hover:underline">+ Ajouter un champ</button>
        </div>
        <p className="text-xs text-slate-500">Prénom, Nom, Email, Téléphone, Date de naissance et Message sont toujours inclus. Ajoutez ici vos champs supplémentaires avec options de réponse et conditions d'affichage.</p>
        {fields.map((field, i) => (
          <div key={field.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex gap-2">
              <Input placeholder="Libellé du champ" value={field.label} onChange={(e) => upd(i, 'label', e.target.value)} />
              <MobileSelect value={field.type} onChange={(v) => setType(i, v)} className="w-40 h-9"
                options={FTYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))} />
              <div className="flex flex-col">
                <button type="button" onClick={() => move(i, -1)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1 text-slate-400 hover:text-slate-700" aria-label="Monter"><ArrowUp className="w-3 h-3" /></button>
                <button type="button" onClick={() => move(i, 1)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1 text-slate-400 hover:text-slate-700" aria-label="Descendre"><ArrowDown className="w-3 h-3" /></button>
              </div>
              <button type="button" onClick={() => del(i)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-red-600 hover:bg-red-50 rounded" aria-label="Supprimer le champ"><Trash2 className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <label className="flex items-center gap-1"><input type="checkbox" checked={field.required} onChange={(e) => upd(i, 'required', e.target.checked)} />Obligatoire</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={field.full_width} onChange={(e) => upd(i, 'full_width', e.target.checked)} />Pleine largeur</label>
            </div>
            {(field.type === 'select' || field.type === 'radio' || field.type === 'checkbox') && (
              <Input placeholder="Options de réponse séparées par des virgules" value={(field.options || []).join(', ')} onChange={(e) => upd(i, 'options', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
            )}
            {field.type === 'agreement' && (
              <Input placeholder="URL du document lié (CG, règlement…)" value={field.agreement_url || ''} onChange={(e) => upd(i, 'agreement_url', e.target.value)} />
            )}
            {field.type === 'file' && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Dépôt</Label>
                    <MobileSelect value={field.file_multiple ? 'multiple' : 'single'} onChange={(v) => upd(i, 'file_multiple', v === 'multiple')} className="h-9"
                      options={[{ value: 'single', label: 'Fichier unique' }, { value: 'multiple', label: 'Fichiers multiples' }]} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Taille max par fichier (Mo)</Label>
                    <Input type="number" min={1} max={20} className="h-9" value={field.file_max_size_mb ?? 5}
                      onChange={(e) => upd(i, 'file_max_size_mb', Math.min(Math.max(Number(e.target.value) || 1, 1), 20))} />
                  </div>
                  {field.file_multiple && (
                    <div className="space-y-1">
                      <Label className="text-xs">Nombre max de fichiers</Label>
                      <Input type="number" min={1} max={10} className="h-9" value={field.file_max_files ?? 3}
                        onChange={(e) => upd(i, 'file_max_files', Math.min(Math.max(Number(e.target.value) || 1, 1), 10))} />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span>Formats acceptés</span>
                  {ACCEPT_OPTIONS.map((opt) => {
                    const list = Array.isArray(field.file_accept) && field.file_accept.length ? field.file_accept : DEFAULT_ACCEPT;
                    return (
                      <label key={opt.mime} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={list.includes(opt.mime)}
                          onChange={(e) => {
                            const next = new Set(list);
                            if (e.target.checked) next.add(opt.mime);
                            else next.delete(opt.mime);
                            upd(i, 'file_accept', [...next]);
                          }}
                        />
                        {opt.label}
                      </label>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">Le format réel, la taille et le nombre de fichiers sont vérifiés sur le serveur avant acceptation.</p>
              </div>
            )}
            {field.type === 'signature' && (
              <p className="text-xs text-slate-500">Signature au doigt, au stylet ou à la souris, avec effacement possible. Enregistrée comme image privée (PNG, 1 Mo max) dans le dossier.</p>
            )}
            <p className="text-xs text-slate-500">Visibilité, caractère obligatoire et options affichées se règlent dans « Règles conditionnelles » ci-dessous.</p>
          </div>
        ))}
        {fields.length === 0 && <div className="text-center text-slate-400 py-6 text-sm">Aucun champ supplémentaire. Cliquez sur « + Ajouter un champ » pour commencer.</div>}
      </div>

      <div className={`bg-white border border-slate-200 rounded-xl p-6 shadow-sm ${view === 'edit' ? '' : 'hidden'}`}>
        <ConditionRulesEditor
          fields={fields}
          rules={form.rules || []}
          paymentMethods={payMethods}
          stages={allStages}
          onChange={(rules) => set('rules', rules)}
        />
      </div>

      <div className={view === 'preview' ? '' : 'hidden'}>
        <FormPreview form={form} paymentMethods={payMethods} stages={allStages} />
      </div>

      <div className={view === 'emails' ? '' : 'hidden'}>
        <EmailTemplates />
      </div>
    </div>
  );
}