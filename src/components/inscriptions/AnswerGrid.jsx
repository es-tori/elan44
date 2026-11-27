import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Paperclip, Pencil } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import AnswerComment from '@/components/inscriptions/AnswerComment';

const asText = (value) => {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  return String(value);
};

/** Une réponse du formulaire : valeur modifiable et commentaire de cellule. */
export function AnswerCell({ inscription, column, canEdit, authorName, onSaved, onOpenPieces }) {
  const { toast } = useToast();
  const isBoolean = column.type === 'checkbox' || column.type === 'agreement';
  const raw = column.kind === 'custom'
    ? inscription.custom_values?.[column.id]
    : column.kind === 'core'
      ? inscription[column.id]
      : inscription.answers?.[column.id];
  const stored = isBoolean ? Boolean(raw === true || raw === 'true') : asText(raw);
  const [value, setValue] = useState(stored);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setValue(stored); }, [stored]);

  const commit = async (next) => {
    const normalized = isBoolean ? Boolean(next) : next;
    setValue(normalized);
    if (String(normalized) === String(stored)) return;
    setBusy(true);
    try {
      let payload;
      if (column.kind === 'custom') {
        payload = { custom_values: { ...(inscription.custom_values || {}), [column.id]: normalized } };
      } else if (column.kind === 'core') {
        payload = { [column.id]: normalized === '' ? null : normalized };
      } else {
        payload = { answers: { ...(inscription.answers || {}), [column.id]: normalized } };
      }
      await base44.entities.Inscription.update(inscription.id, payload);
      onSaved?.();
    } catch (e) {
      setValue(stored);
      toast({ title: 'Enregistrement impossible', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const saveComment = async (comment) => {
    const map = { ...(inscription.answer_comments || {}) };
    if (comment) map[column.id] = comment;
    else delete map[column.id];
    try {
      await base44.entities.Inscription.update(inscription.id, { answer_comments: map });
      onSaved?.();
    } catch (e) {
      toast({ title: 'Commentaire non enregistré', description: e.message, variant: 'destructive' });
    }
  };

  if (column.type === 'file' || column.type === 'signature') {
    return (
      <Button size="sm" variant="ghost" onClick={() => onOpenPieces(inscription)}>
        <Paperclip className="w-4 h-4 mr-1" />Pièces
      </Button>
    );
  }

  const fieldClass = 'w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-50';

  let editor;
  if (!canEdit) {
    const text = isBoolean ? (stored ? 'Oui' : 'Non') : stored;
    editor = <span className="block px-2 py-1 text-slate-700">{text === '' ? '—' : text}</span>;
  } else if (isBoolean) {
    editor = (
      <label className="flex items-center gap-2 px-2 py-1 text-sm text-slate-600">
        <input type="checkbox" checked={Boolean(value)} disabled={busy} onChange={(e) => commit(e.target.checked)} aria-label={column.label} />
        {value ? 'Oui' : 'Non'}
      </label>
    );
  } else if (column.type === 'select' || column.type === 'radio') {
    editor = (
      <select value={value} disabled={busy} onChange={(e) => commit(e.target.value)} className={fieldClass} aria-label={column.label}>
        <option value="">—</option>
        {(column.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (column.type === 'longtext') {
    editor = (
      <textarea
        rows={2}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => commit(value)}
        className={fieldClass}
        aria-label={column.label}
      />
    );
  } else {
    const type = column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : column.type === 'email' ? 'email' : column.type === 'tel' ? 'tel' : 'text';
    editor = (
      <input
        type={type}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => commit(value)}
        className={fieldClass}
        aria-label={column.label}
      />
    );
  }

  return (
    <div className="group flex items-start gap-1">
      <div className="min-w-0 flex-1">{editor}</div>
      <AnswerComment
        comment={inscription.answer_comments?.[column.id]}
        canEdit={canEdit}
        authorName={authorName}
        onSave={saveComment}
      />
    </div>
  );
}

// Adresse : rue, puis code postal et ville ; contact d'urgence : nom et prénom.
const groupText = (inscription, column) => {
  const values = (column.sources || []).map((id) => asText(inscription.answers?.[id]));
  if (column.id === 'group_address') {
    const [street, postal, city] = values;
    return [street, [postal, city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  }
  return values.filter(Boolean).join(' ');
};

/** Une partie d'un champ regroupé, modifiable dans la colonne fusionnée. */
function PartInput({ inscription, part, onSaved }) {
  const { toast } = useToast();
  const stored = asText(inscription.answers?.[part.id]);
  const [value, setValue] = useState(stored);

  useEffect(() => { setValue(stored); }, [stored]);

  const commit = async () => {
    if (value === stored) return;
    try {
      await base44.entities.Inscription.update(inscription.id, {
        answers: { ...(inscription.answers || {}), [part.id]: value },
      });
      onSaved?.();
    } catch (e) {
      setValue(stored);
      toast({ title: 'Enregistrement impossible', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <label className="block space-y-1">
      <span className="text-xs text-slate-500">{part.label}</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        className="w-full rounded-md border border-slate-200 px-2 py-1 text-sm"
      />
    </label>
  );
}

export function GroupCell({ inscription, column, canEdit, authorName, onSaved }) {
  const text = groupText(inscription, column);
  return (
    <div className="group flex items-start gap-1">
      <span className="min-w-0 flex-1 px-2 py-1 text-slate-700">{text || '—'}</span>
      {canEdit && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={`Modifier ${column.label}`}
              aria-label={`Modifier ${column.label}`}
              className="shrink-0 rounded p-1 text-slate-300 opacity-0 hover:bg-slate-100 group-hover:opacity-100"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-2">
            <div className="text-sm font-medium text-slate-800">{column.label}</div>
            {(column.parts || []).map((part) => (
              <PartInput key={part.id} inscription={inscription} part={part} onSaved={onSaved} />
            ))}
          </PopoverContent>
        </Popover>
      )}
      <AnswerComment
        comment={inscription.answer_comments?.[column.id]}
        canEdit={canEdit}
        authorName={authorName}
        onSave={async (comment) => {
          const map = { ...(inscription.answer_comments || {}) };
          if (comment) map[column.id] = comment;
          else delete map[column.id];
          await base44.entities.Inscription.update(inscription.id, { answer_comments: map });
          onSaved?.();
        }}
      />
    </div>
  );
}

/** Niveau 2 d'une soumission : les champs du formulaire remplis, en tableau. */
export default function AnswerGrid({ inscription, columns, canEdit, authorName, onSaved, onOpenPieces }) {
  const visible = columns.filter((c) => !c.hidden);

  if (!visible.length) {
    return <p className="px-3 py-4 text-sm text-slate-400">Aucune colonne affichée. Utilisez « Affichage » pour en ajouter.</p>;
  }

  const totalWidth = visible.reduce((sum, c) => sum + (Number(c.width) || 180), 0);

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="text-sm table-fixed" style={{ width: totalWidth }}>
        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
          <tr>
            {visible.map((c) => (
              <th
                key={c.id}
                style={{ width: c.width, minWidth: c.width, maxWidth: c.width }}
                className="px-2 py-2 text-left align-bottom font-medium"
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {visible.map((c) => (
              <td key={c.id} style={{ width: c.width, minWidth: c.width, maxWidth: c.width }} className="px-2 py-1.5 align-top">
                {c.type === 'group' ? (
                  <GroupCell
                    inscription={inscription}
                    column={c}
                    canEdit={canEdit}
                    authorName={authorName}
                    onSaved={onSaved}
                  />
                ) : (
                  <AnswerCell
                    inscription={inscription}
                    column={c}
                    canEdit={canEdit}
                    authorName={authorName}
                    onSaved={onSaved}
                    onOpenPieces={onOpenPieces}
                  />
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}