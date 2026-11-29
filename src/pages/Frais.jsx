import { isAdministrator as hasAdminAccess } from '@/lib/accessRoles';
import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useMyProfile } from '@/hooks/useMyProfile';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, ArrowLeft, Download, History } from 'lucide-react';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import FraisStatusBadge, { HistoryList } from '@/components/frais/FraisStatusBadge';
import JustificatifUpload from '@/components/frais/JustificatifUpload';
import JustificatifView from '@/components/frais/JustificatifView';
import FraisTicketForm from '@/components/frais/FraisTicketForm';
import FraisDeleteButton from '@/components/frais/FraisDeleteButton';
import FraisReimbursement from '@/components/frais/FraisReimbursement';
import FraisReviewActions from '@/components/frais/FraisReviewActions';
import { hasJustificatif, effectiveFraisStatus } from '@/lib/fraisStatus';

const errMsg = (e) => e?.response?.data?.error || e?.message || 'Erreur inconnue';

function daysBetween(a, b) {
  if (!a || !b) return 0;
  return Math.floor((new Date(b) - new Date(a)) / 86400000) + 1;
}

export default function Frais() {
  const { stageId } = useParams();
  const { user } = useAuth();
  const [stage, setStage] = useState(null);
  const { profile } = useMyProfile();
  const permanentView = hasAdminAccess(user);

  const { items: tickets, reload, setItems } = useCollection(
    'StageFrais',
    permanentView ? { stage_id: stageId } : { stage_id: stageId, profile_id: profile?.id },
    '-ticket_date',
    200,
  );
  const [roster, setRoster] = useState([]);
  const { items: avances, reload: reloadAv } = useCollection(
    'StageFraisAvance',
    permanentView ? { stage_id: stageId } : { stage_id: stageId, payeur_id: profile?.id },
    '-created_date',
    200,
  );
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [historyTicket, setHistoryTicket] = useState(null);
  const submitKey = useRef(null);

  useEffect(() => { base44.entities.Stage.get(stageId).then(setStage); }, [stageId]);
  useEffect(() => {
    base44.functions.invoke('getStageTeam', { stage_id: stageId }).then((r) => setRoster(r?.data?.items || [])).catch(() => setRoster([]));
  }, [stageId]);

  const effDays = stage
    ? daysBetween(stage.start_date, stage.end_date) -
      (stage.is_discontinuous && stage.break_start && stage.break_end ? daysBetween(stage.break_start, stage.break_end) : 0)
    : 0;
  const budgetJour = 15 * Math.max(0, effDays);
  const isFG = stage && (stage.subtype === 'BAFA Formation Générale' || stage.subtype === 'BAFD Formation Générale');
  const budgetTransport = stage ? (isFG ? 50 : 40) : 0;
  const budgetTotal = budgetJour + budgetTransport;
  const spent = tickets.reduce((s, t) => s + (t.amount || 0), 0);
  const restant = budgetTotal - spent;
  const team = roster.filter((r) => r.profile_id !== profile?.id);
  const teamMembers = team.map((r) => ({ id: r.profile_id, first_name: r.first_name, last_name: r.last_name }));
  const assignable = team.filter((r) => r.role === 'formateur' || r.role === 'directeur');
  const memberName = (frais) => {
    const p = roster.find((r) => r.profile_id === frais.profile_id);
    return p ? `${p.first_name} ${p.last_name}`.trim() : 'Membre inconnu';
  };
  const canDelete = (t) =>
    effectiveFraisStatus(t) !== 'valide' &&
    (permanentView || t.owner_user_id === user?.id || t.created_by_id === user?.id);
  const columns = permanentView ? 8 : 7;

  const addTicket = async (data) => {
    const key = submitKey.current || crypto.randomUUID();
    submitKey.current = key;
    try {
      const { file, advances: advancesList, ...fields } = data;
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      const res = await base44.functions.invoke('stageFrais', {
        action: 'create',
        ...fields,
        stage_id: stageId,
        file_uri,
        file_name: file.name,
        mime: file.type,
        size: file.size,
        idempotency_key: key,
      });
      const created = res?.data?.frais;
      if (res?.data?.deduplicated) {
        toast({ title: 'Frais déjà enregistré', description: 'Aucun doublon créé.' });
      } else {
        if (created) setItems((prev) => [created, ...(prev || [])]);
        toast({ title: 'Frais enregistré', description: `${data.category} · ${formatEUR(Number(data.amount))}` });
        const notified = res?.data?.notified;
        if (permanentView && notified?.in_app) {
          toast({
            title: notified.email ? 'Notification et e-mail envoyés' : 'Notification envoyée, e-mail non envoyé',
            description: notified.email ? 'Le membre attributaire est prévenu.' : "L'e-mail n'a pas pu être envoyé au membre.",
            variant: notified.email ? undefined : 'destructive',
          });
        }
      }

      if (!permanentView) {
        for (const av of advancesList || []) {
          if (av.beneficiary_id && Number(av.amount) > 0) {
            await base44.functions.invoke('memberRecords', {
              action: 'avance_create',
              ticket_id: created?.id, stage_id: stageId,
              beneficiary_id: av.beneficiary_id, category: data.category, amount: Number(av.amount),
            }).catch(() => null);
          }
        }
      }

      submitKey.current = null;
      setOpen(false);
      reload();
      reloadAv();
      return true;
    } catch (e) {
      toast({ title: 'Enregistrement impossible', description: errMsg(e), variant: 'destructive' });
      return false;
    }
  };

  const onDeleted = (id) => {
    setItems((prev) => (prev || []).filter((t) => t.id !== id));
    reload();
    reloadAv();
  };

  if (!stage || (!profile && !permanentView)) return <div className="text-slate-400">Chargement…</div>;

  const exportRows = () => tickets.map((t) => {
    const a = avances.filter((x) => x.ticket_id === t.id);
    return [
      ...(permanentView ? [memberName(t)] : []),
      formatDateShort(t.ticket_date), t.category, t.designation || '',
      a.reduce((s, x) => s + (x.amount || 0), 0), t.amount,
    ];
  });

  return (
    <div className="space-y-6">
      <Link to="/stages" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Retour aux stages
      </Link>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            {permanentView ? 'Frais du stage' : 'Mes frais'} — {stage.code}
          </h1>
          <p className="text-slate-500 mt-1">
            {stage.subtype} · {effDays} jour(s) effectif(s){permanentView ? ' · frais des formateurs et directeurs' : ''}
          </p>
        </div>
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) submitKey.current = null; }}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau ticket</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Nouveau ticket de frais</DialogTitle></DialogHeader>
            <FraisTicketForm teamMembers={permanentView ? assignable : teamMembers} isPermanent={permanentView} onSubmit={addTicket} />
          </DialogContent>
        </Dialog>
      </div>

      {permanentView ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">Total des frais du stage</div>
            <div className="text-xl font-semibold tabular-nums mt-1 text-slate-900">{formatEUR(spent)}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">Frais enregistrés</div>
            <div className="text-xl font-semibold tabular-nums mt-1 text-slate-900">{tickets.length}</div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[['Budget journalier', formatEUR(budgetJour)], ['Budget transport', formatEUR(budgetTransport)], ['Dépensé', formatEUR(spent)], ['Restant', formatEUR(restant)]].map(([l, v], i) => (
            <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
              <div className={`text-xl font-semibold tabular-nums mt-1 ${i === 3 && restant < 0 ? 'text-red-600' : 'text-slate-900'}`}>{v}</div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900 flex items-center justify-between">
          <span>Tickets</span>
          <div className="flex gap-2">
            <button onClick={() => { const h = [...(permanentView ? ['Membre'] : []), 'Date', 'Catégorie', 'Désignation', 'Avances', 'Montant']; downloadCSV(`frais-${stage.code}`, [h, ...exportRows()]); }} className="h-8 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
            <button onClick={() => { const h = [...(permanentView ? ['Membre'] : []), 'Date', 'Catégorie', 'Désignation', 'Montant']; const rows = tickets.map((t) => [...(permanentView ? [memberName(t)] : []), formatDateShort(t.ticket_date), t.category, t.designation || '', t.amount]); downloadPDF(`frais-${stage.code}`, `Frais ${stage.code}`, h, rows); }} className="h-8 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Date</th>
                {permanentView && <th className="text-left font-medium px-5 py-2.5">Membre</th>}
                <th className="text-left font-medium px-5 py-2.5">Catégorie</th>
                <th className="text-left font-medium px-5 py-2.5">Désignation</th>
                <th className="text-left font-medium px-5 py-2.5">Avances</th>
                <th className="text-left font-medium px-5 py-2.5">Montant</th>
                <th className="text-left font-medium px-5 py-2.5">Justificatif</th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.map((t) => {
                const tAvances = avances.filter((a) => a.ticket_id === t.id);
                const avTotal = tAvances.reduce((s, a) => s + (a.amount || 0), 0);
                return (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(t.ticket_date)}</td>
                    {permanentView && <td className="px-5 py-3 text-slate-600">{memberName(t)}</td>}
                    <td className="px-5 py-3 text-slate-600">{t.category}</td>
                    <td className="px-5 py-3 text-slate-600">{t.designation || '—'}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{tAvances.length ? formatEUR(avTotal) : '—'}</td>
                    <td className="px-5 py-3 font-medium tabular-nums text-slate-900">{formatEUR(t.amount)}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <FraisStatusBadge frais={t} />
                        {hasJustificatif(t) ? <JustificatifView fraisId={t.id} label="Voir le fichier" /> : null}
                        {!permanentView && effectiveFraisStatus(t) !== 'valide' && (
                          <JustificatifUpload fraisId={t.id} onDone={reload} label={hasJustificatif(t) ? 'Remplacer' : 'Déposer'} />
                        )}
                        <button onClick={() => setHistoryTicket(t)} className="text-sm text-slate-500 hover:underline inline-flex items-center gap-1">
                          <History className="w-3.5 h-3.5" /> Historique
                        </button>
                        {effectiveFraisStatus(t) === 'refuse' && t.review_comment ? (
                          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 max-w-[240px]">
                            <span className="font-medium">Refusé{t.review_author_name ? ` par ${t.review_author_name}` : ''} :</span> {t.review_comment}
                          </p>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {permanentView && <FraisReviewActions frais={t} onDone={reload} />}
                        {permanentView && <FraisReimbursement frais={t} onChanged={reload}/>}
                        {canDelete(t) ? <FraisDeleteButton frais={t} onDeleted={onDeleted} /> : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {tickets.length === 0 && <tr><td colSpan={columns} className="px-5 py-10 text-center text-slate-400">Aucun ticket.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={!!historyTicket} onOpenChange={(v) => !v && setHistoryTicket(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Historique du frais</DialogTitle></DialogHeader>
          <HistoryList frais={historyTicket} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
