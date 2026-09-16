import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import SolarBadge from '@/components/SolarBadge';
import { formatEUR, formatDate } from '@/lib/format';
import { CheckCircle2, ArrowLeft, Lock } from 'lucide-react';

const PAYMENT_METHODS = [
  { key: 'card', label: 'Carte bancaire', stripe: true },
  { key: 'cash', label: 'Espèces', stripe: false },
  { key: 'aid', label: 'Aide (CAF / MSA / CE)', stripe: false },
  { key: 'structure', label: 'Ma structure paie pour moi', stripe: false },
];

export default function PublicInscription() {
  const { items: stages } = useCollection('Stage', { is_open: true }, 'start_date', 100);
  const { items: lieux } = useCollection('Lieu', {}, '-created_date', 100);
  const { toast } = useToast();
  const [step, setStep] = useState('choose');
  const [stage, setStage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ref, setRef] = useState('');
  const [form, setForm] = useState({
    first_name: '', last_name: '', email: '', phone: '', birth_date: '', message: '', payment_method: 'cash',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const lieu = (id) => lieux.find((l) => l.id === id);

  const submit = async (e) => {
    e.preventDefault();
    if (!stage) return;
    setSaving(true);
    try {
      const reference = `INS-${Date.now().toString(36).toUpperCase()}`;
      const ins = await base44.entities.Inscription.create({
        reference,
        stage_id: stage.id,
        first_name: form.first_name,
        last_name: form.last_name,
        email: form.email,
        phone: form.phone || null,
        birth_date: form.birth_date || null,
        message: form.message || null,
        payment_method: form.payment_method,
        status: 'pending',
        contract_amount: stage.price,
        amount_paid: 0,
      });
      if (form.payment_method === 'card') {
        const res = await base44.functions.invoke('stripePayment', { action: 'create_session', inscriptionId: ins.id });
        if (res.data?.url) { window.location.href = res.data.url; return; }
        throw new Error(res.data?.error || 'Stripe non configuré');
      }
      setRef(reference);
      setStep('done');
    } catch (err) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white">
        <Link to="/" className="flex items-center gap-2.5">
          <SolarBadge className="w-9 h-9" />
          <span className="font-semibold text-slate-900 text-lg">OFAC</span>
        </Link>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        {step === 'choose' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">S'inscrire à une formation</h1>
              <p className="text-slate-500 mt-1">Choisissez une session ouverte.</p>
            </div>
            <div className="space-y-3">
              {stages.map((s) => (
                <button
                  key={s.id}
                  onClick={() => { setStage(s); setStep('form'); }}
                  className="w-full text-left bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300 hover:ring-2 hover:ring-amber-400/20 transition"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono text-xs text-slate-500">{s.code}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{s.public_label || s.subtype}</div>
                      <div className="text-sm text-slate-500 mt-1">
                        {formatDate(s.start_date)} → {formatDate(s.end_date)} · {s.housing}
                      </div>
                      {lieu(s.lieu_id) && (
                        <div className="text-sm text-slate-500">{lieu(s.lieu_id).name}, {lieu(s.lieu_id).region}</div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-semibold tabular-nums text-slate-900">{formatEUR(s.price)}</div>
                      <div className="text-xs text-slate-400">{s.capacity ? 'Places limitées' : 'Places illimitées'}</div>
                    </div>
                  </div>
                </button>
              ))}
              {stages.length === 0 && (
                <div className="text-center text-slate-400 py-10">Aucune session ouverte actuellement.</div>
              )}
            </div>
          </div>
        )}

        {step === 'form' && stage && (
          <form onSubmit={submit} className="space-y-6">
            <button type="button" onClick={() => setStep('choose')} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
              <ArrowLeft className="w-4 h-4" /> Choisir une autre session
            </button>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="font-mono text-xs text-slate-500">{stage.code}</div>
              <div className="font-semibold text-slate-900">{stage.public_label || stage.subtype}</div>
              <div className="text-sm text-slate-500 mt-1">
                {formatDate(stage.start_date)} → {formatDate(stage.end_date)} · {formatEUR(stage.price)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900">Votre identité</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5"><Label>Prénom *</Label><Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} required /></div>
                <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} required /></div>
                <div className="space-y-1.5 col-span-2"><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></div>
                <div className="space-y-1.5"><Label>Téléphone</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
                <div className="space-y-1.5"><Label>Date de naissance</Label><Input type="date" value={form.birth_date} onChange={(e) => set('birth_date', e.target.value)} /></div>
                <div className="space-y-1.5 col-span-2"><Label>Message au bureau (facultatif)</Label><Textarea value={form.message} onChange={(e) => set('message', e.target.value)} rows={2} /></div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Mode de règlement</h2>
              <div className="space-y-2">
                {PAYMENT_METHODS.map((m) => (
                  <label
                    key={m.key}
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer ${
                      form.payment_method === m.key ? 'border-amber-300 bg-amber-50' : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pm"
                      checked={form.payment_method === m.key}
                      onChange={() => set('payment_method', m.key)}
                    />
                    <span className="text-sm text-slate-700">{m.label}</span>
                    {m.stripe && (
                      <span className="text-xs text-slate-400 ml-auto flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Stripe
                      </span>
                    )}
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Paiement carte sécurisé via Stripe. Si la clé Stripe n'est pas encore configurée,
                le règlement carte échouera ; choisissez un autre moyen et le bureau vous contactera.
              </p>
            </div>

            <div className="flex items-start gap-2 text-xs text-slate-500">
              <input type="checkbox" required className="mt-0.5" />
              <span>
                J'accepte que mes données soient traitées pour la gestion de mon inscription,
                conformément à la politique de confidentialité.
              </span>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={saving}>
              {saving ? 'Envoi…' : 'Valider mon inscription'}
            </Button>
          </form>
        )}

        {step === 'done' && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-center max-w-md mx-auto mt-10">
            <div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900 mt-4">Inscription enregistrée</h1>
            <p className="text-slate-500 mt-2">
              Votre dossier a été créé. Le bureau validera votre inscription et vous contactera pour le règlement.
            </p>
            <div className="mt-4 p-3 bg-slate-50 rounded-lg font-mono text-sm text-slate-700">Référence : {ref}</div>
            <Link to="/" className="inline-block mt-6 text-sm text-amber-600 font-medium hover:underline">
              Retour à l'accueil
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}