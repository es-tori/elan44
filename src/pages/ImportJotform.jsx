import React, { useEffect, useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, CheckCircle2, AlertCircle, GitMerge, Trash2, ChevronDown, ChevronRight, FileSpreadsheet, CloudDownload } from 'lucide-react';
import JotformMapper from '@/components/jotform/JotformMapper';

const STATUS_LABELS = {
  pending: 'En attente',
  reviewed: 'Révisé',
  merged: 'Fusionné',
  error: 'Erreur',
};
const STATUS_TONE = {
  pending: 'bg-amber-100 text-amber-700',
  reviewed: 'bg-blue-100 text-blue-700',
  merged: 'bg-emerald-100 text-emerald-700',
  error: 'bg-red-100 text-red-700',
};

export default function ImportJotform() {
  const { toast } = useToast();
  const [tab, setTab] = useState('stage');
  const [stages, setStages] = useState([]);
  const [inscriptions, setInscriptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const [mergingId, setMergingId] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [s, i] = await Promise.all([
        base44.entities.JotformStage.filter({}, { sort: '-created_date', limit: 200 }),
        base44.entities.JotformInscription.filter({}, { sort: '-created_date', limit: 200 }),
      ]);
      setStages(s.items || []);
      setInscriptions(i.items || []);
    } catch (e) {
      toast({ title: 'Erreur de chargement', description: e.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      const res = await base44.functions.invoke('importJotform', {
        file_uri,
        entity_type: tab === 'stage' ? 'stage' : 'inscription'
      });
      toast({ title: 'Import terminé', description: `${res.data?.created || 0} enregistrement(s) importé(s)` });
      await load();
    } catch (err) {
      toast({ title: "Échec de l'import", description: err.response?.data?.error || err.message, variant: 'destructive' });
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const syncFromJotform = async () => {
    setSyncing(true);
    try {
      const res = await base44.functions.invoke('jotformSync', {});
      const d = res.data || {};
      toast({
        title: 'Synchronisation Jotform',
        description: `${d.fetched || 0} récupérée(s) · ${d.created || 0} nouvelle(s) · ${d.updated || 0} mise(s) à jour`,
      });
      setTab('inscription');
      await load();
    } catch (err) {
      toast({ title: 'Échec de la synchronisation', description: err.response?.data?.error || err.message, variant: 'destructive' });
    } finally {
      setSyncing(false);
    }
  };

  const list = tab === 'stage' ? stages : inscriptions;
  const filtered = useMemo(() => list.filter((r) => statusFilter === 'all' || r.import_status === statusFilter), [list, statusFilter]);

  const counts = useMemo(() => {
    const c = { pending: 0, reviewed: 0, merged: 0, error: 0 };
    list.forEach((r) => { c[r.import_status] = (c[r.import_status] || 0) + 1; });
    return c;
  }, [list]);

  const mergeStage = async (rec) => {
    setMergingId(rec.id);
    try {
      let stageId = rec.merged_stage_id;
      if (!stageId && rec.code) {
        const existing = await base44.entities.Stage.filter({ code: rec.code }, { limit: 1 });
        if (existing.items?.length) stageId = existing.items[0].id;
      }
      if (!stageId) {
        const created = await base44.entities.Stage.create({
          code: rec.code || `JOT-${rec.id.slice(-6)}`,
          type: rec.type || 'BAFA',
          subtype: rec.subtype || (rec.type === 'BAFD' ? 'BAFD Formation Générale' : 'BAFA Formation Générale'),
          start_date: rec.start_date,
          end_date: rec.end_date,
          price: rec.price || 0,
          public_label: rec.label || '',
          is_open: false,
        });
        stageId = created.id;
      }
      await base44.entities.JotformStage.update(rec.id, { import_status: 'merged', merged_stage_id: stageId });
      toast({ title: 'Stage fusionné', description: rec.label || rec.code });
      await load();
    } catch (e) {
      toast({ title: 'Fusion échouée', description: e.message, variant: 'destructive' });
    } finally {
      setMergingId(null);
    }
  };

  const mergeInscription = async (rec) => {
    setMergingId(rec.id);
    try {
      let stageId = null;
      if (rec.stage_code) {
        const st = await base44.entities.Stage.filter({ code: rec.stage_code }, { limit: 1 });
        if (st.items?.length) stageId = st.items[0].id;
      }
      if (!stageId && rec.jotform_stage_id) {
        const js = await base44.entities.JotformStage.get(rec.jotform_stage_id).catch(() => null);
        if (js?.merged_stage_id) stageId = js.merged_stage_id;
      }
      const created = await base44.entities.Inscription.create({
        reference: rec.reference || `JOT-${rec.id.slice(-6)}`,
        stage_id: stageId || '',
        first_name: rec.first_name || '',
        last_name: rec.last_name || '',
        email: rec.email || '',
        phone: rec.phone || '',
        birth_date: rec.birth_date || '',
        status: rec.status || 'pending',
        contract_amount: rec.contract_amount || 0,
        amount_paid: rec.amount_paid || 0,
      });
      await base44.entities.JotformInscription.update(rec.id, { import_status: 'merged', merged_inscription_id: created.id });
      toast({ title: 'Inscription fusionnée', description: `${rec.first_name || ''} ${rec.last_name || ''}`.trim() });
      await load();
    } catch (e) {
      toast({ title: 'Fusion échouée', description: e.message, variant: 'destructive' });
    } finally {
      setMergingId(null);
    }
  };

  const markReviewed = async (rec) => {
    const Entity = tab === 'stage' ? base44.entities.JotformStage : base44.entities.JotformInscription;
    await Entity.update(rec.id, { import_status: 'reviewed' });
    await load();
  };

  const removeRecord = async (rec) => {
    const Entity = tab === 'stage' ? base44.entities.JotformStage : base44.entities.JotformInscription;
    await Entity.delete(rec.id);
    await load();
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const allFilteredSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const selectAllFiltered = (checked) => setSelected(checked ? new Set(filtered.map((r) => r.id)) : new Set());
  const bulkDelete = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    if (!window.confirm(`Supprimer ${ids.length} enregistrement(s) sélectionné(s) ?`)) return;
    const Entity = tab === 'stage' ? base44.entities.JotformStage : base44.entities.JotformInscription;
    await Entity.deleteMany({ id: { $in: ids } });
    setSelected(new Set());
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Import Jotform</h1>
        <p className="text-sm text-slate-500 mt-1">
          Importez les stages et inscriptions depuis Jotform dans une zone dédiée, révisez-les, puis fusionnez-les dans Élan.
        </p>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200">
        {[
          { key: 'stage', label: 'Stages' },
          { key: 'inscription', label: 'Inscriptions' },
          { key: 'mapper', label: 'Mapper & Intégrer' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setStatusFilter('all'); setExpanded(null); setSelected(new Set()); }}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.key ? 'border-amber-500 text-amber-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
            <span className="ml-2 text-xs text-slate-400">{t.key === 'stage' ? stages.length : t.key === 'mapper' ? inscriptions.filter((r) => r.import_status !== 'merged').length : inscriptions.length}</span>
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer">
            <input type="file" accept=".csv,.xlsx,.xls,.json" className="hidden" onChange={handleFile} disabled={importing} />
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 disabled:opacity-50">
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Importer un fichier (CSV/Excel)
            </span>
          </label>
          <Button onClick={syncFromJotform} disabled={syncing} variant="outline" className="gap-2">
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
            Synchroniser depuis Jotform (API)
          </Button>
          <span className="text-xs text-slate-400">Les fichiers sont stockés de façon privée (stored privately).</span>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          L'extraction lit automatiquement les colonnes Jotform. Les champs non reconnus sont conservés dans « données brutes ».
        </p>
      </div>

      {tab === 'mapper' ? (
        <JotformMapper records={inscriptions.filter((r) => r.import_status !== 'merged')} onDone={load} />
      ) : (
      <>
      <div className="flex items-center gap-2 flex-wrap">
        {['all', 'pending', 'reviewed', 'merged', 'error'].map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {s === 'all' ? 'Tous' : STATUS_LABELS[s]}
            {s !== 'all' && counts[s] > 0 && <span className="ml-1.5 opacity-60">{counts[s]}</span>}
          </button>
        ))}
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl">
          <span className="text-sm font-medium text-red-700">{selected.size} sélectionné(s)</span>
          <Button size="sm" variant="destructive" onClick={bulkDelete}>
            <Trash2 className="w-4 h-4" /> Supprimer la sélection
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Annuler</Button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            <FileSpreadsheet className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            Aucun enregistrement {statusFilter !== 'all' ? STATUS_LABELS[statusFilter]?.toLowerCase() : ''}. Importez un fichier pour commencer.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            <div className="flex items-center gap-3 px-4 py-2 bg-slate-50 border-b border-slate-100">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={(e) => selectAllFiltered(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-xs font-medium text-slate-500">
                {filtered.length} enregistrement(s){selected.size > 0 ? ` · ${selected.size} sélectionné(s)` : ''}
              </span>
            </div>
            {filtered.map((rec) => (
              <div key={rec.id}>
                <div className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={selected.has(rec.id)}
                    onChange={() => toggleSelect(rec.id)}
                    className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <button onClick={() => setExpanded(expanded === rec.id ? null : rec.id)} className="text-slate-400 hover:text-slate-600">
                    {expanded === rec.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    {tab === 'stage' ? (
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900 truncate">{rec.label || rec.code || '(sans titre)'}</span>
                        {rec.code && <span className="text-xs text-slate-400">{rec.code}</span>}
                        {rec.is_old && <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">ancien</span>}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900 truncate">{`${rec.first_name || ''} ${rec.last_name || ''}`.trim() || '(sans nom)'}</span>
                        {rec.email && <span className="text-xs text-slate-400 truncate">{rec.email}</span>}
                        {rec.stage_code && <span className="text-xs text-slate-400">· {rec.stage_code}</span>}
                      </div>
                    )}
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_TONE[rec.import_status] || 'bg-slate-100'}`}>
                    {STATUS_LABELS[rec.import_status] || rec.import_status}
                  </span>
                  <div className="flex items-center gap-1">
                    {rec.import_status === 'pending' && (
                      <Button size="sm" variant="ghost" onClick={() => markReviewed(rec)} title="Marquer révisé">
                        <CheckCircle2 className="w-4 h-4 text-slate-500" />
                      </Button>
                    )}
                    {rec.import_status !== 'merged' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={mergingId === rec.id}
                        onClick={() => (tab === 'stage' ? mergeStage(rec) : mergeInscription(rec))}
                        title="Fusionner dans Élan"
                      >
                        {mergingId === rec.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4 text-emerald-600" />}
                      </Button>
                    )}
                    {rec.import_status === 'merged' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                    <Button size="sm" variant="ghost" onClick={() => removeRecord(rec)} title="Supprimer">
                      <Trash2 className="w-4 h-4 text-slate-400" />
                    </Button>
                  </div>
                </div>
                {expanded === rec.id && (
                  <div className="px-4 pb-4 pl-11">
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs mb-3">
                      {tab === 'stage' ? (
                        <>
                          <Field label="Type" value={rec.type} />
                          <Field label="Sous-type" value={rec.subtype} />
                          <Field label="Début" value={rec.start_date} />
                          <Field label="Fin" value={rec.end_date} />
                          <Field label="Prix" value={rec.price != null ? `${rec.price} €` : ''} />
                          <Field label="Stage Élan lié" value={rec.merged_stage_id || '—'} />
                        </>
                      ) : (
                        <>
                          <Field label="Référence" value={rec.reference} />
                          <Field label="Téléphone" value={rec.phone} />
                          <Field label="Naissance" value={rec.birth_date} />
                          <Field label="Statut" value={rec.status} />
                          <Field label="Montant" value={rec.contract_amount != null ? `${rec.contract_amount} €` : ''} />
                          <Field label="Payé" value={rec.amount_paid != null ? `${rec.amount_paid} €` : ''} />
                        </>
                      )}
                    </div>
                    <div className="text-xs">
                      <div className="text-slate-400 mb-1">Données brutes Jotform :</div>
                      <pre className="bg-slate-50 border border-slate-100 rounded-lg p-3 overflow-x-auto text-[11px] text-slate-600 max-h-48">
                        {JSON.stringify(rec.raw_payload || {}, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div className="text-slate-400">{label}</div>
      <div className="text-slate-700 truncate">{value || '—'}</div>
    </div>
  );
}