import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowDown, ArrowUp } from 'lucide-react';

/**
 * Réglage des colonnes du tableau des réponses : quelles questions afficher
 * et dans quel ordre. Le choix est conservé d'une visite à l'autre.
 */
export default function AnswersDisplayDialog({ open, onClose, columns, order, hidden, onChange }) {
  const byId = Object.fromEntries(columns.map((c) => [c.id, c]));

  const toggle = (id, checked) => onChange({
    order,
    hidden: checked ? hidden.filter((x) => x !== id) : [...hidden, id],
  });

  const move = (id, direction) => {
    const from = order.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    onChange({ order: next, hidden });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Colonnes affichées</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-slate-500">
          Cochez les questions à afficher dans le tableau et utilisez les flèches pour changer leur ordre.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onChange({ order, hidden: [] })}>Tout afficher</Button>
          <Button size="sm" variant="outline" onClick={() => onChange({ order: columns.map((c) => c.id), hidden: [] })}>Ordre du formulaire</Button>
        </div>
        <div className="space-y-1">
          {order.map((id, index) => {
            const column = byId[id];
            if (!column) return null;
            const checked = !hidden.includes(id);
            return (
              <div key={id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5">
                <Checkbox id={`col-${id}`} checked={checked} onCheckedChange={(v) => toggle(id, Boolean(v))} />
                <label htmlFor={`col-${id}`} className="flex-1 truncate text-sm text-slate-700">{column.label}</label>
                <button
                  type="button"
                  onClick={() => move(id, -1)}
                  disabled={index === 0}
                  aria-label="Monter"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(id, 1)}
                  disabled={index === order.length - 1}
                  aria-label="Descendre"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}