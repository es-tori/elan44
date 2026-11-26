import { useState, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { formatEUR, formatDateShort, statusColor, statusLabel } from '@/lib/format';
import { useToast } from '@/components/ui/use-toast';
import { Check, X, Mail, Download, Banknote, Trash2, Megaphone, Receipt, Plus, FileCheck, Inbox } from 'lucide-react';
import { downloadCSV, downloadPDF } from '@/lib/exports';
import PullToRefresh from '@/components/PullToRefresh';
import EncaisserDialog from '@/components/inscriptions/EncaisserDialog';
import NewInscriptionDialog from '@/components/inscriptions/NewInscriptionDialog';
import DossierPiecesDialog from '@/components/inscriptions/DossierPiecesDialog';
import InscriptionEmailsDialog from '@/components/inscriptions/InscriptionEmailsDialog';
import InscriptionAnswers from '@/components/inscriptions/InscriptionAnswers';
import StageFiches from '@/components/stages/StageFiches';
import FormBuilder from '@/pages/FormBuilder';

const TABS = [
  { key: 'pending', label: 'En attente' },
  { key: 'validated', label: 'Validées' },
  { key: 'rejected', label: 'Refusées' },
  { key: 'cancelled', label: 'Annulées' },
  { key: 'all', label: 'Toutes' },
];

export default function Inscriptions() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { items, reload, setItems } = useCollection('Inscription', {}, '-created_date', 200);
  const { items: stages } = useCollection('Stage', {}, '-created_date', 200);
  const { items: relances, reload: reloadRelances } = useCollection('Relance', {}, '-sent_date', 500);
  const { toast } = useToast();
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [encaisserTarget, setEncaisserTarget] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const [piecesTarget, setPiecesTarget] = useState(null);
  const [emailsTarget, setEmailsTarget] = useState(null);
  const [view, setView] = useState('dossiers');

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

  const filtered = useMemo(() => {
    let list = tab === 'all' ? activeItems : activeItems.filter((i) => i.status === tab);
    if (q) {
      const s = q.toLowerCase();
      list = list.filter((i) =>
        `${i.first_name} ${i.last_name} ${i.email} ${i.reference || ''}`.toLowerCase().includes(s)
      );
    }
    return list;
  }, [activeItems, tab, q]);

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
      toast({ title: res.data.status === 'failed' ? 'Convocation envoyée (échec email)' : 'Convocation envoyée' });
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
        {view === 'dossiers' && (
          <button
            onClick={() => setNewOpen(true)}
            className="h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />Nouvelle inscription
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[['dossiers', 'Dossiers'], ['reponses', 'Réponses'], ...(isAdmin ? [['fiches', 'Fiches']] : []), ['formulaire', "Formulaire d'inscription"]].map(([k, l]) => (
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
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher nom, email…"
          className="ml-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm w-full sm:w-64"
        />
        {view === 'dossiers' && (
          <>
            <button onClick={() => exportData('csv')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
            <button onClick={() => exportData('pdf')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
          </>
        )}
      </div>

      {view === 'reponses' ? (
        <InscriptionAnswers
          inscriptions={filtered}
          stages={stages}
          canEdit={isAdmin}
          onOpenPieces={setPiecesTarget}
          onSaved={reload}
        />
      ) : (
      <>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Stagiaire</th>
                <th className="text-left font-medium px-5 py-2.5">Stage</th>
                <th className="text-left font-medium px-5 py-2.5">Reçue le</th>
                <th className="text-left font-medium px-5 py-2.5">Paiement</th>
                <th className="text-left font-medium px-5 py-2.5">Statut</th>
                <th className="text-left font-medium px-5 py-2.5">Dernière relance</th>
                <th className="text-left font-medium px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((i) => {
                const lr = lastRelance[i.id];
                const isBusy = busy === i.id;
                return (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                      <div className="text-xs text-slate-500">{i.email}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-600">{stageLabel(i.stage_id)}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(i.created_date)}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
                    </td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">
                      {lr ? (
                        <div>
                          <div>{formatDateShort(lr.sent_date)}</div>
                          {lr.status === 'failed' && <div className="text-xs text-red-500">échec</div>}
                        </div>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex gap-1">
                        {i.status === 'pending' && (
                          <>
                            <button onClick={() => validate(i)} disabled={isBusy} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-green-600 hover:bg-green-50 disabled:opacity-50" title="Valider (envoi email)" aria-label="Valider"><Check className="w-4 h-4" /></button>
                            <button onClick={() => reject(i.id)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Refuser" aria-label="Refuser"><X className="w-4 h-4" /></button>
                          </>
                        )}
                        <button onClick={() => relance(i)} disabled={isBusy} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 disabled:opacity-50" title="Relancer par email" aria-label="Relancer par email"><Mail className="w-4 h-4" /></button>
                        {i.status === 'validated' && (
                          <button onClick={() => convocation(i)} disabled={isBusy} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 disabled:opacity-50" title="Envoyer une convocation" aria-label="Envoyer une convocation"><Megaphone className="w-4 h-4" /></button>
                        )}
                        {(i.contract_amount || 0) - (i.amount_paid || 0) > 0 && (
                          <button onClick={() => encaisser(i)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Encaisser (règlement hors ligne)" aria-label="Encaisser"><Banknote className="w-4 h-4" /></button>
                        )}
                        {(i.contract_amount || 0) > 0 && (i.contract_amount || 0) - (i.amount_paid || 0) <= 0 && (
                          <button onClick={() => envoyerFacture(i)} disabled={isBusy} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50" title="Renvoyer la facture acquittée" aria-label="Renvoyer la facture acquittée"><Receipt className="w-4 h-4" /></button>
                        )}
                        <button onClick={() => setPiecesTarget(i)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="Pièces jointes et signature" aria-label="Pièces jointes et signature"><FileCheck className="w-4 h-4" /></button>
                        <button onClick={() => setEmailsTarget(i.id)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" title="Aperçu des emails du dossier" aria-label="Aperçu des emails du dossier"><Inbox className="w-4 h-4" /></button>
                        <button onClick={() => softDelete(i)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="Supprimer (corbeille 30 j)" aria-label="Supprimer"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">Aucun dossier.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {filtered.map((i) => {
          const lr = lastRelance[i.id];
          const isBusy = busy === i.id;
          return (
            <div key={i.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                  <div className="text-xs text-slate-500">{i.email}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-sm">
                <div><span className="text-slate-400">Stage</span> <span className="font-mono text-slate-600">{stageLabel(i.stage_id)}</span></div>
                <div><span className="text-slate-400">Reçue le</span> <span className="text-slate-600">{formatDateShort(i.created_date)}</span></div>
                <div><span className="text-slate-400">Paiement</span> <span className="text-slate-600">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</span></div>
                <div><span className="text-slate-400">Relance</span> <span className="text-slate-600">{lr ? formatDateShort(lr.sent_date) : '—'}</span></div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                {i.status === 'pending' && (
                  <>
                    <button onClick={() => validate(i)} disabled={isBusy} className="min-h-[44px] px-3 rounded-lg text-green-700 bg-green-50 inline-flex items-center gap-1.5 text-sm disabled:opacity-50"><Check className="w-4 h-4" />Valider</button>
                    <button onClick={() => reject(i.id)} className="min-h-[44px] px-3 rounded-lg text-red-700 bg-red-50 inline-flex items-center gap-1.5 text-sm"><X className="w-4 h-4" />Refuser</button>
                  </>
                )}
                <button onClick={() => relance(i)} disabled={isBusy} className="min-h-[44px] px-3 rounded-lg text-amber-700 bg-amber-50 inline-flex items-center gap-1.5 text-sm disabled:opacity-50"><Mail className="w-4 h-4" />Relancer</button>
                {i.status === 'validated' && (
                  <button onClick={() => convocation(i)} disabled={isBusy} className="min-h-[44px] px-3 rounded-lg text-blue-700 bg-blue-50 inline-flex items-center gap-1.5 text-sm disabled:opacity-50"><Megaphone className="w-4 h-4" />Convocation</button>
                )}
                {(i.contract_amount || 0) - (i.amount_paid || 0) > 0 && (
                  <button onClick={() => encaisser(i)} className="min-h-[44px] px-3 rounded-lg text-emerald-700 bg-emerald-50 inline-flex items-center gap-1.5 text-sm"><Banknote className="w-4 h-4" />Encaisser</button>
                )}
                {(i.contract_amount || 0) > 0 && (i.contract_amount || 0) - (i.amount_paid || 0) <= 0 && (
                  <button onClick={() => envoyerFacture(i)} disabled={isBusy} className="min-h-[44px] px-3 rounded-lg text-slate-600 bg-slate-50 inline-flex items-center gap-1.5 text-sm disabled:opacity-50"><Receipt className="w-4 h-4" />Facture</button>
                )}
                <button onClick={() => setPiecesTarget(i)} className="min-h-[44px] px-3 rounded-lg text-slate-600 bg-slate-50 inline-flex items-center gap-1.5 text-sm"><FileCheck className="w-4 h-4" />Pièces</button>
                <button onClick={() => setEmailsTarget(i.id)} className="min-h-[44px] px-3 rounded-lg text-slate-600 bg-slate-50 inline-flex items-center gap-1.5 text-sm"><Inbox className="w-4 h-4" />Emails</button>
                <button onClick={() => softDelete(i)} className="min-h-[44px] px-3 rounded-lg text-slate-500 bg-slate-50 inline-flex items-center gap-1.5 text-sm"><Trash2 className="w-4 h-4" />Supprimer</button>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && <div className="text-center text-slate-400 py-10">Aucun dossier.</div>}
      </div>
      </>
      )}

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