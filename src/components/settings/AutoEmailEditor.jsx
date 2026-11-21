import { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { renderPreview } from '@/lib/autoEmails';
import { Save, RotateCcw, Mail } from 'lucide-react';

export default function AutoEmailEditor({ entry, record, onSaved }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      id: record?.id || null,
      subject: record?.subject || entry.defaultSubject,
      html: record?.html || entry.defaultHtml,
      is_active: record?.is_active !== false,
    });
  }, [entry.key, record?.id, record?.updated_date]);

  const preview = useMemo(() => renderPreview(draft?.html), [draft?.html]);

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    if (!draft) return;
    if (!draft.subject.trim()) {
      toast({ title: 'Objet obligatoire', description: 'Renseignez l\'objet de l\'email.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        key: entry.key,
        label: entry.label,
        description: entry.when,
        subject: draft.subject,
        html: draft.html,
        is_active: draft.is_active,
        available_variables: entry.variables,
      };
      if (draft.id) await base44.entities.EmailTemplate.update(draft.id, payload);
      else await base44.entities.EmailTemplate.create(payload);
      toast({ title: 'Modèle enregistré' });
      onSaved?.();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (!draft) return null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-slate-900">{entry.label}</h2>
            <p className="text-xs text-slate-500 mt-1">{entry.when}</p>
          </div>
          <span className={`shrink-0 text-xs px-2 py-1 rounded-full ${draft.id && draft.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
            {draft.id && draft.is_active ? 'Personnalisé' : 'Contenu par défaut'}
          </span>
        </div>

        <div className="space-y-1.5">
          <Label>Objet</Label>
          <Input value={draft.subject} onChange={(e) => set('subject', e.target.value)} />
        </div>

        <div className="space-y-1.5">
          <Label>Corps de l'email (HTML)</Label>
          <textarea
            value={draft.html}
            onChange={(e) => set('html', e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Variables disponibles (cliquer pour insérer)</Label>
          <div className="flex flex-wrap gap-1.5">
            {entry.variables.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => set('html', `${draft.html}{{${v}}}`)}
                className="text-xs px-2 py-1 rounded-md bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-700 font-mono"
              >
                {`{{${v}}}`}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={draft.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          Utiliser ce contenu personnalisé (sinon le contenu par défaut est envoyé)
        </label>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button onClick={save} disabled={saving}>
            <Save className="w-4 h-4 mr-1" />{saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
          <Button
            variant="outline"
            onClick={() => setDraft((d) => ({ ...d, subject: entry.defaultSubject, html: entry.defaultHtml, is_active: true }))}
          >
            <RotateCcw className="w-4 h-4 mr-1" />Rétablir le contenu par défaut
          </Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-3">
          <Mail className="w-4 h-4 text-slate-400" />Aperçu (avec des données d'exemple)
        </div>
        <iframe
          title={`Aperçu ${entry.label}`}
          sandbox=""
          srcDoc={preview}
          className="w-full h-[420px] rounded-lg border border-slate-200 bg-white"
        />
      </div>
    </div>
  );
}