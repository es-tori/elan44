import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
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
import MobileSelect from '@/components/ui/mobile-select';

const TYPES = ['access', 'rectification', 'erasure', 'limitation', 'objection', 'portability'];
const TYPE_LABELS = { access: 'Accès', rectification: 'Rectification', erasure: 'Effacement', limitation: 'Limitation', objection: 'Opposition', portability: 'Portabilité' };

export default function MesDonnees() {
  const { user } = useAuth();
  const { items, reload } = useCollection('PrivacyRequest', { email: user?.email }, '-received_date', 50);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: TYPES[0], details: '' });

  const create = async (data) => {
    try {
      const due = new Date(); due.setDate(due.getDate() + 30);
      await base44.entities.PrivacyRequest.create({ ...data, email: user.email, status: 'new', received_date: new Date().toISOString(), due_date: due.toISOString().slice(0, 10) });
      toast({ title: 'Demande enregistrée' }); setOpen(false); reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div><h1 className="text-2xl font-semibold text-slate-900">Mes données</h1><p className="text-slate-500 mt-1">Exercez vos droits RGPD.</p></div>
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm text-sm text-slate-600">
        Vous pouvez exercer vos droits d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité sur vos données. Le délai de réponse est d'un mois.
      </div>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">Mes demandes</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-2" />Nouvelle demande</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Exercer un droit</DialogTitle></DialogHeader>
            <form onSubmit={(e) => { e.preventDefault(); create(form); setForm({ type: TYPES[0], details: '' }); }} className="space-y-4">
              <div className="space-y-1.5"><Label>Type</Label>
                <MobileSelect value={form.type} onChange={(v) => setForm((f) => ({ ...f, type: v }))} className="h-10"
                  options={TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))} />
              </div>
              <div className="space-y-1.5"><Label>Précisions</Label><Textarea value={form.details} onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))} rows={3} /></div>
              <DialogFooter><Button type="submit">Envoyer</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {items.map((r) => (
          <div key={r.id} className="px-5 py-4 flex items-center justify-between">
            <div><div className="font-medium text-slate-900">{TYPE_LABELS[r.type]}</div><div className="text-xs text-slate-400">Reçue le {formatDateShort(r.received_date)} · échéance {formatDateShort(r.due_date)}</div></div>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.status === 'closed' ? 'bg-green-100 text-green-700' : r.status === 'in_progress' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{r.status}</span>
          </div>
        ))}
        {items.length === 0 && <div className="px-5 py-10 text-center text-slate-400">Aucune demande.</div>}
      </div>
    </div>
  );
}