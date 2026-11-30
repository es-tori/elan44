import StageDeleteButton from '@/components/stages/StageDeleteButton';
import ConvocationPanel from '@/components/inscriptions/ConvocationPanel';
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin, businessRoleLabel } from '@/lib/roles';
import { formatEUR, formatDate, statusColor, statusLabel } from '@/lib/format';
import { useCollection } from '@/lib/useCollection';
import { Button } from '@/components/ui/button';
import { ArrowLeft, MapPin, UserPlus, UserMinus, Receipt, Lock, Unlock } from 'lucide-react';
import { effectiveOpen, autoClosed } from '@/lib/stageAccess';
import MobileSelect from '@/components/ui/mobile-select';
import StageClasseur from '@/components/classeurs/StageClasseur';

export default function StageDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const admin = isAdmin(user);
  const [stage, setStage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('inscriptions');
  const [newMember, setNewMember] = useState('');
  const [newRole, setNewRole] = useState('formateur');
  const [roster, setRoster] = useState([]);
  const [availProfiles, setAvailProfiles] = useState([]);
  const { items: inscriptions } = useCollection('Inscription', { stage_id: id }, '-created_date', 200);
  const { items: lieux } = useCollection('Lieu', {}, '-created_date', 100);
  const { items: team, reload: reloadTeam } = useCollection('StageTeam', { stage_id: id }, '-assigned_date', 100);
  const { items: frais } = useCollection('StageFrais', { stage_id: id }, '-ticket_date', 200);

  useEffect(() => {
    base44.entities.Stage.get(id).then(setStage).catch(() => setStage(null)).finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    base44.functions.invoke('getStageTeam', { stage_id: id })
      .then((r) => setRoster(r?.data?.items || [])).catch(() => setRoster([]));
  }, [id, team]);

  useEffect(() => {
    if (!admin) return;
    base44.entities.Profile.filter({ status: 'active' }, '-created_date', 200)
      .then((r) => setAvailProfiles(Array.isArray(r) ? r : (r?.items || []))).catch(() => setAvailProfiles([]));
  }, [admin]);

  const addMember = async (profileId, role) => {
    if (team.some((t) => t.profile_id === profileId)) return;
    try { await base44.entities.StageTeam.create({ stage_id: id, profile_id: profileId, role, assigned_date: new Date().toISOString() }); reloadTeam(); } catch (e) { /* RLS admin-only */ }
  };
  const removeMember = async (tid) => { try { await base44.entities.StageTeam.delete(tid); reloadTeam(); } catch (e) { /* RLS admin-only */ } };
  const toggleOpen = async (s, forceOpen) => {
    try {
      await base44.entities.Stage.update(s.id, { is_open: forceOpen, manual_reopen: forceOpen });
      setStage({ ...s, is_open: forceOpen, manual_reopen: forceOpen });
    } catch (e) { /* RLS admin-only */ }
  };

  if (loading) return <div className="text-slate-400">Chargement…</div>;
  if (!stage || stage.deleted_at) return <div className="text-slate-500">Stage introuvable. <Link to="/stages" className="text-amber-600">Retour</Link></div>;
  const lieu = lieux.find((l) => l.id === stage.lieu_id);
  const nameMap = new Map(roster.map((r) => [r.profile_id, `${r.first_name} ${r.last_name}`.trim()]));
  const memberName = (pid) => nameMap.get(pid) || '—';
  const civilityMap = new Map(roster.map((r) => [r.profile_id, r.civility || '']));

  return (
    <div className="space-y-6">
      <Link to="/stages" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="w-4 h-4" /> Retour aux stages</Link>
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-mono text-sm text-slate-500">{stage.code}</div>
            <h1 className="text-2xl font-semibold text-slate-900 mt-1">{stage.subtype}</h1>
            <p className="text-slate-500 mt-1">{formatDate(stage.start_date)} → {formatDate(stage.end_date)} · {stage.housing}</p>
            {lieu && <p className="text-slate-500 text-sm mt-1 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {lieu.name}, {lieu.region}</p>}
          </div>
          <div className="text-right">
            <StageDeleteButton stage={stage}/>
            <div className="text-2xl font-semibold tabular-nums text-slate-900">{formatEUR(stage.price)}</div>
            <div className="flex items-center gap-2 justify-end">
              <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${effectiveOpen(stage) ? 'bg-green-100 text-green-700' : autoClosed(stage) ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{effectiveOpen(stage) ? 'Ouvert' : autoClosed(stage) ? 'Fermé auto' : 'Fermé'}</span>
              {admin && (
                <button onClick={() => toggleOpen(stage, !effectiveOpen(stage))} className="min-w-[44px] min-h-[44px] p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center" title={effectiveOpen(stage) ? 'Fermer' : 'Rouvrir'} aria-label={effectiveOpen(stage) ? 'Fermer le stage' : 'Rouvrir le stage'}>
                  {effectiveOpen(stage) ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {[['inscriptions', 'Inscriptions'], ['equipe', 'Équipe'], ['frais', 'Frais'], ['classeur', 'Classeur']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-amber-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>

      {admin && tab === 'inscriptions' && <ConvocationPanel stageId={id} />}

      {tab === 'inscriptions' && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr><th className="text-left font-medium px-5 py-2.5">Stagiaire</th><th className="text-left font-medium px-5 py-2.5">Email</th><th className="text-left font-medium px-5 py-2.5">Paiement</th><th className="text-left font-medium px-5 py-2.5">Statut</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inscriptions.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{i.first_name} {i.last_name}</td>
                    <td className="px-5 py-3 text-slate-600">{i.email}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</td>
                    <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span></td>
                  </tr>
                ))}
                {inscriptions.length === 0 && <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-400">Aucune inscription.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'equipe' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="space-y-2">
            {team.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                <div><div className="font-medium text-slate-900">{memberName(t.profile_id)}</div><div className="text-xs text-slate-500">{businessRoleLabel(t.role, civilityMap.get(t.profile_id))}</div></div>
                {admin && <button onClick={() => removeMember(t.id)} className="min-w-[44px] min-h-[44px] p-1.5 rounded-lg text-red-600 hover:bg-red-50 inline-flex items-center justify-center" aria-label="Retirer le membre"><UserMinus className="w-4 h-4" /></button>}
              </div>
            ))}
            {team.length === 0 && <div className="text-slate-400 text-sm">Aucun membre affecté.</div>}
          </div>
          {admin && (
            <div className="flex gap-2">
              <MobileSelect
                value={newMember}
                onChange={setNewMember}
                placeholder="Ajouter un membre…"
                className="flex-1 h-10"
                options={[
                  { value: '', label: 'Ajouter un membre…' },
                  ...availProfiles.filter((p) => !team.some((t) => t.profile_id === p.id)).map((p) => ({ value: p.id, label: `${p.first_name} ${p.last_name}` })),
                ]}
              />
              <MobileSelect
                value={newRole}
                onChange={setNewRole}
                className="h-10 w-32"
                options={[{ value: 'formateur', label: 'Formateur' }, { value: 'directeur', label: 'Directeur' }]}
              />
              <Button onClick={() => { if (newMember) { addMember(newMember, newRole); setNewMember(''); } }}><UserPlus className="w-4 h-4" /></Button>
            </div>
          )}
        </div>
      )}

      {tab === 'classeur' && <StageClasseur subtype={stage.subtype} />}

      {tab === 'frais' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="font-semibold text-slate-900">Frais de l'équipe ({frais.length} ticket(s))</div>
            <Link to={`/mes-frais/${id}`} className="text-sm text-amber-600 font-medium hover:underline inline-flex items-center gap-1"><Receipt className="w-4 h-4" /> Mes frais</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr><th className="text-left font-medium px-4 py-2">Membre</th><th className="text-left font-medium px-4 py-2">Catégorie</th><th className="text-left font-medium px-4 py-2">Désignation</th><th className="text-left font-medium px-4 py-2">Montant</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {frais.map((f) => (
                  <tr key={f.id}>
                    <td className="px-4 py-2 text-slate-700">{memberName(f.profile_id)}</td>
                    <td className="px-4 py-2 text-slate-600">{f.category}</td>
                    <td className="px-4 py-2 text-slate-600">{f.designation || '—'}</td>
                    <td className="px-4 py-2 text-slate-900 tabular-nums">{formatEUR(f.amount)}</td>
                  </tr>
                ))}
                {frais.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Aucun frais.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}