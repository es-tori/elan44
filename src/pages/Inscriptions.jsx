import { isAdministrator as hasAdminAccess } from '@/lib/accessRoles';
import { useState, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { formatDateShort } from '@/lib/format';
import { useToast } from '@/components/ui/use-toast';
import { Download, Plus } from 'lucide-react';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import PullToRefresh from '@/components/PullToRefresh';
import EncaisserDialog from '@/components/inscriptions/EncaisserDialog';
import NewInscriptionDialog from '@/components/inscriptions/NewInscriptionDialog';
import DossierPiecesDialog from '@/components/inscriptions/DossierPiecesDialog';
import InscriptionEmailsDialog from '@/components/inscriptions/InscriptionEmailsDialog';
import SoumissionsTable from '@/components/inscriptions/SoumissionsTable';
import ChangeStageDialog from '@/components/inscriptions/ChangeStageDialog';
import { STAGE_SUBTYPES } from '@/lib/stageSubtypes';
import StageFiches from '@/components/stages/StageFiches';
import FormBuilder from '@/pages/FormBuilder';

const TABS = [
  { key: 'pending', label: 'En attente' },
  { key: 'validated', label: 'Validées' },
  { key: 'all', label: 'Toutes' },
];

export default function Inscriptions() {
  const { user } = useAuth();
  const isAdmin = hasAdminAccess(user);
  const { items, reload, setItems } = useCollection('Inscription', {}, '-created_date', 200);
  const { items: stages } = useCollection('Stage', {}, '-created_date', 200);
  const { items: relances, reload: reloadRelances } = useCollection('Relance', {}, '-sent_date', 500);
  const { toast } = useToast();
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');
  const [subtype, setSubtype] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [busy, setBusy] = useState(null);
  const [encaisserTarget, setEncaisserTarget] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const [piecesTarget, setPiecesTarget] = useState(null);
  const [stageTarget, setStageTarget] = useState(null);
  const [emailsTarget, setEmailsTarget] = useState(null);
  const [view, setView] = useState('soumissions');

  const activeItems = useMemo(() => items.filter((i) => !i.deleted_at), [items]);

  // Gestion des fiches : un bloc par stage qui compte au moins un dossier.
  const fichesStages = useMemo(() => stages
    .filter((s) => !s.deleted_at && activeItems.some((i) => i.stage_id === s.id && i.status !== 'cancelled'))
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || ''))), [stages, activeItems]);

  const lastRelance = useMemo(() => {
    const map = {};
    for (const r of relances) {
      if (r.inscription_id && !map[r.inscription_id]) map[r.inscription_id] = r;
    }
    return map;
  }, [relances]);

  const filterStages = useMemo(() => stages
    .filter((s) => !s.deleted_at)
    .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || ''))), [stages]);

  const availableSubtypes = useMemo(() => {
    const used = new Set(filterStages.map((s) => s.subtype).filter(Boolean));
    const known = STAGE_SUBTYPES.filter((t) => used.has(t));
    const others = [...used].filter((t) => !STAGE_SUBTYPES.includes(t)).sort();
    return [...known, ...others];
  }, [filterStages]);

  const stageOptions = useMemo(
    () => (subtype ? filterStages.filter((s) => s.subtype === subtype) : filterStages),
    [filterStages, subtype]
  );

  const filtered = useMemo(() => {
    let list = tab === 'all' ? activeItems : activeItems.filter((i) => i.status === tab);
    if (subtype) {
      const ids = new Set(stages.filter((s) => s.subtype === subtype).map((s) => s.id));
      list = list.filter((i) => ids.has(i.stage_id));
    }
    if (stageFilter) list = list.filter((i) => i.stage_id === stageFilter);
    if (q) {
      const s = q.toLowerCase();
      list = list.filter((i) =>
        `${i.first_name} ${i.last_name} ${i.email} ${i.reference || ''}`.toLowerCase().includes(s)
      );
    }
    return list;
  }, [activeItems, tab, q, subtype, stageFilter, stages]);

  const stageLabel = (sid) => stages.find((s) => s.id === sid)?.code || '—';

  const validate = async (i) => {
    setBusy(i.id);
    setItems((prev) => prev.map((x) => x.id === i.id ? { ...x, status: 'validated' } : x));
    try {
      const res = await base44.functions.invoke('inscriptionActions', { action: 'validate', inscription_id: i.id });
      toast({ title: res.data.status === 'failed' ? 'Dossier validé (email échoué)' : 'Dossier validé — email envoyé' });
      reload(); reloadRelances();
    } catch (e) {
      setItems((prev) => prev.map((x) => x.id === i.id ? { ...x, status: 'pending' } : x));
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  const reject = async (id) => {
    const prev = items;
    setItems((arr) => arr.map((x) => x.id === id ? { ...x, status: 'rejected' } : x));
    try {
      await base44.entities.Inscription.update(id, { status: 'rejected' });
      toast({ title: 'Dossier refusé' });
    } catch (e) {
      setItems(prev);
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const relance = async (i) => {
    setBusy(i.id);
    try {
      const res = await base44.functions.invoke('inscriptionActions', { action: 'relance', inscription_id: i.id });
      toast({ title: res.data.status === 'failed' ? 'Relance envoyée (échec email)' : 'Relance envoyée' });
      reloadRelances();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  const convocation = async (i) => {
    setBusy(i.id);
    try {
      const res = await base44.functions.invoke('inscriptionActions', { action: 'convocation', inscription_id: i.id });
      toast({ title: res.data.status === 'sent' ? 'Convocation envoyée' : res.data.status === 'skipped' ? 'Aucun renvoi — déjà traitée ou non éligible' : res.data.status === 'uncertain' ? 'Envoi à vérifier dans Gmail' : 'Échec de l’envoi de la convocation', description: res.data.convocation?.error || res.data.convocation?.reason });
      reloadRelances();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  const encaisser = (i) => setEncaisserTarget(i);

  const envoyerFacture = async (i) => {
    setBusy(i.id);
    try {
      const res = await base44.functions.invoke('inscriptionActions', { action: 'facture', inscription_id: i.id });
      const invoice = res.data?.invoice;
      toast({
        title: invoice?.sent ? `Facture ${invoice.number} envoyée` : 'Facture non envoyée',
        description: invoice?.sent ? `Adressée à ${i.email}.` : (invoice?.reason || 'Dossier non soldé.'),
      });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  const softDelete = async (i) => {
    if (!window.confirm(`Supprimer le dossier de ${i.first_name} ${i.last_name} ? Il sera conservé 30 jours en corbeille.`)) return;
    const prev = items;
    setItems((arr) => arr.map((x) => x.id === i.id ? { ...x, deleted_at: new Date().toISOString() } : x));
    try {
      await base44.entities.Inscription.update(i.id, { deleted_at: new Date().toISOString() });
      toast({ title: 'Déplacé en corbeille' });
    } catch (e) {
      setItems(prev);
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const exportData = (type) => {
    const headers = ['Stagiaire', 'Email', 'Stage', 'Reçue le', 'Dû', 'Encaissé', 'Statut', 'Dernière relance'];
    const rows = filtered.map((i) => {
      const lr = lastRelance[i.id];
      return [`${i.first_name} ${i.last_name}`, i.email, stageLabel(i.stage_id), formatDateShort(i.created_date), i.contract_amount, i.amount_paid, i.status, lr ? formatDateShort(lr.sent_date) : '—'];
    });
    if (type === 'csv') downloadCSV('inscriptions', [headers, ...rows]);
    else downloadPDF('inscriptions', 'Inscriptions', headers, rows);
  };

  return (
    <PullToRefresh onRefresh={() => { reload(); reloadRelances(); }}>
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Inscriptions</h1>
          <p className="text-slate-500 mt-1">Validez et suivez les dossiers stagiaires.</p>
        </div>
        {view === 'soumissions' && (
          <button
            onClick={() => setNewOpen(true)}
            className="h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />Nouvelle inscription
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[['soumissions', 'Soumissions'], ...(isAdmin ? [['fiches', 'Fiches']] : []), ['formulaire', "Formulaire d'inscription"]].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              view === k ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {view === 'formulaire' ? <FormBuilder /> : view === 'fiches' ? (
        <div className="space-y-6">
          {fichesStages.map((s) => (
            <StageFiches key={s.id} stageId={s.id} stageCode={s.code} />
          ))}
          {fichesStages.length === 0 && (
            <div className="text-center text-slate-400 py-10">Aucune fiche : aucun dossier actif pour le moment.</div>
          )}
        </div>
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              tab === t.key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
        <select
          value={subtype}
          onChange={(e) => { setSubtype(e.target.value); setStageFilter(''); }}
          aria-label="Filtrer par type de stage"
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 max-w-[16rem]"
        >
          <option value="">Tous les types de stage</option>
          {availableSubtypes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          aria-label="Filtrer par stage"
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 max-w-[16rem]"
        >
          <option value="">Tous les stages</option>
          {stageOptions.map((s) => (
            <option key={s.id} value={s.id}>{s.code} · {formatDateShort(s.start_date)}</option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher nom, email…"
          className="ml-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm w-full sm:w-64"
        />
        {view === 'soumissions' && (
          <>
            <button onClick={() => exportData('csv')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
            <button onClick={() => exportData('pdf')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
          </>
        )}
      </div>

      <SoumissionsTable
        inscriptions={filtered}
        stages={stages}
        lastRelance={lastRelance}
        busy={busy}
        canEdit={isAdmin}
        actions={{
          validate,
          reject,
          relance,
          convocation,
          encaisser,
          facture: envoyerFacture,
          stage: setStageTarget,
          pieces: setPiecesTarget,
          emails: setEmailsTarget,
          remove: softDelete,
        }}
        onSaved={reload}
      />

      <EncaisserDialog
        inscription={encaisserTarget}
        onClose={() => setEncaisserTarget(null)}
        onDone={() => reload()}
      />

      <NewInscriptionDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        stages={stages}
        onCreated={() => { reload(); setTab('all'); }}
      />

      <DossierPiecesDialog
        inscription={piecesTarget}
        open={Boolean(piecesTarget)}
        onClose={() => setPiecesTarget(null)}
      />

      <ChangeStageDialog
        inscription={stageTarget}
        onClose={() => setStageTarget(null)}
        onDone={() => reload()}
      />

      <InscriptionEmailsDialog
        inscriptionId={emailsTarget}
        onClose={() => setEmailsTarget(null)}
      />
      </>
      )}
    </div>
    </PullToRefresh>
  );
}
