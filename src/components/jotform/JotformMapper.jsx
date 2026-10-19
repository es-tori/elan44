import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Loader2, GitMerge } from 'lucide-react';

const TARGETS = [
  { key: 'ignore', label: '— Ignorer —' },
  { key: 'first_name', label: 'Inscription · Prénom' },
  { key: 'last_name', label: 'Inscription · Nom' },
  { key: 'email', label: 'Inscription · Email' },
  { key: 'phone', label: 'Inscription · Téléphone' },
  { key: 'birth_date', label: 'Inscription · Date de naissance' },
  { key: 'message', label: 'Inscription · Message' },
  { key: 'status', label: 'Inscription · Statut' },
  { key: 'contract_amount', label: 'Inscription · Montant contrat' },
  { key: 'amount_paid', label: 'Inscription · Montant payé' },
  { key: 'stage_code', label: 'Stage · Code' },
  { key: 'stage_label', label: 'Stage · Nom public' },
  { key: 'stage_type', label: 'Stage · Type (BAFA/BAFD)' },
  { key: 'stage_subtype', label: 'Stage · Sous-type' },
  { key: 'stage_start_date', label: 'Stage · Date de début' },
  { key: 'stage_end_date', label: 'Stage · Date de fin' },
  { key: 'stage_price', label: 'Stage · Prix' },
];

const GUESSES = [
  ['first_name', ['prenom', 'prénom', 'first name', 'firstname']],
  ['last_name', ['nom de famille', 'last name', 'lastname', 'surname', 'nom']],
  ['email', ['email', 'e-mail', 'courriel']],
  ['phone', ['telephone', 'téléphone', 'tel', 'phone', 'mobile', 'portable', 'gsm']],
  ['birth_date', ['naissance', 'birth', 'date de naissance', 'birthday']],
  ['stage_code', ['stage', 'session', 'code', 'formation', 'formule', 'choix']],
  ['stage_start_date', ['début', 'start', 'date de début']],
  ['stage_end_date', ['fin', 'end', 'date de fin']],
  ['stage_price', ['prix', 'price', 'tarif', 'coût', 'cout']],
  ['contract_amount', ['montant', 'amount', 'total', 'à payer', 'a payer']],
];

function guess(label) {
  const l = (label || '').toLowerCase();
  for (const [key, needles] of GUESSES) if (needles.some((n) => l.includes(n))) return key;
  return 'ignore';
}

function normDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function answerVal(a) {
  const ans = a?.answer;
  if (ans == null) return '';
  if (Array.isArray(ans)) return ans.join(', ');
  if (typeof ans === 'object') return JSON.stringify(ans);
  return String(ans);
}

