import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort } from '@/lib/format';
import { effectiveOpen, autoClosed } from '@/lib/stageAccess';
import {
  ClipboardList, FileSignature, Wallet, AlertTriangle,
  ArrowRight, CalendarDays, FileText, Award, CheckSquare,
} from 'lucide-react';
import PullToRefresh from '@/components/PullToRefresh';
import { usePaymentLedger } from '@/hooks/usePaymentLedger';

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
  const { items: stages, reload: reloadStages } = useCollection('Stage', {}, '-start_date', 50);
  const { items: inscriptions, reload: reloadIns } = useCollection('Inscription', {}, '-created_date', 200);
  const { items: profiles, reload: reloadProfiles } = useCollection('Profile', {}, '-created_date', 100);

  const myProfile = profiles.find((p) => p.owner_user_id === user?.id || p.created_by_id === user?.id);
  const greetingName = [myProfile?.first_name, myProfile?.last_name].filter(Boolean).join(' ');
  const { items: myTeam, reload: reloadTeam } = useCollection('StageTeam', { profile_id: myProfile?.id || '__none__' }, '-assigned_date', 50);
  const { items: questionnaires, reload: reloadQ } = useCollection('Questionnaire', { status: 'published' }, '-created_date', 50);
  const { totals: paymentTotals, reload: reloadPayments } = usePaymentLedger('live');

  const refreshAll = async () => {
    await Promise.allSettled([reloadStages(), reloadIns(), reloadProfiles(), reloadTeam(), reloadQ(), reloadPayments()]);
  };

  if (!admin) {
    const myStages = stages.filter((s) => myTeam.some((t) => t.stage_id === s.id));
    const upcoming = myStages.filter((s) => new Date(s.end_date) >= new Date());
    return (
      <PullToRefresh onRefresh={refreshAll}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Bonjour{greetingName ? ` ${greetingName}` : ''}
          </h1>
          <p className="text-slate-500 mt-1">Bienvenue dans votre espace OFAC.</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Metric icon={CalendarDays} label="Mes stages à venir" value={upcoming.length} />
          <Metric icon={FileText} label="Questionnaires" value={questionnaires.length} />
          <Metric icon={Award} label="Mes diplômes" value={'—'} />
          <Metric icon={CheckSquare} label="À signer" value={'—'} />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Mes stages</h2>
            <Link to="/stages" className="text-sm text-amber-600 font-medium hover:underline flex items-center gap-1">
              Tout voir <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {myStages.length === 0 ? (
            <div className="px-5 py-8 text-center text-slate-400 text-sm">
              Vous n'êtes affecté à aucun stage pour le moment. Le bureau vous affectera prochainement.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Code</th>
                    <th className="text-left font-medium px-5 py-2.5">Sous-type</th>
                    <th className="text-left font-medium px-5 py-2.5">Dates</th>
                    <th className="text-left font-medium px-5 py-2.5">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myStages.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900 font-mono">{s.code}</td>
                      <td className="px-5 py-3 text-slate-600">{s.subtype}</td>
                      <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(s.start_date)} → {formatDateShort(s.end_date)}</td>
                      <td className="px-5 py-3"><Link to={`/stages/${s.id}`} className="text-amber-600 hover:underline text-sm">Ouvrir</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link to="/questionnaires" className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-amber-300 transition">
            <div className="flex items-center gap-2 text-slate-900 font-medium"><FileText className="w-4 h-4 text-amber-600" /> Questionnaires</div>
            <div className="text-xs text-slate-500 mt-1">À compléter</div>
          </Link>
          <Link to="/mes-diplomes" className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-amber-300 transition">
            <div className="flex items-center gap-2 text-slate-900 font-medium"><Award className="w-4 h-4 text-amber-600" /> Mes diplômes</div>
            <div className="text-xs text-slate-500 mt-1">Justificatifs BAFA / BAFD</div>
          </Link>
          <Link to="/a-signer" className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-amber-300 transition">
            <div className="flex items-center gap-2 text-slate-900 font-medium"><CheckSquare className="w-4 h-4 text-amber-600" /> À signer</div>
            <div className="text-xs text-slate-500 mt-1">Documents à valider</div>
          </Link>
        </div>
      </div>
      </PullToRefresh>
    );
  }

  const now = new Date();
  const activeStages = stages.filter((s) => new Date(s.end_date) >= now);
  const pendingIns = inscriptions.filter((i) => i.status === 'pending' && !i.deleted_at);
  const pendingAccounts = profiles.filter((p) => p.status === 'pending' && p.business_role !== 'permanent');
  const ledger = paymentTotals.encaisse;

  return (
    <PullToRefresh onRefresh={refreshAll}>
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
                    (i) => i.stage_id === s.id && i.status === 'validated' && !i.deleted_at
                  ).length;
                  const open = effectiveOpen(s);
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
                          open ? 'bg-green-100 text-green-700' : autoClosed(s) ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {open ? 'Ouvert' : autoClosed(s) ? 'Fermé auto' : 'Fermé'}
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
            <Link to="/finances" className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-slate-50">
              <span className="text-sm text-slate-700">Finances</span>
              <span className="text-xs text-slate-400">Paiements & suivi</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
    </PullToRefresh>
  );
}