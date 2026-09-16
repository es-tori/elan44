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
const TABS = [['requests', 'Demandes'], ['retention', 'Conservation'], ['processing', 'Traitements'], ['processors', 'Sous-traitants'], ['incidents', 'Incidents']];

export default function Rgpd() {
  const [tab, setTab] = useState('requests');
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Conformité & RGPD</h1><p className="text-slate-500 mt-1">Demandes, registres et incidents.</p></div>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">Identité juridique (SIRET, DPO, hébergement) : à compléter. Aucune information juridique inventée.</div>
      <div className="flex flex-wrap gap-2">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>)}
      </div>
      {tab === 'requests' && <RequestsTab />}
      {tab === 'retention' && <SimpleTab entity="RetentionPolicy" fields={[['category', 'Catégorie'], ['purpose', 'Finalité'], ['legal_basis', 'Base juridique'], ['duration', 'Durée'], ['trigger', 'Déclencheur'], ['action', 'Action']]} />}
      {tab === 'processing' && <SimpleTab entity="ProcessingRegister" fields={[['name', 'Nom'], ['purpose', 'Finalité'], ['legal_basis', 'Base'], ['data_categories', 'Données'], ['recipients', 'Destinataires'], ['retention', 'Conservation']]} />}
      {tab === 'processors' && <SimpleTab entity="ProcessorRegister" fields={[['name', 'Nom'], ['purpose', 'Finalité'], ['data_categories', 'Données'], ['region', 'Région'], ['agreement', 'Accord']]} />}
      {tab === 'incidents' && <IncidentsTab />}
    </div>
  );
}

function RequestsTab() {
  const { items, reload } = useCollection('PrivacyRequest', {}, '-received_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'access', email: '', details: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const create = async (e) => {
    e.preventDefault();
    try {
      const due = new Date(); due.setDate(due.getDate() + 30);
      await base44.entities.PrivacyRequest.create({ ...form, status: 'new', received_date: new Date().toISOString(), due_date: due.toISOString().slice(0, 10) });
      toast({ title: 'Demande créée' }); setOpen(false); reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const setStatus = async (id, status) => { await base44.entities.PrivacyRequest.update(id, { status }); reload(); };
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-2" />Nouvelle demande</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Demande RGPD</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-4">
              <div className="space-y-1.5"><Label>Type</Label><select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select></div>
              <div className="space-y-1.5"><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></div>
              <div className="space-y-1.5"><Label>Précisions</Label><Textarea value={form.details} onChange={(e) => set('details', e.target.value)} rows={3} /></div>
              <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left font-medium px-5 py-2.5">Type</th><th className="text-left font-medium px-5 py-2.5">Email</th><th className="text-left font-medium px-5 py-2.5">Reçue</th><th className="text-left font-medium px-5 py-2.5">Échéance</th><th className="text-left font-medium px-5 py-2.5">Statut</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-slate-700">{TYPE_LABELS[r.type]}</td>
                  <td className="px-5 py-3 text-slate-600">{r.email}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(r.received_date)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(r.due_date)}</td>
                  <td className="px-5 py-3"><select className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs" value={r.status} onChange={(e) => setStatus(r.id, e.target.value)}><option value="new">new</option><option value="in_progress">in_progress</option><option value="closed">closed</option></select></td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-400">Aucune demande.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SimpleTab({ entity, fields }) {
  const { items, reload } = useCollection(entity, {}, '-created_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const create = async (e) => {
    e.preventDefault();
    try { await base44.entities[entity].create(form); toast({ title: 'Ajouté' }); setOpen(false); setForm({}); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-2" />Ajouter</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Ajouter</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              {fields.map(([k, l]) => <div key={k} className="space-y-1.5"><Label>{l}</Label><Input value={form[k] || ''} onChange={(e) => set(k, e.target.value)} required={k === fields[0][0]} /></div>)}
              <DialogFooter><Button type="submit">Ajouter</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {items.map((it) => (
          <div key={it.id} className="px-5 py-3">
            <div className="font-medium text-slate-900">{it[fields[0][0]]}</div>
            <div className="text-sm text-slate-500 mt-0.5">{fields.slice(1).map(([k, l]) => it[k] ? `${l}: ${it[k]}` : null).filter(Boolean).join(' · ')}</div>
          </div>
        ))}
        {items.length === 0 && <div className="px-5 py-10 text-center text-slate-400">Aucune entrée.</div>}
      </div>
    </div>
  );
}

function IncidentsTab() {
  const { items, reload } = useCollection('SecurityIncident', {}, '-discovered_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ discovered_date: '', facts: '', affected: '', measures: '', risk_analysis: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const create = async (e) => {
    e.preventDefault();
    try { await base44.entities.SecurityIncident.create({ ...form, status: 'open' }); toast({ title: 'Incident enregistré' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-2" />Nouvel incident</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Incident de sécurité</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              <div className="space-y-1.5"><Label>Date de découverte</Label><Input type="date" value={form.discovered_date} onChange={(e) => set('discovered_date', e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Faits *</Label><Textarea value={form.facts} onChange={(e) => set('facts', e.target.value)} rows={2} required /></div>
              <div className="space-y-1.5"><Label>Personnes/données concernées</Label><Input value={form.affected} onChange={(e) => set('affected', e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Mesures</Label><Textarea value={form.measures} onChange={(e) => set('measures', e.target.value)} rows={2} /></div>
              <div className="space-y-1.5"><Label>Analyse de risque</Label><Textarea value={form.risk_analysis} onChange={(e) => set('risk_analysis', e.target.value)} rows={2} /></div>
              <DialogFooter><Button type="submit">Enregistrer</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="space-y-3">
        {items.map((it) => (
          <div key={it.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between"><div className="font-medium text-slate-900">{formatDateShort(it.discovered_date)}</div><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${it.status === 'closed' ? 'bg-green-100 text-green-700' : it.status === 'managed' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>{it.status}</span></div>
            <p className="text-sm text-slate-600 mt-1">{it.facts}</p>
            {it.measures && <p className="text-xs text-slate-500 mt-1">Mesures : {it.measures}</p>}
          </div>
        ))}
        {items.length === 0 && <div className="text-center text-slate-400 py-10">Aucun incident.</div>}
      </div>
    </div>
  );
}