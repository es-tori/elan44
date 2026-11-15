import { Link } from 'react-router-dom';
import { useCollection } from '@/lib/useCollection';
import { CreditCard, FileText, ScrollText, Trash2, ShieldCheck, Users, Wallet, Receipt } from 'lucide-react';
import { usePaymentLedger } from '@/hooks/usePaymentLedger';

export default function SuperAdmin() {
  const { items: inscriptions } = useCollection('Inscription', {}, '-created_date', 100);
  const { items: profiles } = useCollection('Profile', {}, '-created_date', 200);
  const { items: requests } = useCollection('PrivacyRequest', { status: 'new' }, '-received_date', 50);
  const { totals, anomalies, dossiers } = usePaymentLedger('live');

  const activeIns = inscriptions.filter((i) => !i.deleted_at);
  const pendingIns = activeIns.filter((i) => i.status === 'pending').length;
  const pendingAccounts = profiles.filter((p) => p.status === 'pending').length;

  const cards = [
    { to: '/comptes', icon: Users, label: 'Comptes & droits' },
    { to: '/identite', icon: FileText, label: 'Identité visuelle' },
    { to: '/moyens-paiement', icon: CreditCard, label: 'Moyens de paiement' },
    { to: '/finances', icon: Receipt, label: 'Paiements & justificatifs' },
    { to: '/pages-legales', icon: FileText, label: 'Pages légales' },
    { to: '/rgpd', icon: ShieldCheck, label: 'Conformité & RGPD' },
    { to: '/journal', icon: ScrollText, label: 'Journal de sécurité' },
    { to: '/taches', icon: Wallet, label: 'Tâches & conservation' },
    { to: '/corbeille', icon: Trash2, label: 'Corbeille' },
  ];

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Super administration</h1><p className="text-slate-500 mt-1">Centre de pilotage de l'organisme.</p></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Dossiers à valider', pendingIns],
          ['Comptes en attente', pendingAccounts],
          ['Demandes RGPD', requests.length],
          ['Encaissements', `${totals.encaisse} €`],
        ].map(([l, v]) => (
          <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900 mt-1">{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm text-sm text-slate-600">
        <div className="font-medium text-slate-900 mb-1">Rapprochement des paiements</div>
        <p>
          Encaissements Stripe comptabilisés : <span className="font-medium text-slate-900 tabular-nums">{totals.encaisse} €</span> —
          montants saisis sur les dossiers actifs : <span className="tabular-nums">{dossiers.montantSaisiActif} €</span>.
        </p>
        {anomalies.length > 0 ? (
          <p className="mt-1 text-amber-700">
            {anomalies.length} enregistrement(s) à vérifier (doublons ou dossiers supprimés). Détail dans Finances › Paiements.
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => (
          <Link key={c.to} to={c.to} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300 hover:ring-2 hover:ring-amber-400/20 transition">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><c.icon className="w-5 h-5" /></div>
              <div className="font-semibold text-slate-900">{c.label}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}