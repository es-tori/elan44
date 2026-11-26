import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { MessageSquare, Trash2 } from 'lucide-react';

const formatMoment = (iso) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
  } catch (e) {
    return '';
  }
};

/**
 * Commentaire de cellule, à la manière d'un commentaire Excel : une pastille
 * signale sa présence, son texte s'affiche au survol et il s'édite au clic.
 */
export default function AnswerComment({ comment, canEdit, authorName, onSave }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(comment?.text || '');
  const [saving, setSaving] = useState(false);

  if (!canEdit && !comment) return null;

  const save = async (next) => {
    setSaving(true);
    try {
      await onSave(next);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (v) setText(comment?.text || ''); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={comment ? `${comment.text}\n${formatMoment(comment.at)}${comment.by ? ` · ${comment.by}` : ''}` : 'Ajouter un commentaire'}
          aria-label={comment ? 'Commentaire de la réponse' : 'Ajouter un commentaire'}
          className={`shrink-0 rounded p-1 transition ${
            comment
              ? 'text-amber-600 hover:bg-amber-50'
              : 'text-slate-300 opacity-0 hover:bg-slate-100 group-hover:opacity-100'
          }`}
        >
          <MessageSquare className={`w-4 h-4 ${comment ? 'fill-amber-100' : ''}`} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <div className="space-y-2">
          <div className="text-sm font-medium text-slate-800">Commentaire</div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder="Votre remarque sur cette réponse…"
            className="w-full rounded-md border border-slate-200 px-2.5 py-2 text-sm"
          />
          {comment?.at && (
            <p className="text-xs text-slate-400">
              Modifié le {formatMoment(comment.at)}{comment.by ? ` par ${comment.by}` : ''}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save({ text: text.trim(), at: new Date().toISOString(), by: authorName || '' })} disabled={saving || !text.trim()}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
            {comment && (
              <Button size="sm" variant="outline" onClick={() => save(null)} disabled={saving}>
                <Trash2 className="w-4 h-4 mr-1" />Supprimer
              </Button>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}