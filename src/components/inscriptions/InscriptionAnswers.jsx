import { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Loader2, Paperclip, SlidersHorizontal } from 'lucide-react';
import AnswersDisplayDialog from '@/components/inscriptions/AnswersDisplayDialog';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);
const CORE_IDS = ['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'];
const CORE_COLUMNS = [
  { id: 'first_name', label: 'Prénom', type: 'text' },
  { id: 'last_name', label: 'Nom', type: 'text' },
  { id: 'email', label: 'Email', type: 'email' },
  { id: 'phone', label: 'Téléphone', type: 'tel' },
  { id: 'birth_date', label: 'Naissance', type: 'date' },
  { id: 'message', label: 'Message', type: 'longtext' },
];
const STORAGE_KEY = 'elan.inscriptions.reponses.affichage';
const PAGE_SIZE = 40;

const readDisplay = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    // Stockage local indisponible : on repart de l'affichage complet.
  }
  return { order: [], hidden: [] };
};

const toText = (value) => {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
};

/** Cellule éditable : la modification est enregistrée à la sortie du champ. */
function AnswerCell({ inscription, column, canEdit, onSaved }) {
  const { toast } = useToast();
  const isCore = CORE_IDS.includes(column.id);
  const raw = isCore ? inscription[column.id] : inscription.answers?.[column.id];
  const isBoolean = column.type === 'checkbox' || column.type === 'agreement';
  const stored = isBoolean ? Boolean(raw === true || raw === 'true') : toText(raw);
  const [value, setValue] = useState(stored);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setValue(stored); }, [stored]);

  if (!canEdit) {
    const text = isBoolean ? (stored ? 'Oui' : 'Non') : stored;
    return <span className="text-slate-600">{text === '' ? '—' : text}</span>;
  }

  const commit = async (next) => {
    const normalized = isBoolean ? Boolean(next) : next;
    setValue(normalized);
    if (String(normalized) === String(stored)) return;
    setBusy(true);
    try {
      const payload = isCore
        ? { [column.id]: normalized === '' ? null : normalized }
        : { answers: { ...(inscription.answers || {}), [column.id]: normalized } };
      await base44.entities.Inscription.update(inscription.id, payload);
      onSaved?.();
    } catch (e) {
      setValue(stored);
      toast({ title: 'Enregistrement impossible', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const inputClass = 'w-full min-w-[140px] rounded-md border border-slate-200 bg-white px-2 py-1 text-sm disabled:opacity-50';

  if (isBoolean) {
    return (
      <input
        type="checkbox"
        checked={Boolean(value)}
        disabled={busy}
        onChange={(e) => commit(e.target.checked)}
        aria-label={column.label}
      />
    );
  }

  if (column.type === 'select' || column.type === 'radio') {
    return (
      <select value={value} disabled={busy} onChange={(e) => commit(e.target.value)} className={inputClass} aria-label={column.label}>
        <option value="">—</option>
        {(column.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }

  if (column.type === 'longtext') {
    return (
      <textarea
        rows={2}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => commit(value)}
        className={inputClass}
        aria-label={column.label}
      />
    );
  }

  const type = column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : column.type === 'email' ? 'email' : column.type === 'tel' ? 'tel' : 'text';
  return (
    <input
      type={type}
      value={value}
      disabled={busy}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => commit(value)}
      className={inputClass}
      aria-label={column.label}
    />
  );
}

/** Tableau des réponses au formulaire d'inscription, éditable colonne par colonne. */
export default function InscriptionAnswers({ inscriptions, stages, canEdit, onOpenPieces, onSaved }) {
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [display, setDisplay] = useState(readDisplay);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await base44.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1);
      if (!active) return;
      setFields(listOf(res)[0]?.fields || []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  const columns = useMemo(() => {
    const core = CORE_COLUMNS.map((c) => {
      const field = fields.find((f) => f.id === c.id);
      return field?.label ? { ...c, label: field.label } : c;
    });
    const extra = fields
      .filter((f) => !CORE_IDS.includes(f.id))
      .map((f) => ({ id: f.id, label: f.label || 'Question', type: f.type, options: f.options || [] }));
    return [...core, ...extra];
  }, [fields]);

  const allIds = useMemo(() => columns.map((c) => c.id), [columns]);
  const order = useMemo(() => {
    const saved = (display.order || []).filter((id) => allIds.includes(id));
    return [...saved, ...allIds.filter((id) => !saved.includes(id))];
  }, [display.order, allIds]);
  const hidden = (display.hidden || []).filter((id) => allIds.includes(id));
  const shownColumns = order
    .filter((id) => !hidden.includes(id))
    .map((id) => columns.find((c) => c.id === id))
    .filter(Boolean);

  const applyDisplay = (next) => {
    setDisplay(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      // Le réglage reste valable pour la session en cours.
    }
  };

  const stageLabel = (stageId) => stages.find((s) => s.id === stageId)?.code || '—';
  const rows = inscriptions.slice(0, limit);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Chargement du formulaire…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {inscriptions.length} dossier(s) · {shownColumns.length} colonne(s) affichée(s)
        </p>
        <Button variant="outline" onClick={() => setDisplayOpen(true)}>
          <SlidersHorizontal className="w-4 h-4 mr-1.5" />Affichage
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-4 py-2.5 sticky left-0 z-10 bg-slate-50 min-w-[170px]">Stagiaire</th>
                <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">Stage</th>
                {shownColumns.map((c) => (
                  <th key={c.id} className="text-left font-medium px-4 py-2.5 whitespace-nowrap">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((i) => (
                <tr key={i.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-2 sticky left-0 bg-white">
                    <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                    <div className="text-xs font-mono text-slate-500">{i.reference}</div>
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-600 whitespace-nowrap">{stageLabel(i.stage_id)}</td>
                  {shownColumns.map((c) => (
                    <td key={c.id} className="px-2 py-1.5">
                      {c.type === 'file' || c.type === 'signature' ? (
                        <Button size="sm" variant="ghost" onClick={() => onOpenPieces(i)}>
                          <Paperclip className="w-4 h-4 mr-1" />Pièces
                        </Button>
                      ) : (
                        <AnswerCell inscription={i} column={c} canEdit={canEdit} onSaved={onSaved} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={shownColumns.length + 2} className="px-4 py-10 text-center text-slate-400">Aucun dossier.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {inscriptions.length > rows.length && (
        <div className="text-center">
          <Button variant="outline" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Afficher plus ({inscriptions.length - rows.length} restant(s))
          </Button>
        </div>
      )}

      <AnswersDisplayDialog
        open={displayOpen}
        onClose={() => setDisplayOpen(false)}
        columns={columns}
        order={order}
        hidden={hidden}
        onChange={applyDisplay}
      />
    </div>
  );
}