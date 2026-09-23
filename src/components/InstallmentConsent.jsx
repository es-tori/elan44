import { splitAmount, calculateInstallmentDates, CONSENT_VERSION } from '@/lib/installments';
import { formatEUR, formatDate } from '@/lib/format';
import { Lock, CheckCircle2 } from 'lucide-react';

export default function InstallmentConsent({ stage, paymentMethod, consented, onConsentChange }) {
  if (!stage || !paymentMethod || paymentMethod.type !== 'stripe' || Number(paymentMethod.installments || 1) <= 1) {
    return null;
  }

  const count = Number(paymentMethod.installments);
  const totalCents = Math.round(Number(stage.price || 0) * 100);
  const amounts = splitAmount(totalCents, count);
  const dates = calculateInstallmentDates(new Date(), count);

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <Lock className="w-4 h-4" /> Paiement en {count} fois sans frais
      </div>
      <div className="space-y-1.5">
        {amounts.map((amt, i) => (
          <div key={i} className="flex items-center justify-between text-sm">
            <span className="text-slate-700">
              Échéance {i + 1}/{count} — {i === 0 ? 'immédiate' : formatDate(dates[i].toISOString().split('T')[0])}
            </span>
            <span className="font-semibold tabular-nums text-slate-900">{formatEUR(amt / 100)}</span>
          </div>
        ))}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-amber-200">
          <span>Total</span>
          <span className="font-semibold tabular-nums">{formatEUR(totalCents / 100)}</span>
        </div>
      </div>
      <div className="pt-2 border-t border-amber-200">
        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={consented}
            onChange={(e) => onConsentChange(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded"
          />
          <span>
            J'autorise OFAC à débiter automatiquement ma carte pour les échéances 2 à {count} aux dates ci-dessus.
            Cette autorisation est donnée avant le paiement de la 1ère échéance et vaut consentement au prélèvement automatique (mandat SEPA carte).
          </span>
        </label>
      </div>
    </div>
  );
}