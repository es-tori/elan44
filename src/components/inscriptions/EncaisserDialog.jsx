import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { formatEUR } from '@/lib/format';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Receipt } from 'lucide-react';

export default function EncaisserDialog({ inscription, onClose, onDone }) {
  const open = !!inscription;
  const [methods, setMethods] = useState([]);
  const [method, setMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!inscription) return;
    setMethod(inscription.payment_method || '');
    base44.entities.PaymentMethod.filter({ is_active: true }, 'order', 50)
      .then((res) => setMethods(res.items || res || []))
      .catch(() => setMethods([]));
  }, [inscription]);

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('inscriptionActions', {
        action: 'encaisser',
        inscription_id: inscription.id,
        payment_method: method || null,
      });
      const invoice = res.data?.invoice;
      toast({
        title: 'Paiement enregistré',
        description: invoice?.sent
          ? `Facture acquittée ${invoice.number} envoyée à ${inscription.email}`
          : invoice?.reason === 'déjà envoyée'
            ? 'Facture déjà transmise pour ce montant.'
            : `Facture non envoyée (${invoice?.reason || 'vérifiez l’email du stagiaire'}).`,
      });
      onDone?.();
      onClose?.();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose?.(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Receipt className="w-5 h-5" /> Encaisser le paiement</DialogTitle>
          <DialogDescription>
            {inscription ? `${inscription.first_name} ${inscription.last_name} — ${formatEUR(inscription.contract_amount)}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <label htmlFor="payment-method" className="text-sm font-medium text-slate-700">Moyen de paiement</label>
          <select
            id="payment-method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-white text-sm"
          >
            <option value="">Non précisé</option>
            {methods.map((m) => (
              <option key={m.id} value={m.key}>{m.label}</option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            Le dossier sera marqué entièrement réglé et la facture acquittée sera envoyée automatiquement à {inscription?.email}.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy} className="min-h-[44px]">Annuler</Button>
          <Button onClick={confirm} disabled={busy} className="min-h-[44px]">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Valider le paiement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}