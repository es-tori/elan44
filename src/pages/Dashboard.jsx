import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort } from '@/lib/format';
import {
  ClipboardList, FileSignature, Wallet, AlertTriangle,
  ArrowRight, CalendarDays,
} from 'lucide-react';

function Metric({ icon: Icon, label, value, tone }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      <div className="flex items-center gap-2 text-slate-500 text-xs font-medium uppercase tracking-wide">
        <Icon className="w-4 h-4" /> {label}
      </div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums ${tone || 'text-slate-900'}`}>{value}</div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const { items: stages } = useCollection('Stage', {}, '-start_date', 50);
  const { items: inscriptions } = useCollection('Inscription', {}, '-created_date', 100);
  const { items: profiles } = useCollection('Profile', {}, '-created_date', 100);

  if (!admin) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Bonjour{user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''}
          </h1>
          <p className="text-slate-500 mt-1">Bienvenue dans votre espace OFAC.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h2 className="font-semibold text-slate-900">Mes stages</h2>
          <p className="text-slate-500 text-sm mt-1">
            Vous n'êtes affecté à aucun stage pour le moment. Le bureau vous affectera prochainement.
          </p>
        </div>
      </div>
    );
  }

  const now = new Date();
  const activeStages = stages.filter((s) => new Date(s.end_date) >= now);
  const pendingIns = inscriptions.filter((i) => i.status === 'pending');
  const pendingAccounts = profiles.filter((p) => p.status === 'pending');
  const ledger = inscriptions.reduce((sum, i) => sum + (i.amount_paid || 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Tableau de bord</h1>
        <p className="text-slate-500 mt-1">Vue d'ensemble de l'organisme.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric icon={CalendarDays} label="Stages en cours" value={activeStages.length} />
        <Metric
          icon={ClipboardList}
          label="Dossiers à valider"
          value={pendingIns.length}
          tone={pendingIns.length ? 'text-amber-600' : 'text-slate-900'}
        />
        <Metric icon={FileSignature} label="Signatures en attente" value={0} />
        <Metric icon={Wallet} label="Encaissements" value={formatEUR(ledger)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Stages & formations en cours</h2>
            <Link to="/stages" className="text-sm text-amber-600 font-medium hover:underline flex items-center gap-1">
              Tout voir <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left font-medium px-5 py-2.5">Code</th>
                  <th className="text-left font-medium px-5 py-2.5">Sous-type</th>
                  <th className="text-left font-medium px-5 py-2.5">Dates</th>
                  <th className="text-left font-medium px-5 py-2.5">Inscriptions</th>
                  <th className="text-left font-medium px-5 py-2.5">Ouverture</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stages.slice(0, 8).map((s) => {
                  const count = inscriptions.filter(
                    (i) => i.stage_id === s.id && i.status !== 'rejected' && i.status !== 'cancelled'
                  ).length;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900 font-mono">{s.code}</td>
                      <td className="px-5 py-3 text-slate-600">{s.subtype}</td>
                      <td className="px-5 py-3 text-slate-600 tabular-nums">
                        {formatDateShort(s.start_date)} → {formatDateShort(s.end_date)}
                      </td>
                      <td className="px-5 py-3 text-slate-600 tabular-nums">
                        {count}{s.capacity ? `/${s.capacity}` : ''}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          s.is_open ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {s.is_open ? 'Ouvert' : 'Fermé'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {stages.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">Aucun stage. Créez votre premier stage.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h2 className="font-semibold text-slate-900">Urgences & à valider</h2>
          </div>
          <div className="p-3 space-y-1">
            <Link to="/formateurs" className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-slate-50">
              <span className="text-sm text-slate-700">Comptes en attente</span>
              <span className={`text-sm font-semibold tabular-nums ${pendingAccounts.length ? 'text-amber-600' : 'text-slate-400'}`}>
                {pendingAccounts.length}
              </span>
            </Link>
            <Link to="/inscriptions" className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-slate-50">
              <span className="text-sm text-slate-700">Dossiers à valider</span>
              <span className={`text-sm font-semibold tabular-nums ${pendingIns.length ? 'text-amber-600' : 'text-slate-400'}`}>
                {pendingIns.length}
              </span>
            </Link>
            <div className="flex items-center justify-between px-3 py-2.5 rounded-lg">
              <span className="text-sm text-slate-700">Paiements Stripe</span>
              <span className="text-xs text-slate-400">À configurer</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}