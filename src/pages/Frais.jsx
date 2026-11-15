import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, ArrowLeft, Trash2, Download, History } from 'lucide-react';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import MobileSelect from '@/components/ui/mobile-select';
import FraisStatusBadge, { HistoryList } from '@/components/frais/FraisStatusBadge';
import JustificatifUpload from '@/components/frais/JustificatifUpload';
import JustificatifView from '@/components/frais/JustificatifView';
import { ACCEPT_ATTR, hasJustificatif, effectiveFraisStatus } from '@/lib/fraisStatus';

const CATEGORIES = ['Transport', 'Alimentation', 'Matériel pédagogique', 'Autres'];

function daysBetween(a, b) {
  if (!a || !b) return 0;
  return Math.floor((new Date(b) - new Date(a)) / 86400000) + 1;
}

export default function Frais() {
  const { stageId } = useParams();
  const { user } = useAuth();
  const [stage, setStage] = useState(null);
  const [profile, setProfile] = useState(null);
  const { items: tickets, reload } = useCollection('StageFrais', { stage_id: stageId, profile_id: profile?.id }, '-ticket_date', 200);
  const [roster, setRoster] = useState([]);
  const { items: avances, reload: reloadAv } = useCollection('StageFraisAvance', { stage_id: stageId, payeur_id: profile?.id }, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [historyTicket, setHistoryTicket] = useState(null);

  useEffect(() => { base44.entities.Stage.get(stageId).then(setStage); }, [stageId]);
  useEffect(() => {
    if (!user) return;
    base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1).then((r) => setProfile(r[0] || null));
  }, [user]);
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
  const teamMembers = roster.filter((r) => r.profile_id !== profile?.id).map((r) => ({ id: r.profile_id, first_name: r.first_name, last_name: r.last_name }));

  const addTicket = async (data, advancesList) => {
    try {
      const { file, ...fields } = data;
      const ticket = await base44.entities.StageFrais.create({ ...fields, stage_id: stageId, profile_id: profile.id });
      if (file) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        await base44.functions.invoke('stageFraisJustificatif', {
          action: 'upload', frais_id: ticket.id, file_uri, file_name: file.name, mime: file.type, size: file.size,
        });
      }
      for (const av of advancesList) {
        if (av.beneficiary_id && av.amount > 0) {
          await base44.entities.StageFraisAvance.create({
            ticket_id: ticket.id, stage_id: stageId, payeur_id: profile.id,
            beneficiary_id: av.beneficiary_id, category: data.category, amount: Number(av.amount),
          });
        }
      }
      toast({ title: 'Ticket ajouté' });
      setOpen(false);
      reload();
      reloadAv();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const delTicket = async (id) => {
    try { await base44.entities.StageFrais.delete(id); reload(); reloadAv(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  if (!stage || !profile) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="space-y-6">
      <Link to="/stages" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Retour aux stages
      </Link>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Mes frais — {stage.code}</h1>
          <p className="text-slate-500 mt-1">{stage.subtype} · {effDays} jour(s) effectif(s)</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau ticket</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Nouveau ticket de frais</DialogTitle></DialogHeader>
            <TicketForm teamMembers={teamMembers} onSubmit={addTicket} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Budget journalier', formatEUR(budgetJour)], ['Budget transport', formatEUR(budgetTransport)], ['Dépensé', formatEUR(spent)], ['Restant', formatEUR(restant)]].map(([l, v], i) => (
          <div key={l} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className={`text-xl font-semibold tabular-nums mt-1 ${i === 3 && restant < 0 ? 'text-red-600' : 'text-slate-900'}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900 flex items-center justify-between">
          <span>Tickets</span>
          <div className="flex gap-2">
            <button onClick={() => { const h = ['Date', 'Catégorie', 'Désignation', 'Avances', 'Montant']; const rows = tickets.map((t) => { const a = avances.filter((x) => x.ticket_id === t.id); return [formatDateShort(t.ticket_date), t.category, t.designation || '', a.reduce((s, x) => s + (x.amount || 0), 0), t.amount]; }); downloadCSV(`frais-${stage.code}`, [h, ...rows]); }} className="h-8 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
            <button onClick={() => { const h = ['Date', 'Catégorie', 'Désignation', 'Montant']; const rows = tickets.map((t) => [formatDateShort(t.ticket_date), t.category, t.designation || '', t.amount]); downloadPDF(`frais-${stage.code}`, `Frais ${stage.code}`, h, rows); }} className="h-8 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Date</th>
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
                    <td className="px-5 py-3 text-slate-600">{t.category}</td>
                    <td className="px-5 py-3 text-slate-600">{t.designation || '—'}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{tAvances.length ? formatEUR(avTotal) : '—'}</td>
                    <td className="px-5 py-3 font-medium tabular-nums text-slate-900">{formatEUR(t.amount)}</td>
                    <td className="px-5 py-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <FraisStatusBadge frais={t} />
                        {hasJustificatif(t) ? <JustificatifView fraisId={t.id} label="Voir le fichier" /> : null}
                        {effectiveFraisStatus(t) !== 'valide' && (
                          <JustificatifUpload fraisId={t.id} onDone={reload} label={hasJustificatif(t) ? 'Remplacer' : 'Déposer'} />
                        )}
                        <button onClick={() => setHistoryTicket(t)} className="text-sm text-slate-500 hover:underline inline-flex items-center gap-1">
                          <History className="w-3.5 h-3.5" /> Historique
                        </button>
                        {effectiveFraisStatus(t) === 'remplacement_demande' && t.review_comment ? (
                          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 max-w-[240px]">
                            {t.review_comment}
                          </p>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3"><button onClick={() => delTicket(t.id)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" aria-label="Supprimer"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                );
              })}
              {tickets.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">Aucun ticket.</td></tr>}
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

function TicketForm({ teamMembers, onSubmit }) {
  const [form, setForm] = useState({ category: 'Transport', designation: '', ticket_date: '', amount: 0 });
  const [file, setFile] = useState(null);
  const [advances, setAdvances] = useState([]);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e) => {
    e.preventDefault();
    setSaving(true);
    onSubmit({ ...form, amount: Number(form.amount) || 0, file }, advances);
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Catégorie</Label>
          <MobileSelect value={form.category} onChange={(v) => set('category', v)} className="h-10"
            options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
        </div>
        <div className="space-y-1.5"><Label>Date du ticket</Label><Input type="date" value={form.ticket_date} onChange={(e) => set('ticket_date', e.target.value)} required /></div>
        <div className="space-y-1.5 col-span-2"><Label>Désignation</Label><Input value={form.designation} onChange={(e) => set('designation', e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Montant total (€)</Label><Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => set('amount', e.target.value)} required /></div>
        <div className="space-y-1.5">
          <Label>Justificatif (PDF, PNG ou JPEG — 5 Mo max)</Label>
          <input
            type="file"
            accept={ACCEPT_ATTR}
            onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-slate-200"
          />
        </div>
      </div>
      {teamMembers.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <Label>Avances pour d'autres membres (facultatif)</Label>
          {advances.map((a, i) => (
            <div key={i} className="flex gap-2">
              <MobileSelect value={a.beneficiary_id} onChange={(v) => setAdvances((arr) => arr.map((x, j) => j === i ? { ...x, beneficiary_id: v } : x))} placeholder="Bénéficiaire…" className="h-10 flex-1"
                options={[{ value: '', label: 'Bénéficiaire…' }, ...teamMembers.map((m) => ({ value: m.id, label: `${m.first_name} ${m.last_name}` }))]} />
              <Input type="number" min="0" step="0.01" placeholder="Montant" className="w-32" value={a.amount} onChange={(e) => setAdvances((arr) => arr.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} />
              <button type="button" onClick={() => setAdvances((arr) => arr.filter((_, j) => j !== i))} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-red-600" aria-label="Supprimer l'avance"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setAdvances((arr) => [...arr, { beneficiary_id: '', amount: 0 }])} className="text-sm text-amber-600 font-medium hover:underline">+ Ajouter une avance</button>
        </div>
      )}
      <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Ajouter'}</Button></DialogFooter>
    </form>
  );
}