export default function JotformMapper({ records, onDone }) {
  const { toast } = useToast();
  const [stages, setStages] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [mapping, setMapping] = useState({});
  const [integrating, setIntegrating] = useState(false);
  const [targetMode, setTargetMode] = useState('auto');
  const [existingStageId, setExistingStageId] = useState('');

  useEffect(() => {
    base44.entities.Stage.filter({}, { limit: 200, fields: ['code', 'type', 'subtype', 'start_date', 'end_date', 'public_label'] })
      .then((r) => setStages(r.items || []))
      .catch(() => {});
  }, []);

  const fields = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      const answers = r.raw_payload?.answers || {};
      Object.entries(answers).forEach(([k, a]) => {
        if (!map.has(k)) map.set(k, { id: k, label: a.text || a.name || k, sample: answerVal(a) });
      });
    });
    return Array.from(map.values());
  }, [records]);

  useEffect(() => {
    if (fields.length && Object.keys(mapping).length === 0) {
      const m = {};
      fields.forEach((f) => { m[f.id] = guess(f.label); });
      setMapping(m);
    }
  }, [fields]);

  const setField = (id, target) => setMapping((prev) => ({ ...prev, [id]: target }));

  const buildValues = (rec) => {
    const answers = rec.raw_payload?.answers || {};
    const v = {};
    Object.entries(answers).forEach(([k, a]) => {
      const target = mapping[k];
      if (!target || target === 'ignore') return;
      const raw = answerVal(a);
      if (!raw) return;
      if (['contract_amount', 'amount_paid', 'stage_price'].includes(target)) {
        const n = parseFloat(String(raw).replace(',', '.').replace(/[^\d.-]/g, ''));
        if (!isNaN(n)) v[target] = n;
      } else if (['birth_date', 'stage_start_date', 'stage_end_date'].includes(target)) {
        const d = normDate(raw);
        if (d) v[target] = d;
      } else {
        v[target] = raw;
      }
    });
    return v;
  };

  const toggle = (id) => setSelected((prev) => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const allSel = records.length > 0 && records.every((r) => selected.has(r.id));
  const selectAll = (chk) => setSelected(chk ? new Set(records.map((r) => r.id)) : new Set());

  const integrate = async () => {
    const recs = records.filter((r) => selected.has(r.id));
    if (!recs.length) return;
    setIntegrating(true);
    try {
      const stageByCode = new Map();
      let fixedStageId = null;

      if (targetMode === 'existing') {
        if (!existingStageId) { toast({ title: 'Choisissez un stage cible', variant: 'destructive' }); setIntegrating(false); return; }
        fixedStageId = existingStageId;
      } else if (targetMode === 'new') {
        const v = buildValues(recs[0]);
        if (!v.stage_start_date || !v.stage_end_date) {
          toast({ title: 'Création de stage impossible', description: 'Mappez les dates de début et fin du stage.', variant: 'destructive' });
          setIntegrating(false); return;
        }
        const created = await base44.entities.Stage.create({
          code: v.stage_code || `JOT-${Date.now().toString().slice(-6)}`,
          type: v.stage_type || 'BAFA',
          subtype: v.stage_subtype || (v.stage_type === 'BAFD' ? 'BAFD Formation Générale' : 'BAFA Formation Générale'),
          start_date: v.stage_start_date,
          end_date: v.stage_end_date,
          price: v.stage_price || 0,
          public_label: v.stage_label || '',
          is_open: false,
        });
        fixedStageId = created.id;
      } else {
        const codes = [...new Set(recs.map((r) => buildValues(r).stage_code).filter(Boolean))];
        if (codes.length) {
          const existing = await base44.entities.Stage.filter({ code: { $in: codes } }, { limit: codes.length });
          (existing.items || []).forEach((s) => stageByCode.set(s.code, s.id));
          const toCreate = [];
          codes.forEach((c) => {
            if (!stageByCode.has(c)) {
              const v = buildValues(recs.find((r) => buildValues(r).stage_code === c));
              if (v.stage_start_date && v.stage_end_date) {
                toCreate.push({
                  code: c,
                  type: v.stage_type || 'BAFA',
                  subtype: v.stage_subtype || (v.stage_type === 'BAFD' ? 'BAFD Formation Générale' : 'BAFA Formation Générale'),
                  start_date: v.stage_start_date,
                  end_date: v.stage_end_date,
                  price: v.stage_price || 0,
                  public_label: v.stage_label || '',
                  is_open: false,
                });
              }
            }
          });
          if (toCreate.length) {
            const createdStages = await base44.entities.Stage.bulkCreate(toCreate);
            const arr = Array.isArray(createdStages) ? createdStages : (createdStages.records || []);
            arr.forEach((s, i) => { stageByCode.set(toCreate[i].code, s.id); });
          }
        }
      }

      const insRecords = recs.map((rec) => {
        const v = buildValues(rec);
        const stageId = fixedStageId || (v.stage_code ? stageByCode.get(v.stage_code) : null) || '';
        return {
          reference: rec.reference || `JOT-${rec.id.slice(-6)}`,
          stage_id: stageId,
          first_name: v.first_name || '',
          last_name: v.last_name || '',
          email: v.email || '',
          phone: v.phone || '',
          birth_date: v.birth_date || '',
          message: v.message || '',
          status: v.status || 'pending',
          contract_amount: v.contract_amount || 0,
          amount_paid: v.amount_paid || 0,
        };
      });

      const created = await base44.entities.Inscription.bulkCreate(insRecords);
      const createdArr = Array.isArray(created) ? created : (created.records || []);
      const updates = recs.map((rec, i) => ({
        id: rec.id,
        import_status: 'merged',
        merged_inscription_id: createdArr[i]?.id || '',
      }));
      if (updates.length) await base44.entities.JotformInscription.bulkUpdate(updates);

      toast({ title: 'Intégration terminée', description: `${recs.length} inscription(s) intégrée(s)` });
      setSelected(new Set());
      onDone?.();
    } catch (e) {
      toast({ title: "Échec de l'intégration", description: e.message, variant: 'destructive' });
    } finally {
      setIntegrating(false);
    }
  };

  if (!records.length) {
    return <div className="p-8 text-center text-sm text-slate-400">Aucune inscription à mapper. Synchronisez ou importez d'abord des soumissions Jotform.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Association des champs Jotform → Élan</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {fields.map((f) => (
            <div key={f.id} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800 truncate">{f.label}</div>
                <div className="text-xs text-slate-400 truncate">Ex : {f.sample || '—'}</div>
              </div>
              <select
                value={mapping[f.id] || 'ignore'}
                onChange={(e) => setField(f.id, e.target.value)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
              >
                {TARGETS.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Stage cible</h3>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={targetMode === 'auto'} onChange={() => setTargetMode('auto')} />
            Auto (par code stage)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={targetMode === 'existing'} onChange={() => setTargetMode('existing')} />
            Stage existant
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={targetMode === 'new'} onChange={() => setTargetMode('new')} />
            Créer un nouveau stage
          </label>
          {targetMode === 'existing' && (
            <select value={existingStageId} onChange={(e) => setExistingStageId(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="">— Choisir —</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>{s.code} · {s.public_label || s.subtype}</option>
              ))}
            </select>
          )}
        </div>
        <p className="text-xs text-slate-500 mt-2">
          {targetMode === 'auto' && 'Rattachement au stage dont le code correspond ; sinon création d’un nouveau stage à partir des champs stage mappés.'}
          {targetMode === 'existing' && 'Toutes les inscriptions sélectionnées seront rattachées au stage choisi.'}
          {targetMode === 'new' && 'Un nouveau stage est créé à partir des champs stage mappés (dates requises), puis les inscriptions y sont rattachées.'}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={allSel} onChange={(e) => selectAll(e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-amber-600" />
          <span className="text-sm text-slate-600">{selected.size} / {records.length} sélectionnée(s)</span>
        </div>
        <Button onClick={integrate} disabled={integrating || selected.size === 0} className="gap-2">
          {integrating ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
          Intégrer {selected.size > 0 ? `(${selected.size})` : ''}
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-100">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-slate-500">
                <input type="checkbox" checked={allSel} onChange={(e) => selectAll(e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-amber-600" />
              </th>
              {fields.map((f) => (
                <th key={f.id} className="px-3 py-2 text-left font-medium text-slate-500 whitespace-nowrap">{f.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((rec) => (
              <tr key={rec.id} className={selected.has(rec.id) ? 'bg-amber-50' : 'hover:bg-slate-50'}>
                <td className="px-3 py-2">
                  <input type="checkbox" checked={selected.has(rec.id)} onChange={() => toggle(rec.id)} className="w-4 h-4 rounded border-slate-300 text-amber-600" />
                </td>
                {fields.map((f) => {
                  const a = rec.raw_payload?.answers?.[f.id];
                  return <td key={f.id} className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-xs truncate">{answerVal(a) || '—'}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}