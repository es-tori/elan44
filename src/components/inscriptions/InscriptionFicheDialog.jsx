import ConvocationPanel from '@/components/inscriptions/ConvocationPanel';
import InscriptionDates from '@/components/inscriptions/InscriptionDates';
import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { openFichePdf } from '@/lib/fichePdf';
import { Loader2, Printer, Save } from 'lucide-react';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);
const EDITABLE = ['text', 'longtext', 'email', 'tel', 'number', 'date', 'select', 'radio', 'checkbox', 'agreement'];

const answerValue = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return v.join(', ');
  return v;
};

/** Modification des informations du dossier reprises sur la fiche d'inscription. */
export default function InscriptionFicheDialog({ inscriptionId, onClose, onSaved }) {
  const { toast } = useToast();
  const [ins, setIns] = useState(null);
  const [fields, setFields] = useState([]);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);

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
      if (!active) return;
      const formFields = (listOf(forms)[0]?.fields || []).filter((f) => EDITABLE.includes(f.type));
      setIns(record);
      setFields(formFields);
      setDraft({
        first_name: record.first_name || '',
        last_name: record.last_name || '',
        email: record.email || '',
        phone: record.phone || '',
        birth_date: record.birth_date || '',
        message: record.message || '',
        answers: { ...(record.answers || {}) },
      });
      setLoading(false);
    })();
    return () => { active = false; };
  }, [inscriptionId]);

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const setAnswer = (id, v) => setDraft((d) => ({ ...d, answers: { ...d.answers, [id]: v } }));

  const save = async () => {
    if (!draft) return;
    if (!draft.first_name.trim() || !draft.last_name.trim() || !draft.email.trim()) {
      toast({ title: 'Champs obligatoires', description: 'Nom, prénom et email sont nécessaires.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await base44.entities.Inscription.update(ins.id, {
        first_name: draft.first_name.trim(),
        last_name: draft.last_name.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        birth_date: draft.birth_date || null,
        message: draft.message,
        answers: draft.answers,
      });
      toast({ title: 'Fiche mise à jour' });
      onSaved?.();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const print = async () => {
    setPrinting(true);
    try {
      await openFichePdf(ins.stage_id, [ins.id]);
    } catch (e) {
      toast({ title: 'Impression impossible', description: e?.response?.data?.error || 'Réessayez dans un instant.', variant: 'destructive' });
    } finally {
      setPrinting(false);
    }
  };

  const renderField = (f) => {
    const value = answerValue(draft.answers[f.id]);
    const id = `fiche-${f.id}`;
    if (f.type === 'longtext') {
      return <textarea id={id} rows={3} value={value} onChange={(e) => setAnswer(f.id, e.target.value)} className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm" />;
    }
    if (f.type === 'select' || f.type === 'radio') {
      return (
        <select id={id} value={value} onChange={(e) => setAnswer(f.id, e.target.value)} className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm">
          <option value="">—</option>
          {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    if (f.type === 'checkbox' || f.type === 'agreement') {
      return (
        <label htmlFor={id} className="flex items-center gap-2 text-sm text-slate-600">
          <input id={id} type="checkbox" checked={value === true || value === 'true'} onChange={(e) => setAnswer(f.id, e.target.checked)} />
          {f.type === 'agreement' ? 'Accepté' : 'Coché'}
        </label>
      );
    }
    const type = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text';
    return <Input id={id} type={type} value={value} onChange={(e) => setAnswer(f.id, e.target.value)} />;
  };

  return (
    <Dialog open={Boolean(inscriptionId)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Fiche d'inscription</DialogTitle>
        </DialogHeader>

        {loading || !draft ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-10 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
          </div>
        ) : (
          <div className="space-y-5">
            <div className="text-sm text-slate-500">
              Dossier <span className="font-mono">{ins.reference}</span> — modifiez les informations reprises sur la fiche.
            </div>

            <InscriptionDates inscription={ins} />
            <ConvocationPanel stageId={ins.stage_id} inscriptionId={ins.id} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fiche-first">Prénom</Label>
                <Input id="fiche-first" value={draft.first_name} onChange={(e) => set('first_name', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fiche-last">Nom</Label>
                <Input id="fiche-last" value={draft.last_name} onChange={(e) => set('last_name', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fiche-email">Email</Label>
                <Input id="fiche-email" type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fiche-phone">Téléphone</Label>
                <Input id="fiche-phone" type="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fiche-birth">Date de naissance</Label>
                <Input id="fiche-birth" type="date" value={draft.birth_date} onChange={(e) => set('birth_date', e.target.value)} />
              </div>
            </div>

            {fields.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fields.map((f) => (
                  <div key={f.id} className={`space-y-1.5 ${f.full_width ? 'sm:col-span-2' : ''}`}>
                    <Label htmlFor={`fiche-${f.id}`}>{f.label}</Label>
                    {renderField(f)}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="fiche-message">Message du stagiaire</Label>
              <textarea
                id="fiche-message"
                rows={3}
                value={draft.message}
                onChange={(e) => set('message', e.target.value)}
                className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <p className="text-xs text-slate-400">
              Les pièces déposées et la signature ne sont pas modifiables ici : elles restent consultables depuis « Pièces ».
            </p>

            <div className="flex flex-wrap gap-2">
              <Button onClick={save} disabled={saving}>
                <Save className="w-4 h-4 mr-1" />{saving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
              <Button variant="outline" onClick={print} disabled={printing}>
                {printing ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Printer className="w-4 h-4 mr-1" />}
                Imprimer la fiche
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}