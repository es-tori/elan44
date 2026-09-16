import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { Plus } from 'lucide-react';

const TYPES = ['access', 'rectification', 'erasure', 'limitation', 'objection', 'portability'];
const TYPE_LABELS = { access: 'Accès', rectification: 'Rectification', erasure: 'Effacement', limitation: 'Limitation', objection: 'Opposition', portability: 'Portabilité' };

export default function Rgpd() {
  const { items, reload } = useCollection('PrivacyRequest', {}, '-received_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const create = async (data) => {
    try {
      const due = new Date(); due.setDate(due.getDate() + 30);
      await base44.entities.PrivacyRequest.create({ ...data, status: 'new', received_date: new Date().toISOString(), due_date: due.toISOString().slice(0, 10) });
      toast({ title: 'Demande créée' }); setOpen(false); reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const setStatus = async (id, status) => { await base44.entities.PrivacyRequest.update(id, { status }); reload(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Conformité & RGPD</h1><p className="text-slate-500 mt-1">Demandes des personnes et traitement.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouvelle demande</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Demande RGPD</DialogTitle></DialogHeader><RgpdForm onCreate={create} /></DialogContent>
        </Dialog>
      </div>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">
        Identité juridique (SIRET, DPO, hébergement) : à compléter. Aucune information juridique n'est inventée.
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Type</th><th className="text-left font-medium px-5 py-2.5">Email</th><th className="text-left font-medium px-5 py-2.5">Reçue</th><th className="text-left font-medium px-5 py-2.5">Échéance</th><th className="text-left font-medium px-5 py-2.5">Statut</th><th className="text-left font-medium px-5 py-2.5">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-slate-700">{TYPE_LABELS[r.type]}</td>
                  <td className="px-5 py-3 text-slate-600">{r.email}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(r.received_date)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(r.due_date)}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.status === 'closed' ? 'bg-green-100 text-green-700' : r.status === 'in_progress' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{r.status}</span></td>
                  <td className="px-5 py-3">
                    <select className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs" value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}>
                      <option value="new">new</option><option value="in_progress">in_progress</option><option value="closed">closed</option>
                    </select>
                  </td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-400">Aucune demande.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function RgpdForm({ onCreate }) {
  const [form, setForm] = useState({ type: 'access', email: '', details: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (!form.email) return; onCreate(form); };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Type</Label>
        <select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.type} onChange={(e) => set('type', e.target.value)}>
          {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
        </select>
      </div>
      <div className="space-y-1.5"><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></div>
      <div className="space-y-1.5"><Label>Précisions</Label><Textarea value={form.details} onChange={(e) => set('details', e.target.value)} rows={3} /></div>
      <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
    </form>
  );
}