import { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Paperclip } from 'lucide-react';
import {
  DOSSIER_EMAIL_KEYS, dossierEmailFallback, buildDossierVars, renderEmailPreview, renderSubject,
} from '@/lib/emailPreview';

const LABELS = {
  validation: "Validation d'inscription",
  convocation: 'Convocation au stage',
  relance: 'Relance de dossier',
};

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

/** Aperçu des emails envoyés au stagiaire, avec les données réelles du dossier. */
export default function InscriptionEmailsDialog({ inscriptionId, onClose }) {
  const [ins, setIns] = useState(null);
  const [stage, setStage] = useState(null);
  const [org, setOrg] = useState(null);
  const [templates, setTemplates] = useState({});
  const [key, setKey] = useState('validation');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!inscriptionId) return undefined;
    let active = true;
    setLoading(true);
    setIns(null);
    (async () => {
      const [record, tplRes, orgRes] = await Promise.all([
        base44.entities.Inscription.get(inscriptionId),
        base44.entities.EmailTemplate.list('-created_date', 100).catch(() => []),
        base44.entities.OrganizationSettings.list('-created_date', 1).catch(() => []),
      ]);
      const st = record?.stage_id
        ? await base44.entities.Stage.get(record.stage_id).catch(() => null)
        : null;
      // Le modèle propre au type de stage prime sur le modèle commun.
      const map = {};
      for (const t of listOf(tplRes)) {
        if (!t?.key || t.is_active === false) continue;
        if (st?.subtype && t.subtype === st.subtype) map[t.key] = t;
        else if (!t.subtype && !map[t.key]) map[t.key] = t;
      }
      if (!active) return;
      setIns(record);
      setStage(st);
      setTemplates(map);
      setOrg(listOf(orgRes)[0] || null);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [inscriptionId]);

  const vars = useMemo(() => (ins ? buildDossierVars(ins, stage) : {}), [ins, stage]);
  const template = useMemo(() => {
    const record = templates[key];
    const fallback = dossierEmailFallback(key);
    return {
      subject: record?.subject || fallback.subject,
      html: record?.html || fallback.html,
      custom: Boolean(record),
    };
  }, [key, templates]);
  const preview = useMemo(() => renderEmailPreview(template.html, vars, org), [template.html, vars, org]);

  return (
    <Dialog open={Boolean(inscriptionId)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Aperçu des emails du dossier</DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-sm text-slate-500">
              {ins.first_name} {ins.last_name} · <span className="font-mono">{ins.reference}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {DOSSIER_EMAIL_KEYS.map((k) => (
                <button
                  key={k}
                  onClick={() => setKey(k)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                    key === k ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {LABELS[k]}
                  <span className="ml-1.5 text-[11px] text-slate-400">{templates[k] ? 'personnalisé' : 'défaut'}</span>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 space-y-1">
              <div><span className="text-slate-400">De :</span> {org?.display_name || 'OFAC'} &lt;{org?.public_email || 'contact@ofacfrance.com'}&gt;</div>
              <div><span className="text-slate-400">À :</span> {ins.email}</div>
              <div><span className="text-slate-400">Objet :</span> <span className="font-medium text-slate-800">{renderSubject(template.subject, vars)}</span></div>
              {key === 'validation' && (
                <div className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                  <Paperclip className="w-3.5 h-3.5" /> Pièce jointe : fiche-inscription-{ins.reference}.pdf
                </div>
              )}
            </div>

            <iframe
              title="Aperçu de l'email"
              sandbox=""
              srcDoc={preview}
              className="w-full h-[460px] rounded-lg border border-slate-200 bg-white"
            />

            <p className="text-xs text-slate-400">
              Aperçu généré avec les données réelles du dossier. Aucun email n'est envoyé depuis cette fenêtre.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}