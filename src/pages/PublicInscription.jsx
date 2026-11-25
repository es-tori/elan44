import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import OrgLogo from '@/components/OrgLogo';
import { formatEUR, formatDate } from '@/lib/format';
import { CheckCircle2, ArrowLeft, Lock } from 'lucide-react';
import InstallmentConsent from '@/components/InstallmentConsent';
import MobileSelect from '@/components/ui/mobile-select';
import FormFileField from '@/components/inscriptions/FormFileField';
import SignaturePad from '@/components/inscriptions/SignaturePad';
import { CONSENT_VERSION } from '@/lib/installments';
import { resolveForm } from '@/lib/formConditions';

export default function PublicInscription() {
  const { items: stages } = useCollection('Stage', { is_open: true }, 'start_date', 100);
  const { items: lieux } = useCollection('Lieu', {}, '-created_date', 100);
  const { items: forms } = useCollection('InscriptionForm', { is_active: true, is_default: true }, '-created_date', 1);
  const { items: payMethods } = useCollection('PaymentMethod', { is_active: true }, 'order', 50);
  const defaultForm = forms[0];

  // Même règle de fermeture que le serveur : une session ferme la veille au
  // soir du premier jour, même si elle reste marquée « ouverte » côté bureau.
  // Sinon elle est proposée ici mais refusée à l'envoi du dossier.
  const openStages = useMemo(() => stages.filter((s) => {
    if (!s.is_open) return false;
    if (!s.start_date) return true;
    return new Date(new Date(s.start_date).getTime() - 60 * 1000) > new Date();
  }), [stages]);
  const extraFields = (defaultForm?.fields || []).filter((f) => !['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'].includes(f.id));

  const { toast } = useToast();
  const [step, setStep] = useState('choose');
  const [stage, setStage] = useState(null);
  const [stageType, setStageType] = useState('');
  const [saving, setSaving] = useState(false);
  const [ref, setRef] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const startedAt = useRef(Date.now());
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '', birth_date: '', payment_method: '' });
  const [dynamic, setDynamic] = useState({});
  const [consents, setConsents] = useState({});
  const [installmentConsent, setInstallmentConsent] = useState(false);
  const [uploads, setUploads] = useState({});
  const [signatures, setSignatures] = useState({});
  const sessionRef = useRef('');
  const sigUploadsRef = useRef({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Session temporaire de dépôt : chaque pièce y est rattachée côté serveur,
  // ce qui permet de refuser une pièce venue d'un autre dossier.
  const ensureSession = async () => {
    if (sessionRef.current) return sessionRef.current;
    const res = await base44.functions.invoke('publicInscription', { action: 'upload_session' });
    if (res.data?.error) throw new Error(res.data.error);
    sessionRef.current = res.data.session_id;
    return sessionRef.current;
  };

  useEffect(() => {
    if (!form.payment_method && payMethods.length) set('payment_method', payMethods[0].key);
  }, [payMethods.length]);

  const lieu = (id) => lieux.find((l) => l.id === id);

  // Moteur unique de conditions : mêmes règles que l'aperçu et la validation
  // serveur. Une question masquée ne bloque pas l'envoi et ne transmet rien.
  const resolved = resolveForm(defaultForm, {
    values: dynamic,
    payment_method: form.payment_method,
    stage: stage ? { id: stage.id, type: stage.type, subtype: stage.subtype, start_date: stage.start_date } : null,
    birth_date: form.birth_date,
  });
  const visibleExtras = extraFields.filter((f) => resolved.visible[f.id] !== false);
  const isRequired = (f) => resolved.required[f.id] === true;

  // Une question masquée perd sa réponse et ses pièces ; une option devenue
  // indisponible est désélectionnée. Rien d'inactif n'est transmis.
  const resolvedKey = JSON.stringify({ v: resolved.visible, o: resolved.allowedOptions });
  useEffect(() => {
    setDynamic((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const field of extraFields) {
        if (resolved.visible[field.id] === false) {
          if (field.id in next) { delete next[field.id]; changed = true; }
          continue;
        }
        const allowed = resolved.allowedOptions[field.id];
        if (!allowed) continue;
        if (Array.isArray(next[field.id])) {
          const kept = next[field.id].filter((v) => allowed.includes(v));
          if (kept.length !== next[field.id].length) { next[field.id] = kept; changed = true; }
        } else if (typeof next[field.id] === 'string' && next[field.id] && !allowed.includes(next[field.id])) {
          next[field.id] = '';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setUploads((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const field of extraFields) {
        if (resolved.visible[field.id] === false && field.id in next) { delete next[field.id]; changed = true; }
      }
      return changed ? next : prev;
    });
    setSignatures((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const field of extraFields) {
        if (resolved.visible[field.id] === false && field.id in next) { delete next[field.id]; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [resolvedKey]);

  const submit = async (e) => {
    e.preventDefault();
    if (!stage) return;
    const selectedPm = payMethods.find((m) => m.key === form.payment_method);
    if (selectedPm && selectedPm.type === 'stripe' && Number(selectedPm.installments || 1) > 1 && !installmentConsent) {
      toast({ title: 'Consentement requis', description: 'Veuillez accepter les prélèvements automatiques pour le paiement en 3 fois.', variant: 'destructive' });
      return;
    }
    const missing = visibleExtras.find((f) => {
      if (!isRequired(f)) return false;
      if (f.type === 'file') return !(uploads[f.id] || []).length;
      if (f.type === 'signature') return !signatures[f.id];
      return false;
    });
    if (missing) {
      toast({ title: 'Pièce manquante', description: `« ${missing.label} » est obligatoire.`, variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const consentList = Object.entries(consents).filter(([, v]) => v).map(([k]) => ({ purpose: k, version: '1' }));
      const hasPieces = visibleExtras.some((f) => f.type === 'file' || f.type === 'signature');
      const sessionId = hasPieces ? await ensureSession() : '';

      const files = {};
      visibleExtras.forEach((f) => {
        if (f.type === 'file' && (uploads[f.id] || []).length) files[f.id] = uploads[f.id].map((u) => u.id);
      });

      // Signature manuscrite : image PNG stockée en privé et rattachée au dossier.
      for (const f of visibleExtras.filter((x) => x.type === 'signature' && signatures[x.id])) {
        if (sigUploadsRef.current[f.id]) {
          files[f.id] = [sigUploadsRef.current[f.id]];
          continue;
        }
        const blob = await (await fetch(signatures[f.id])).blob();
        const file = new File([blob], `signature-${f.id}.png`, { type: 'image/png' });
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        const reg = await base44.functions.invoke('publicInscription', {
          action: 'register_upload',
          session_id: sessionId,
          field_id: f.id,
          file_uri,
          file_name: file.name,
          mime: 'image/png',
          size: file.size,
        });
        if (reg.data?.error) throw new Error(reg.data.error);
        sigUploadsRef.current[f.id] = reg.data.id;
        files[f.id] = [reg.data.id];
      }

      // Seules les réponses actives partent : questions visibles et options
      // encore disponibles (calculées par le moteur de conditions).
      const answers = {};
      visibleExtras.forEach((f) => {
        const value = resolved.values[f.id];
        if (value !== undefined) answers[f.id] = value;
      });

      const res = await base44.functions.invoke('publicInscription', {
        action: 'create',
        stage_id: stage.id,
        first_name: form.first_name,
        last_name: form.last_name,
        email: form.email,
        phone: form.phone,
        birth_date: form.birth_date,
        payment_method: form.payment_method,
        answers,
        files,
        session_id: sessionId || undefined,
        consents: consentList,
        started_at: startedAt.current,
        hp: honeypot,
      });
      if (res.data?.error) throw new Error(res.data.error);
      const insId = res.data.id;
      const selected = payMethods.find((m) => m.key === form.payment_method);
      if (selected?.type === 'stripe') {
        const pay = await base44.functions.invoke('stripePayment', { action: 'public_create_session', reference: res.data.reference, email: form.email, access_token: res.data.access_token, consent: installmentConsent, consent_version: CONSENT_VERSION });
        if (pay.data?.url) { window.location.href = pay.data.url; return; }
        throw new Error(pay.data?.error || 'Stripe non configuré');
      }
      setRef(res.data.reference);
      setAccessToken(res.data.access_token || '');
      setStep('done');
    } catch (err) {
      // Le serveur renvoie la raison exacte du refus : on l'affiche telle quelle.
      toast({ title: 'Inscription non envoyée', description: err?.response?.data?.error || err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const renderField = (f) => {
    const val = dynamic[f.id] || '';
    const options = resolved.allowedOptions[f.id] ?? f.options ?? [];
    const setD = (v) => setDynamic((d) => ({ ...d, [f.id]: v }));
    if (f.type === 'file') return (
      <FormFileField
        field={f}
        value={uploads[f.id] || []}
        onChange={(next) => setUploads((u) => ({ ...u, [f.id]: next }))}
        ensureSession={ensureSession}
        disabled={saving}
      />
    );
    if (f.type === 'signature') return (
      <SignaturePad
        value={signatures[f.id] || null}
        onChange={(v) => setSignatures((s) => ({ ...s, [f.id]: v }))}
        disabled={saving}
      />
    );
    if (f.type === 'longtext') return <Textarea value={val} onChange={(e) => setD(e.target.value)} required={isRequired(f)} rows={3} />;
    if (f.type === 'select') return (
      <MobileSelect value={val} onChange={setD} placeholder="—" className="h-10" options={[{ value: '', label: '—' }, ...options.map((o) => ({ value: o, label: o }))]} />
    );
    if (f.type === 'radio') return options.map((o) => (
      <label key={o} className="flex items-center gap-2 text-sm text-slate-700"><input type="radio" name={f.id} value={o} checked={val === o} onChange={() => setD(o)} required={isRequired(f)} /> {o}</label>
    ));
    if (f.type === 'checkbox') return options.map((o) => {
      const arr = val || [];
      return <label key={o} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={arr.includes(o)} onChange={(e) => setD(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} /> {o}</label>;
    });
    if (f.type === 'agreement') return (
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={consents[f.label] || false} onChange={(e) => setConsents((c) => ({ ...c, [f.label]: e.target.checked }))} required={isRequired(f)} className="mt-0.5" />
        <span>{f.label}{f.agreement_url && <> — <a href={f.agreement_url} target="_blank" rel="noreferrer" className="text-amber-600 hover:underline">consulter</a></>}</span>
      </label>
    );
    return <Input type={f.type === 'tel' ? 'tel' : f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} value={val} onChange={(e) => setD(e.target.value)} required={isRequired(f)} />;
  };

  return (
    <div className="palette-light min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <Link to="/" className="flex items-center gap-2.5"><OrgLogo className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        {step === 'choose' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">S'inscrire à une formation</h1>
              <p className="text-slate-500 mt-1">Choisissez une session ouverte.</p>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Type de formation</Label>
                <MobileSelect value={stageType} onChange={(v) => { setStageType(v); setStage(null); }} placeholder="—" className="h-10"
                  options={[{ value: '', label: '— Sélectionnez —' }, { value: 'BAFA', label: 'BAFA' }, { value: 'BAFD', label: 'BAFD' }]} />
              </div>
              {stageType && openStages.filter((s) => s.type === stageType).map((s) => (
                <button key={s.id} onClick={() => { setStage(s); setStep('form'); }} className="w-full text-left bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300 hover:ring-2 hover:ring-amber-400/20 transition">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono text-xs text-slate-500">{s.code}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{s.public_label || s.subtype}</div>
                      <div className="text-sm text-slate-500 mt-1">{formatDate(s.start_date)} → {formatDate(s.end_date)} · {s.housing}</div>
                      {lieu(s.lieu_id) && <div className="text-sm text-slate-500">{lieu(s.lieu_id).name}, {lieu(s.lieu_id).region}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-semibold tabular-nums text-slate-900">{formatEUR(s.price)}</div>
                      <div className="text-xs text-slate-400">{s.capacity ? 'Places limitées' : 'Places illimitées'}</div>
                    </div>
                  </div>
                </button>
              ))}
              {stageType && openStages.filter((s) => s.type === stageType).length === 0 && <div className="text-center text-slate-400 py-10">Aucune session ouverte pour ce type.</div>}
              {!stageType && <div className="text-center text-slate-400 py-10">Sélectionnez un type de formation pour voir les sessions.</div>}
            </div>
            <Link to="/inscription/suivi" className="block text-center text-sm text-amber-600 font-medium hover:underline">Suivre un dossier déjà déposé</Link>
          </div>
        )}

        {step === 'form' && stage && (
          <form onSubmit={submit} className="space-y-6">
            <input
              type="text"
              name="hp"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="hidden"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />
            <button type="button" onClick={() => setStep('choose')} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="w-4 h-4" /> Choisir une autre session</button>
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="font-mono text-xs text-slate-500">{stage.code}</div>
              <div className="font-semibold text-slate-900">{stage.public_label || stage.subtype}</div>
              <div className="text-sm text-slate-500 mt-1">{formatDate(stage.start_date)} → {formatDate(stage.end_date)} · {formatEUR(stage.price)}</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900">Votre identité</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5"><Label>Prénom *</Label><Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} required /></div>
                <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} required /></div>
                <div className="space-y-1.5 col-span-2"><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></div>
                <div className="space-y-1.5"><Label>Téléphone *</Label><Input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} required /></div>
                <div className="space-y-1.5"><Label>Date de naissance *</Label><Input type="date" value={form.birth_date} onChange={(e) => set('birth_date', e.target.value)} required /></div>
              </div>
            </div>

            {visibleExtras.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
                <h2 className="font-semibold text-slate-900">{defaultForm.title || 'Informations complémentaires'}</h2>
                <div className="grid grid-cols-2 gap-4">
                  {visibleExtras.map((f) => (
                    <div key={f.id} className={`space-y-1.5 ${f.full_width || f.type === 'file' || f.type === 'signature' ? 'col-span-2' : ''}`}>
                      <Label>{f.label} {isRequired(f) && <span className="text-red-500">*</span>}</Label>
                      {renderField(f)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Mode de règlement</h2>
              <div className="space-y-2">
                {payMethods.map((m) => (
                  <label key={m.key} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer ${form.payment_method === m.key ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
                    <input type="radio" name="pm" checked={form.payment_method === m.key} onChange={() => set('payment_method', m.key)} />
                    <span className="text-sm text-slate-700">{m.label}</span>
                    {m.type === 'stripe' && <span className="text-xs text-slate-400 ml-auto flex items-center gap-1"><Lock className="w-3 h-3" /> Stripe</span>}
                  </label>
                ))}
                {payMethods.length === 0 && <div className="text-sm text-slate-400">Aucun moyen de paiement configuré.</div>}
              </div>
              <p className="text-xs text-slate-500">Paiement carte sécurisé via Stripe. Pour les autres moyens, le bureau vous contactera pour le règlement.</p>
              {form.payment_method === 'card3x' && stage && (() => {
                const pm = payMethods.find((m) => m.key === 'card3x');
                return pm ? <InstallmentConsent stage={stage} paymentMethod={pm} consented={installmentConsent} onConsentChange={setInstallmentConsent} /> : null;
              })()}
            </div>

            <div className="flex items-start gap-2 text-xs text-slate-500">
              <input type="checkbox" required className="mt-0.5" onChange={(e) => setConsents((c) => ({ ...c, 'Inscription et gestion du dossier': e.target.checked }))} />
              <span>J'accepte que mes données soient traitées pour la gestion de mon inscription, conformément à la <Link to="/legal/confidentialite" className="text-amber-600 hover:underline">politique de confidentialité</Link>.</span>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={saving}>{saving ? 'Envoi…' : 'Valider mon inscription'}</Button>
          </form>
        )}

        {step === 'done' && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-center max-w-md mx-auto mt-10">
            <div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div>
            <h1 className="text-xl font-semibold text-slate-900 mt-4">Inscription enregistrée</h1>
            <p className="text-slate-500 mt-2">Votre dossier a été créé. Le bureau validera votre inscription et vous contactera pour le règlement.</p>
            <div className="mt-4 p-3 bg-slate-50 rounded-lg font-mono text-sm text-slate-700">Référence : {ref}</div>
            <Link to={`/inscription/suivi?ref=${encodeURIComponent(ref)}${accessToken ? `&t=${encodeURIComponent(accessToken)}` : ''}`} className="inline-block mt-4 text-sm text-amber-600 font-medium hover:underline">Suivre mon dossier</Link>
            <Link to="/" className="block mt-2 text-sm text-slate-500 hover:underline">Retour à l'accueil</Link>
          </div>
        )}
      </main>
    </div>
  );
}