import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

/**
 * Réglage du tableau des réponses : libellé propre au tableau, largeur,
 * ordre et visibilité de chaque colonne, plus les colonnes libres.
 */
export default function AnswersDisplayDialog({ open, onClose, columns, onSave }) {
  const [draft, setDraft] = useState(columns);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setDraft(columns); }, [open, columns]);

  const patch = (id, changes) => setDraft((list) => list.map((c) => (c.id === id ? { ...c, ...changes } : c)));

  const move = (index, direction) => {
    const to = index + direction;
    if (to < 0 || to >= draft.length) return;
    const next = [...draft];
    [next[index], next[to]] = [next[to], next[index]];
    setDraft(next);
  };

  const addColumn = () => {
    setDraft((list) => [
      ...list,
      { id: `custom_${Date.now()}`, kind: 'custom', label: 'Nouvelle colonne', width: 180, hidden: false, type: 'text', options: [] },
    ]);
  };

  const save = async () => {
    setSaving(true);
    try {
      await onSave(draft.map(({ type, options, parts, ...rest }) => ({ ...rest, width: Number(rest.width) || 180, hidden: Boolean(rest.hidden) })));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Affichage des colonnes</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-slate-500">
          Renommez un titre pour le tableau uniquement (le formulaire n'est pas modifié), réglez sa largeur,
          ou ajoutez une colonne libre pour vos commentaires.
        </p>

        <div className="grid grid-cols-[auto_1fr_92px_auto] items-center gap-x-2 gap-y-1.5">
          <span className="text-[11px] uppercase text-slate-400">Visible</span>
          <span className="text-[11px] uppercase text-slate-400">Titre dans le tableau</span>
          <span className="text-[11px] uppercase text-slate-400">Largeur</span>
          <span />

          {draft.map((column, index) => (
            <div key={column.id} className="col-span-4 grid grid-cols-[auto_1fr_92px_auto] items-center gap-x-2 rounded-lg border border-slate-200 px-2 py-1.5">
              <Checkbox
                id={`col-${column.id}`}
                checked={!column.hidden}
                onCheckedChange={(v) => patch(column.id, { hidden: !v })}
              />
              <Input
                id={`col-${column.id}`}
                value={column.label}
                onChange={(e) => patch(column.id, { label: e.target.value })}
                className="h-8 text-sm"
              />
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={80}
                  max={480}
                  step={20}
                  value={column.width}
                  onChange={(e) => patch(column.id, { width: e.target.value })}
                  className="h-8 text-sm"
                  aria-label={`Largeur de ${column.label}`}
                />
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  aria-label="Monter"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  disabled={index === draft.length - 1}
                  aria-label="Descendre"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                {column.kind === 'custom' && (
                  <button
                    type="button"
                    onClick={() => setDraft((list) => list.filter((c) => c.id !== column.id))}
                    aria-label="Supprimer la colonne"
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={addColumn}>
            <Plus className="w-4 h-4 mr-1" />Ajouter une colonne
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDraft((list) => list.map((c) => ({ ...c, hidden: false })))}>
            Tout afficher
          </Button>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Annuler</Button>
            <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}