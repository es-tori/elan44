import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Link2, EyeOff, AlertTriangle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { formatEUR, formatDateShort } from '@/lib/format';
import { ANOMALY_LABEL } from '@/lib/paymentLedger';
import DossierSearch from './DossierSearch';

const STATUS_LABEL = {
  succeeded: 'Réussi', pending: 'En cours', created: 'Créé',
  action_required: 'Action requise', failed: 'Échoué', expired: 'Expiré',
};

function Line({ label, value, mono }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className="text-slate-500">{label}</span>
      <span className={`text-right text-slate-900 break-all ${mono ? 'font-mono text-xs' : ''}`}>{value || '—'}</span>
    </div>
  );
}

export default function TransactionDetailDialog({ row, onClose, onDone }) {
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmIgnore, setConfirmIgnore] = useState(false);
  const [error, setError] = useState('');

  if (!row) return null;
  const a = row.attempt;

  const run = async (payload, message) => {
    setBusy(true);
    setError('');
    try {
      const res = await base44.functions.invoke('paymentAttemptReview', payload);
      if (res.data?.error) throw new Error(res.data.error);
      onDone(message);
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'Opération impossible.');
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transaction à vérifier</DialogTitle>
          <DialogDescription className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{ANOMALY_LABEL[row.anomaly] || 'Anomalie'}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <div className="text-xs uppercase text-slate-500 font-medium">Montant</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900">{formatEUR(a.amount)}</div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-white border border-slate-200 text-slate-700">
            {STATUS_LABEL[a.status] || a.status}
          </span>
        </div>

        <div className="text-sm divide-y divide-slate-100">
          <Line label="Date" value={formatDateShort(a.created_date)} />
          <Line label="Dossier actuellement lié" value={row.inscription?.reference || a.inscription_id || null} mono />
          {row.stage && <Line label="Stage" value={row.stage.code} mono />}
          {a.stripe_session_id && <Line label="Session Stripe" value={a.stripe_session_id} mono />}
          {a.stripe_payment_intent && <Line label="Paiement Stripe" value={a.stripe_payment_intent} mono />}
          {a.idempotency_key && <Line label="Clé d’idempotence" value={a.idempotency_key} mono />}
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <Link2 className="w-4 h-4" /> Associer à un dossier d’inscription
          </div>
          <p className="text-xs text-slate-500">
            Le paiement sera rattaché au dossier choisi et réintégré aux totaux.
          </p>
          <DossierSearch selectedId={selected?.id} onSelect={setSelected} />
          <Button
            className="w-full min-h-[44px]"
            disabled={!selected || busy}
            onClick={() => run({ action: 'associate', attempt_id: a.id, inscription_id: selected.id }, 'Transaction associée au dossier.')}
          >
            {busy ? 'Traitement…' : selected ? `Associer au dossier ${selected.reference}` : 'Choisir un dossier'}
          </Button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="border-t border-slate-100 pt-3 space-y-2">
          {confirmIgnore ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-700">Écarter définitivement cette transaction des anomalies ?</span>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => run({ action: 'ignore', attempt_id: a.id }, 'Transaction ignorée.')}
              >
                Confirmer
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirmIgnore(false)}>Annuler</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => setConfirmIgnore(true)}>
                <EyeOff className="w-4 h-4" /> Ignorer la transaction
              </Button>
              <Button variant="ghost" className="min-h-[44px]" disabled={busy} onClick={onClose}>Fermer</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}