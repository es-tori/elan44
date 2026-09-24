import { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, FlaskConical, ExternalLink, Clock, Trash2, RefreshCw, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';

const WEBHOOK_URL = 'https://elan-training-hub.base44.app/functions/stripePaymentTest';
const REQUIRED_EVENTS = ['checkout.session.completed', 'invoice.paid', 'invoice.payment_failed', 'invoice.payment_action_required'];

export default function StripeTestLab() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ amount: 100, start_date: '2024-01-31', mode: '3x' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await base44.functions.invoke('stripePaymentTest', { action: 'list_sessions' });
      setSessions(res.data?.sessions || []);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const createSession = async () => {
    setBusy('create');
    setError('');
    try {
      await base44.functions.invoke('stripePaymentTest', {
        action: 'create_test_session',
        amount: Number(form.amount),
        start_date: form.start_date,
        mode: form.mode,
      });
      await load();
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setBusy('');
  };

  const launchCheckout = async (sid) => {
    setBusy('checkout_' + sid);
    setError('');
    try {
      const res = await base44.functions.invoke('stripePaymentTest', { action: 'create_checkout', test_session_id: sid });
      if (res.data?.url) window.open(res.data.url, '_blank');
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setBusy('');
  };

  const advanceClock = async (sid, targetDate) => {
    setBusy('advance_' + sid);
    setError('');
    try {
      await base44.functions.invoke('stripePaymentTest', { action: 'advance_clock', test_session_id: sid, target_date: targetDate });
      setTimeout(() => inspect(sid), 3000);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setBusy('');
  };

  const inspect = async (sid) => {
    setBusy('inspect_' + sid);
    setError('');
    try {
      const res = await base44.functions.invoke('stripePaymentTest', { action: 'get_status', test_session_id: sid });
      setStatus(res.data);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setBusy('');
  };

  const cleanup = async (sid) => {
    if (!confirm('Supprimer cette session de test et les objets Stripe associés ?')) return;
    setBusy('cleanup_' + sid);
    setError('');
    try {
      await base44.functions.invoke('stripePaymentTest', { action: 'cleanup', test_session_id: sid });
      setStatus(null);
      await load();
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
    setBusy('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
          <FlaskConical className="w-6 h-6 text-amber-600" /> Lab Test Stripe 3×
        </h1>
        <p className="text-slate-500 mt-1">Validation en mode test — aucune donnée réelle, aucun objet Stripe live.</p>
      </div>

      {/* Setup webhook */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
          <AlertCircle className="w-4 h-4" /> Configuration webhook test requise
        </div>
        <p className="text-xs text-amber-700">Dans Stripe Dashboard → Developers → Webhooks → ajouter un endpoint :</p>
        <div className="bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs font-mono text-amber-900 break-all">{WEBHOOK_URL}</div>
        <p className="text-xs text-amber-700">Événements : {REQUIRED_EVENTS.join(', ')}</p>
        <p className="text-xs text-amber-700">Récupérez le secret <code className="bg-amber-100 px-1 rounded">whsec_…</code> et enregistrez-le dans <strong>Secrets</strong> sous <code className="bg-amber-100 px-1 rounded">STRIPE_TEST_WEBHOOK_SECRET</code>.</p>
      </div>

      {/* Create form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="font-semibold text-slate-900">Nouvelle session test</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label className="text-xs">Montant (€)</Label>
            <Input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Date 1ʳᵉ échéance</Label>
            <Input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Mode</Label>
            <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })} className="mt-1 w-full h-9 rounded-md border border-input px-3 text-sm">
              <option value="3x">3× (Test Clock)</option>
              <option value="1x">1× (immédiat)</option>
            </select>
          </div>
        </div>
        <Button onClick={createSession} disabled={busy === 'create'} className="w-full sm:w-auto">
          {busy === 'create' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />} Créer la session
        </Button>
        <p className="text-xs text-slate-400">Test fin de mois : 31 jan → 28 fév (clampé) → 31 mar. Vérifie les trois montants et la somme.</p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">{error}</div>}

      {/* Sessions list */}
      <div className="space-y-3">
        {loading ? (
          <div className="flex items-center gap-2 text-slate-500 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</div>
        ) : sessions.length === 0 ? (
          <div className="text-center text-slate-400 text-sm py-8">Aucune session test. Créez-en une ci-dessus.</div>
        ) : (
          sessions.map(s => (
            <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{s.mode === '3x' ? '3×' : '1×'} — {s.amount}€</span>
                  <span className="text-xs text-slate-400 ml-2">{s.start_date}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.status} />
                  <Button size="sm" variant="outline" onClick={() => inspect(s.id)} disabled={busy === 'inspect_' + s.id}>
                    {busy === 'inspect_' + s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Inspecter
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => cleanup(s.id)} disabled={busy === 'cleanup_' + s.id}>
                    {busy === 'cleanup_' + s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => launchCheckout(s.id)} disabled={busy === 'checkout_' + s.id}>
                  {busy === 'checkout_' + s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />} Lancer Checkout
                </Button>
                {s.mode === '3x' && s.installment_dates?.slice(1).map((d, i) => (
                  <Button key={i} size="sm" variant="secondary" onClick={() => advanceClock(s.id, d)} disabled={busy === 'advance_' + s.id}>
                    {busy === 'advance_' + s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Clock className="w-3 h-3" />} Avancer → {d}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-slate-400">Carte test : 4242 4242 4242 4242 — toute date future, CVC quelconque.</p>
            </div>
          ))
        )}
      </div>

      {/* Inspect panel */}
      {status && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-semibold text-slate-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-green-600" /> Inspection — {status.session?.mode} {status.session?.amount}€
          </h2>

          {status.clock && (
            <div className="text-xs text-slate-500">Horloge test : <span className="font-mono">{status.clock.frozen_time}</span></div>
          )}

          {status.inscription && (
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="bg-slate-50 rounded-lg px-3 py-2"><span className="text-slate-500">Référence</span><br />{status.inscription.reference}</div>
              <div className="bg-slate-50 rounded-lg px-3 py-2"><span className="text-slate-500">Montant payé</span><br />{status.inscription.amount_paid}€ / {status.inscription.contract_amount}€</div>
            </div>
          )}

          {status.plans?.map((p, i) => (
            <div key={i} className="border border-slate-100 rounded-lg p-3 space-y-1 text-sm">
              <div className="flex items-center gap-2"><StatusBadge status={p.status} /><span className="text-slate-400">·</span><span>{p.installments_paid}/{p.installment_count} échéances</span></div>
              <div className="text-xs text-slate-500">Montants : {(p.installment_amounts_cents || []).map(c => (c / 100).toFixed(2) + '€').join(' + ')} = {((p.installment_amounts_cents || []).reduce((a, b) => a + b, 0) / 100).toFixed(2)}€</div>
              <div className="text-xs text-slate-500">Dates : {(p.installment_dates || []).join(' → ')}</div>
              {p.schedule_error && <div className="text-xs text-red-600">Erreur schedule : {p.schedule_error}</div>}
            </div>
          ))}

          {status.attempts?.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-slate-700 mb-1">Tentatives ({status.attempts.length})</h3>
              <div className="space-y-1">
                {status.attempts.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs bg-slate-50 rounded px-3 py-1.5">
                    <StatusBadge status={a.status} />
                    <span>#{a.attempt_number}</span>
                    <span className="text-slate-500">{a.amount}€</span>
                    {a.installment_number && <span className="text-slate-400">échéance {a.installment_number}</span>}
                    {a.stripe_invoice_id && <span className="text-slate-400">invoice: {a.stripe_invoice_id.slice(0, 14)}…</span>}
                    {a.error && <span className="text-red-500">{a.error}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {status.webhook_url && (
            <div className="text-xs text-slate-400 border-t pt-2">
              Webhook : <span className="font-mono">{status.webhook_url}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const colors = {
    created: 'bg-slate-100 text-slate-600',
    pending: 'bg-slate-100 text-slate-600',
    checkout_pending: 'bg-blue-100 text-blue-700',
    first_paid: 'bg-amber-100 text-amber-700',
    active: 'bg-blue-100 text-blue-700',
    completed: 'bg-green-100 text-green-700',
    succeeded: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-700',
    action_required: 'bg-orange-100 text-orange-700',
    expired: 'bg-slate-100 text-slate-500',
    cancelled: 'bg-slate-100 text-slate-500',
  };
  const Icon = status === 'succeeded' || status === 'completed' ? CheckCircle2 : status === 'failed' ? XCircle : Clock;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${colors[status] || 'bg-slate-100 text-slate-600'}`}>
      <Icon className="w-3 h-3" /> {status}
    </span>
  );
}