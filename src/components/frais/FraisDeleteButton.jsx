import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { formatEUR } from '@/lib/format';
import { Loader2, Trash2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

const errMsg = (e) => e?.response?.data?.error || e?.message || 'Erreur inconnue';

export default function FraisDeleteButton({ frais, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const remove = async () => {
    setBusy(true);
    try {
      await base44.functions.invoke('stageFrais', { action: 'remove', frais_id: frais.id });
      toast({ title: 'Frais supprimé', description: `${frais.category} · ${formatEUR(frais.amount)}` });
      setOpen(false);
      onDeleted && onDeleted(frais.id);
    } catch (e) {
      toast({ title: 'Suppression impossible', description: errMsg(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50"
          aria-label="Supprimer le frais"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer ce frais ?</AlertDialogTitle>
          <AlertDialogDescription>
            {frais.category} · {formatEUR(frais.amount)}{frais.designation ? ` · ${frais.designation}` : ''}. Le frais et son justificatif seront retirés de la liste. Cette action est définitive.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => { e.preventDefault(); if (!busy) remove(); }}
            className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
          >
            {busy ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Suppression…</> : 'Supprimer'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}