import { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';

const EMPTY = {
  stage_id: '', first_name: '', last_name: '', email: '', phone: '', birth_date: '',
  payment_method: '', status: 'pending', contract_amount: '', amount_paid: '', message: '', internal_notes: '',
};

const fieldClass = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900';

export default function NewInscriptionDialog({ open, onClose, stages, onCreated }) {
  const { items: methods } = useCollection('PaymentMethod', {}, 'order', 50);
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!open) setForm(EMPTY); }, [open]);

  const stageOptions = useMemo(
    () => stages.filter((s) => !s.deleted_at).sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || ''))),
    [stages],
  );

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const chooseStage = (id) => {
    const stage = stageOptions.find((s) => s.id === id);
    setForm((f) => ({ ...f, stage_id: id, contract_amount: stage?.price != null ? String(stage.price) : f.contract_amount }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.stage_id) {
      toast({ title: 'Sélectionnez un stage', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const res = await base44.functions.invoke('adminInscription', {
        action: 'create',
        ...form,
        contract_amount: form.contract_amount === '' ? undefined : Number(form.contract_amount),
        amount_paid: form.amount_paid === '' ? 0 : Number(form.amount_paid),
      });
      toast({ title: 'Dossier créé', description: res.data?.inscription?.reference });
      onCreated?.(res.data?.inscription);
      setForm(EMPTY);
      onClose();
    } catch (err) {
      toast({
        title: 'Création impossible',
        description: err?.response?.data?.error || err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nouvelle inscription</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="stage">Stage <span className="text-red-500">*</span></Label>
            <select id="stage" value={form.stage_id} onChange={(e) => chooseStage(e.target.value)} className={fieldClass} required>
              <option value="">— Sélectionnez un stage —</option>
              {stageOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.public_label || s.subtype} — du {formatDateShort(s.start_date)}{s.is_open ? '' : ' (fermé)'}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="first_name">Prénom <span className="text-red-500">*</span></Label>
              <Input id="first_name" value={form.first_name} onChange={(e) => set('first_name', e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="last_name">Nom <span className="text-red-500">*</span></Label>
              <Input id="last_name" value={form.last_name} onChange={(e) => set('last_name', e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email <span className="text-red-500">*</span></Label>
              <Input id="email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Téléphone</Label>
              <Input id="phone" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="birth_date">Date de naissance</Label>
              <Input id="birth_date" type="date" value={form.birth_date} onChange={(e) => set('birth_date', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment_method">Moyen de paiement</Label>
              <select id="payment_method" value={form.payment_method} onChange={(e) => set('payment_method', e.target.value)} className={fieldClass}>
                <option value="">—</option>
                {methods.map((m) => <option key={m.id} value={m.key}>{m.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status">Statut du dossier</Label>
              <select id="status" value={form.status} onChange={(e) => set('status', e.target.value)} className={fieldClass}>
                <option value="pending">En attente</option>
                <option value="validated">Validée</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract_amount">Montant du contrat (€)</Label>
              <Input id="contract_amount" type="number" min="0" step="0.01" value={form.contract_amount} onChange={(e) => set('contract_amount', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="amount_paid">Déjà réglé (€)</Label>
              <Input id="amount_paid" type="number" min="0" step="0.01" value={form.amount_paid} onChange={(e) => set('amount_paid', e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="message">Message du stagiaire</Label>
            <Textarea id="message" rows={2} value={form.message} onChange={(e) => set('message', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="internal_notes">Notes internes</Label>
            <Textarea id="internal_notes" rows={2} value={form.internal_notes} onChange={(e) => set('internal_notes', e.target.value)} />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Annuler</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Création…' : 'Créer le dossier'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}