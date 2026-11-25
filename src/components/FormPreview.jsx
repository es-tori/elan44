import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import MobileSelect from '@/components/ui/mobile-select';
import PreviewField from '@/components/forms/PreviewField';
import { resolveForm } from '@/lib/formConditions';

const STATIC = ['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'];

export default function FormPreview({ form, paymentMethods = [], stages = [] }) {
  const extra = (form.fields || []).filter((f) => !STATIC.includes(f.id));
  const [values, setValues] = useState({});
  const [stageId, setStageId] = useState(stages[0]?.id || '');
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0]?.key || '');
  const [birthDate, setBirthDate] = useState('');
  const [consents, setConsents] = useState({});

  const stage = stages.find((s) => s.id === stageId) || null;
  // Exactement le même moteur que le formulaire public et la validation serveur.
  const resolved = resolveForm(form, {
    values,
    payment_method: paymentMethod,
    stage,
    birth_date: birthDate,
  });
  const visible = extra.filter((f) => resolved.visible[f.id] !== false);
  const stateKey = JSON.stringify({ v: resolved.visible, o: resolved.allowedOptions });

  // Une question masquée perd sa réponse, une option indisponible est
  // désélectionnée : l'aperçu se comporte comme le formulaire réel.
  useEffect(() => {
    setValues((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const field of extra) {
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
  }, [stateKey]);

  const setValue = (id, v) => setValues((prev) => ({ ...prev, [id]: v }));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
        Aperçu interactif : répondez aux questions pour tester les règles. Aucune donnée n'est enregistrée.
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <h2 className="font-semibold text-slate-900">Contexte de test</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Session</Label>
            <MobileSelect
              value={stageId}
              onChange={setStageId}
              className="h-10"
              options={[{ value: '', label: '— Aucune —' }, ...stages.map((s) => ({ value: s.id, label: `${s.code || s.id} — ${s.subtype || ''}` }))]}
            />
            <p className="text-xs text-slate-400">{stage ? `${stage.type || '—'} · ${stage.subtype || '—'}` : 'Détermine la formation et le sous-type.'}</p>
          </div>
          <div className="space-y-1.5">
            <Label>Mode de règlement</Label>
            <MobileSelect
              value={paymentMethod}
              onChange={setPaymentMethod}
              className="h-10"
              options={[{ value: '', label: '— Aucun —' }, ...paymentMethods.map((m) => ({ value: m.key, label: m.label }))]}
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div>
          <h2 className="font-semibold text-slate-900">{form.title || "Formulaire d'inscription"}</h2>
          {form.description && <p className="text-sm text-slate-500 mt-1">{form.description}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label>Prénom *</Label><Input value={values.first_name || ''} onChange={(e) => setValue('first_name', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Nom *</Label><Input value={values.last_name || ''} onChange={(e) => setValue('last_name', e.target.value)} /></div>
          <div className="space-y-1.5 col-span-2"><Label>Email *</Label><Input type="email" value={values.email || ''} onChange={(e) => setValue('email', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Téléphone *</Label><Input type="tel" value={values.phone || ''} onChange={(e) => setValue('phone', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Date de naissance *</Label><Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} /></div>
        </div>
      </div>

      {visible.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="font-semibold text-slate-900">Informations complémentaires</h2>
          <div className="grid grid-cols-2 gap-4">
            {visible.map((f) => (
              <div key={f.id} className={`space-y-1.5 ${f.full_width || f.type === 'file' || f.type === 'signature' || f.type === 'agreement' ? 'col-span-2' : ''}`}>
                {f.type !== 'agreement' && (
                  <Label>{f.label || 'Champ sans libellé'} {resolved.required[f.id] && <span className="text-red-500">*</span>}</Label>
                )}
                <PreviewField
                  field={f}
                  value={values[f.id]}
                  required={resolved.required[f.id] === true}
                  allowedOptions={resolved.allowedOptions[f.id]}
                  onChange={(v) => setValue(f.id, v)}
                  consent={consents[f.id]}
                  onConsent={(v) => setConsents((c) => ({ ...c, [f.id]: v }))}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-2">
        <h2 className="font-semibold text-slate-900">Mode de règlement</h2>
        <div className="space-y-2">
          {paymentMethods.map((m) => (
            <label key={m.key} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer ${paymentMethod === m.key ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
              <input type="radio" name="preview_pm" checked={paymentMethod === m.key} onChange={() => setPaymentMethod(m.key)} />
              <span className="text-sm text-slate-700">{m.label}</span>
            </label>
          ))}
          {paymentMethods.length === 0 && <div className="text-sm text-slate-400">Aucun moyen de paiement configuré.</div>}
        </div>
      </div>

      <div className="text-center">
        <div className="inline-block px-6 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium opacity-60">Valider mon inscription</div>
        <p className="text-xs text-slate-400 mt-2">Aperçu : le bouton est inactif.</p>
      </div>
    </div>
  );
}