import ConvocationPanel from '@/components/inscriptions/ConvocationPanel';
import InscriptionDates from '@/components/inscriptions/InscriptionDates';
import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDateShort, statusColor, statusLabel } from '@/lib/format';
import { Loader2 } from 'lucide-react';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

const display = (v) => {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');
  if (typeof v === 'object') return '';
  if (v === true) return 'Oui';
  if (v === false) return 'Non';
  return String(v);
};

const Row = ({ label, value }) => (
  <div className="space-y-0.5">
    <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
    <div className="text-base text-slate-900 break-words">{value || '—'}</div>
  </div>
);

/** Aperçu agrandi d'une fiche d'inscription, sans quitter la page. */
export default function FicheViewDialog({ inscriptionId, onClose }) {
  const [ins, setIns] = useState(null);
  const [stage, setStage] = useState(null);
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!inscriptionId) return undefined;
    let active = true;
    setLoading(true);
    setIns(null);
    (async () => {
      const [record, forms] = await Promise.all([
        base44.entities.Inscription.get(inscriptionId),
        base44.entities.InscriptionForm.filter({ is_active: true, is_default: true }, '-created_date', 1),
      ]);
      const stageRecord = record.stage_id
        ? await base44.entities.Stage.get(record.stage_id).catch(() => null)
        : null;
      if (!active) return;
      setIns(record);
      setStage(stageRecord);
      setFields(listOf(forms)[0]?.fields || []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [inscriptionId]);

  const answers = fields
    .map((f) => ({ id: f.id, label: f.label || 'Question', value: display(ins?.answers?.[f.id]) }))
    .filter((a) => a.value);

  return (
    <Dialog open={Boolean(inscriptionId)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">
            Fiche d'inscription{ins?.reference ? ` — ${ins.reference}` : ''}
          </DialogTitle>
        </DialogHeader>

        {loading || !ins ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-16 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-8">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
              <div>
                <div className="text-lg font-semibold text-slate-900">
                  {ins.first_name} {ins.last_name}
                </div>
                <div className="text-sm text-slate-500">
                  {stage ? `${stage.code} · du ${formatDateShort(stage.start_date)} au ${formatDateShort(stage.end_date)}` : 'Stage non renseigné'}
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusColor(ins.status)}`}>
                {statusLabel(ins.status)}
              </span>
            </div>

            <InscriptionDates inscription={ins} />
            <ConvocationPanel stageId={ins.stage_id} inscriptionId={ins.id} />

            <section className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Stagiaire</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                <Row label="Prénom" value={ins.first_name} />
                <Row label="Nom" value={ins.last_name} />
                <Row label="Email" value={ins.email} />
                <Row label="Téléphone" value={ins.phone} />
                <Row label="Date de naissance" value={ins.birth_date ? formatDateShort(ins.birth_date) : ''} />
              </div>
            </section>

            {answers.length > 0 && (
              <section className="space-y-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Réponses au formulaire</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                  {answers.map((a) => <Row key={a.id} label={a.label} value={a.value} />)}
                </div>
              </section>
            )}

            {ins.message ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Message du stagiaire</h3>
                <p className="text-base text-slate-900 whitespace-pre-line">{ins.message}</p>
              </section>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}