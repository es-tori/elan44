import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';

/** Déplace un dossier vers une autre session, ouverte ou fermée. */
export default function ChangeStageDialog({ inscription, onClose, onDone }) {
  const { toast } = useToast();
  const { items: stages } = useCollection('Stage', {}, '-start_date', 200);
  const [stageId, setStageId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setStageId(inscription?.stage_id || ''); }, [inscription?.id]);

  const options = stages
    .filter((s) => !s.deleted_at)
    .sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')));

  const save = async () => {
    if (!stageId || stageId === inscription.stage_id) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await base44.entities.Inscription.update(inscription.id, { stage_id: stageId });
      toast({ title: 'Stagiaire déplacé sur la nouvelle session' });
      onDone?.();
      onClose();
    } catch (e) {
      toast({ title: 'Changement impossible', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(inscription)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Changer de stage</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-slate-500">
          {inscription ? `${inscription.first_name || ''} ${inscription.last_name || ''} · ${inscription.reference}` : ''}
        </p>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-slate-700">Session d'accueil</span>
          <select
            value={stageId}
            onChange={(e) => setStageId(e.target.value)}
            className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="">—</option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {formatDateShort(s.start_date)} → {formatDateShort(s.end_date)}
                {s.is_open ? ' (ouverte)' : ' (fermée)'}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-slate-400">Les sessions fermées sont proposées : le bureau peut y replacer un stagiaire.</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Déplacer'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}