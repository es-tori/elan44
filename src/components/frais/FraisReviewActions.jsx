import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Check, Loader2, X } from 'lucide-react';
import { effectiveFraisStatus } from '@/lib/fraisStatus';

const errMsg = (e) => e?.response?.data?.error || e?.message || 'Erreur inconnue';

const actionClass =
  'group relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors disabled:opacity-50 disabled:pointer-events-none';
const hoverLabel =
  'pointer-events-none absolute right-full top-1/2 z-20 mr-1.5 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100';

/**
 * Discreet review actions shown on a frais awaiting review:
 * ✓ validates in one click, ✕ refuses with a mandatory reason.
 */
export default function FraisReviewActions({ frais, onDone }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const { toast } = useToast();

  if (effectiveFraisStatus(frais) !== 'a_verifier') return null;

  const validate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await base44.functions.invoke('stageFraisJustificatif', { action: 'validate', frais_id: frais.id });
      toast({ title: res?.data?.deduplicated ? 'Frais déjà validé' : 'Frais validé' });
      onDone && onDone();
    } catch (e) {
      toast({ title: 'Validation impossible', description: errMsg(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const refuse = async () => {
    const motif = comment.trim();
    if (busy || motif.length < 3) return;
    setBusy(true);
    try {
      const res = await base44.functions.invoke('stageFraisJustificatif', {
        action: 'refuse',
        frais_id: frais.id,
        comment: motif,
      });
      const notified = res?.data?.notified || {};
      toast({
        title: res?.data?.deduplicated ? 'Frais déjà refusé' : 'Frais refusé',
        description: notified.in_app === false
          ? "Le membre n'a pas pu être notifié dans l'application."
          : 'Le membre est prévenu dans son espace et par e-mail.',
        variant: notified.in_app === false ? 'destructive' : undefined,
      });
      setOpen(false);
      setComment('');
      onDone && onDone();
    } catch (e) {
      toast({ title: 'Refus impossible', description: errMsg(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={validate}
          disabled={busy}
          title="Valider"
          aria-label="Valider"
          className={`${actionClass} hover:border-green-300 hover:bg-green-50 hover:text-green-700`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          <span className={hoverLabel}>Valider</span>
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={busy}
          title="Refuser"
          aria-label="Refuser"
          className={`${actionClass} hover:border-red-300 hover:bg-red-50 hover:text-red-700`}
        >
          <X className="w-4 h-4" />
          <span className={hoverLabel}>Refuser</span>
        </button>
      </div>

      <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Refuser ce frais</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-slate-500">
              Le motif est obligatoire : il est enregistré avec la date et l'auteur du refus, puis transmis au membre par notification et par e-mail.
            </p>
            <Textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Motif du refus (obligatoire, 3 caractères minimum)"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Annuler</Button>
            <Button
              variant="destructive"
              disabled={busy || comment.trim().length < 3}
              onClick={refuse}
            >
              {busy ? 'Envoi…' : 'Confirmer le refus'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}