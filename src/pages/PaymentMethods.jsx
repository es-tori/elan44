import { useEffect } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatEUR } from '@/lib/format';
import StripeConnectionStatus from '@/components/StripeConnectionStatus';

const DEFAULTS = [
  { key: 'card', label: 'Carte bancaire', description: 'Paiement en ligne sécurisé via Stripe', order: 1, is_active: false, type: 'stripe', installments: 1 },
  { key: 'card3x', label: 'Carte en 3 fois sans frais', description: 'Paiement en 3 échéances', order: 2, is_active: false, type: 'stripe', installments: 3 },
  { key: 'cash', label: 'Espèces', description: 'Règlement sur place', order: 3, is_active: true, type: 'offline', installments: 1 },
  { key: 'aid', label: 'Aide CAF / MSA / CE', description: 'Prise en charge par un organisme', order: 4, is_active: true, type: 'offline', installments: 1 },
  { key: 'structure', label: 'Ma structure paie pour moi', description: 'Facturation à une structure payeuse', order: 5, is_active: true, type: 'offline', installments: 1 },
];

export default function PaymentMethods() {
  const { items, reload } = useCollection('PaymentMethod', {}, 'order', 100);
  const { toast } = useToast();

  // Fix: only add missing defaults — no destructive deduplication on mount
  useEffect(() => {
    (async () => {
      if (!items || items.length === 0) return;
      const byKey = {};
      items.forEach((m) => { if (m.key) byKey[m.key] = m; });
      const missing = DEFAULTS.filter((d) => !byKey[d.key]);
      if (missing.length === 0) return;
      try {
        await base44.entities.PaymentMethod.bulkCreate(missing);
        reload();
      } catch (e) { /* ignore */ }
    })();
  }, [items.length]);

  // Fix: handle 404 (record deleted) — refetch to sync, stable save then refetch
  const toggle = async (m) => {
    try {
      await base44.entities.PaymentMethod.update(m.id, { is_active: !m.is_active });
      reload();
    } catch (e) {
      const is404 = e?.response?.status === 404 || e?.status === 404 || /404|not found/i.test(e?.message || '');
      if (is404) {
        reload();
        toast({ title: 'Moyen supprimé', description: "Ce moyen n'existe plus, liste actualisée." });
      } else {
        toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
      }
    }
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Moyens de paiement</h1><p className="text-slate-500 mt-1">Activez et configurez les moyens de règlement.</p></div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {items.map((m) => (
          <div key={m.id} className="px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-slate-900">{m.label}</div>
              <div className="text-sm text-slate-500">{m.description}</div>
              <div className="text-xs text-slate-400 mt-1">{m.type === 'stripe' ? 'Stripe' : 'Hors ligne'}{m.installments > 1 ? ` · ${m.installments} échéances` : ''}</div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={m.is_active} onChange={() => toggle(m)} className="w-5 h-5 rounded" />
              <span className={`text-sm font-medium ${m.is_active ? 'text-green-700' : 'text-slate-400'}`}>{m.is_active ? 'Actif' : 'Inactif'}</span>
            </label>
          </div>
        ))}
        {items.length === 0 && <div className="px-5 py-10 text-center text-slate-400">Chargement des moyens par défaut…</div>}
      </div>
      <StripeConnectionStatus />
    </div>
  );
}