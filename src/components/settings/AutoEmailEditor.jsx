import { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { renderPreview } from '@/lib/autoEmails';
import RichTextEditor from '@/components/legal/RichTextEditor';
import EmailAttachmentsField from '@/components/settings/EmailAttachmentsField';
import { Code2, Mail, RotateCcw, Save } from 'lucide-react';

export default function AutoEmailEditor({ entry, record, fallback, subtype, onSaved }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showHtml, setShowHtml] = useState(false);

  // Sans version propre à ce type de stage, on part du modèle commun (ou du
  // contenu d'origine) pour ne jamais éditer une page blanche.
  const source = record || fallback;

  useEffect(() => {
    setDraft({
      id: record?.id || null,
      subject: source?.subject || entry.defaultSubject,
      html: source?.html || entry.defaultHtml,
      attachments: Array.isArray(source?.attachments) ? source.attachments : [],
      is_active: record ? record.is_active !== false : true,
    });
    setShowHtml(false);
  }, [entry.key, subtype, record?.id, record?.updated_date, fallback?.id, fallback?.updated_date]);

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
        label: subtype ? `${entry.label} — ${subtype}` : entry.label,
        description: entry.when,
        subtype: subtype || '',
        subject: draft.subject,
        html: draft.html,
        attachments: draft.attachments,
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

  const restoreDefault = () => setDraft((d) => ({
    ...d,
    subject: entry.defaultSubject,
    html: entry.defaultHtml,
    attachments: [],
    is_active: true,
  }));

  if (!draft) return null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold text-slate-900">{entry.label}</h2>
            <p className="text-xs text-slate-500 mt-1">{entry.when}</p>
          </div>
          <span className={`shrink-0 text-xs px-2 py-1 rounded-full ${record ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
            {record ? (subtype ? subtype : 'Personnalisé') : 'Contenu par défaut'}
          </span>
        </div>

        <div className="space-y-1.5">
          <Label>Objet</Label>
          <Input value={draft.subject} onChange={(e) => set('subject', e.target.value)} />
        </div>

        <div className="space-y-2">
          <Label>Message</Label>
          <RichTextEditor
            value={draft.html}
            onChange={(html) => set('html', html)}
            placeholder="Écrivez votre message…"
          />
          <p className="text-xs text-slate-500">
            Mettez en forme le texte avec la barre d'outils. Les variables entre accolades sont remplacées à l'envoi.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label>Variables disponibles (cliquer pour insérer à la fin du message)</Label>
          <div className="flex flex-wrap gap-1.5">
            {entry.variables.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => set('html', `${draft.html || ''}{{${v}}}`)}
                className="text-xs px-2 py-1 rounded-md bg-slate-100 text-slate-600 hover:bg-amber-100 hover:text-amber-700 font-mono"
              >
                {`{{${v}}}`}
              </button>
            ))}
          </div>
        </div>

        <EmailAttachmentsField value={draft.attachments} onChange={(list) => set('attachments', list)} />

        <div className="rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setShowHtml((v) => !v)}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"
          >
            <Code2 className="w-4 h-4 text-slate-400" />
            {showHtml ? 'Masquer le code HTML' : 'Afficher le code HTML (optionnel)'}
          </button>
          {showHtml && (
            <textarea
              value={draft.html || ''}
              onChange={(e) => set('html', e.target.value)}
              rows={12}
              spellCheck={false}
              className="w-full rounded-b-lg border-t border-slate-200 px-3 py-2 text-xs font-mono"
            />
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={draft.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          Utiliser ce contenu personnalisé (sinon le contenu par défaut est envoyé)
        </label>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button onClick={save} disabled={saving}>
            <Save className="w-4 h-4 mr-1" />{saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
          <Button variant="outline" onClick={restoreDefault}>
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
        {draft.attachments.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {draft.attachments.length} document(s) joint(s) : {draft.attachments.map((a) => a.name).join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}