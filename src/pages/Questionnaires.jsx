import { PUBLIC_APP_ORIGIN } from '@/lib/publicAppOrigin';
import { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { isAdmin } from '@/lib/roles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Link } from 'react-router-dom';
import { Plus, Trash2, ArrowRight, UserX, Share2, Copy } from 'lucide-react';
import MobileSelect from '@/components/ui/mobile-select';

const SUBTYPES = ['BAFA Formation Générale', 'BAFA Approfondissement', 'BAFA Qualification', 'BAFD Formation Générale', 'BAFD Perfectionnement', 'F2F'];
const QTYPES = ['text', 'longtext', 'choice', 'multiple', 'scale'];

export default function Questionnaires({ embedded = false }) {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const { items, reload } = useCollection('Questionnaire', {}, '-created_date', 100);
  const { items: profiles } = useCollection('Profile', { status: 'active' }, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [exemptFor, setExemptFor] = useState(null);
  const [exemptForm, setExemptForm] = useState({ profile_id: '', reason: '' });
  const [shareFor, setShareFor] = useState(null);
  const { items: exemptions, reload: reloadEx } = useCollection('QuestionnaireExemption', { questionnaire_id: exemptFor?.id || '__none__' }, '-created_date', 50);

  const create = async (data) => {
    try { await base44.entities.Questionnaire.create(data); toast({ title: 'Questionnaire créé' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const setStatus = async (id, status) => { await base44.entities.Questionnaire.update(id, { status }); reload(); };
  const addExemption = async () => {
    if (!exemptForm.profile_id || !exemptFor) return;
    try { await base44.entities.QuestionnaireExemption.create({ questionnaire_id: exemptFor.id, profile_id: exemptForm.profile_id, reason: exemptForm.reason, status: 'active' }); setExemptForm({ profile_id: '', reason: '' }); reloadEx(); toast({ title: 'Exemption accordée' }); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const revokeExemption = async (id) => { await base44.entities.QuestionnaireExemption.update(id, { status: 'revoked' }); reloadEx(); };
  const copyLink = (id) => {
    const url = `${PUBLIC_APP_ORIGIN}/questionnaire/${id}`;
    navigator.clipboard.writeText(url);
    toast({ title: 'Lien copié' });
  };

  if (!admin) {
    return (
      <div className="space-y-6">
        <div><h1 className="text-2xl font-semibold text-slate-900">Questionnaires</h1><p className="text-slate-500 mt-1">Questionnaires à compléter.</p></div>
        <div className="space-y-3">
          {items.filter((q) => q.status === 'published').map((q) => (
            <Link key={q.id} to={`/questionnaire/${q.id}`} className="block bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300">
              <div className="flex items-center justify-between">
                <div><div className="font-semibold text-slate-900">{q.title}</div><div className="text-sm text-slate-500 mt-0.5">{q.target_subtype}</div></div>
                <ArrowRight className="w-5 h-5 text-amber-600" />
              </div>
            </Link>
          ))}
          {items.filter((q) => q.status === 'published').length === 0 && <div className="text-slate-400 text-sm">Aucun questionnaire à compléter.</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!embedded && (
          <div><h1 className="text-2xl font-semibold text-slate-900">Questionnaires</h1><p className="text-slate-500 mt-1">Bibliothèque de questionnaires.</p></div>
        )}
        <div className="ml-auto">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau</Button></DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Créer un questionnaire</DialogTitle></DialogHeader>
              <QForm onCreate={create} />
            </DialogContent>
          </Dialog>
        </div>
      </div>
      <div className="space-y-3">
        {items.map((q) => (
          <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-slate-900">{q.title}</div>
              <div className="text-sm text-slate-500 mt-0.5">{q.target_subtype} · {(q.questions || []).length} question(s)</div>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${q.status === 'published' ? 'bg-green-100 text-green-700' : q.status === 'draft' ? 'bg-slate-100 text-slate-500' : 'bg-red-100 text-red-700'}`}>{q.status}</span>
              {q.status === 'draft' && <Button size="sm" variant="outline" onClick={() => setStatus(q.id, 'published')} className="min-h-[44px] md:min-h-0">Diffuser</Button>}
              {q.status === 'published' && <Button size="sm" variant="outline" onClick={() => setStatus(q.id, 'disabled')} className="min-h-[44px] md:min-h-0">Désactiver</Button>}
              <Button size="sm" variant="outline" onClick={() => setShareFor(q)} className="min-h-[44px] md:min-h-0"><Share2 className="w-4 h-4 mr-1" />Partager</Button>
              <Button size="sm" variant="outline" onClick={() => setExemptFor(q)} className="min-h-[44px] md:min-h-0"><UserX className="w-4 h-4 mr-1" />Exemptions</Button>
            </div>
          </div>
        ))}
        {items.length === 0 && <div className="text-center text-slate-400 py-10">Aucun questionnaire.</div>}
      </div>

      {shareFor && (
        <Dialog open onOpenChange={() => setShareFor(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Partager — {shareFor.title}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Lien d'accès (membres connectés)</Label>
                <div className="flex gap-2">
                  <Input readOnly value={`${PUBLIC_APP_ORIGIN}/questionnaire/${shareFor.id}`} />
                  <Button variant="outline" onClick={() => copyLink(shareFor.id)}><Copy className="w-4 h-4" /></Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Code d'intégration (embed)</Label>
                <Textarea readOnly rows={3} value={`<iframe src="${PUBLIC_APP_ORIGIN}/questionnaire/${shareFor.id}" width="100%" height="640" frameborder="0"></iframe>`} />
              </div>
              <p className="text-xs text-slate-500">Le lien est accessible aux membres connectés. Pour une diffusion large, diffusez le questionnaire puis partagez le lien.</p>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {exemptFor && (
        <Dialog open onOpenChange={() => setExemptFor(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Exemptions — {exemptFor.title}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {exemptions.filter((e) => e.status === 'active').map((e) => {
                  const p = profiles.find((pr) => pr.id === e.profile_id);
                  return <div key={e.id} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg text-sm"><span>{p ? `${p.first_name} ${p.last_name}` : '—'}{e.reason ? ` — ${e.reason}` : ''}</span><button onClick={() => revokeExemption(e.id)} className="text-red-600 text-xs">Révoquer</button></div>;
                })}
                {exemptions.filter((e) => e.status === 'active').length === 0 && <div className="text-slate-400 text-sm">Aucune exemption active.</div>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <MobileSelect value={exemptForm.profile_id} onChange={(v) => setExemptForm((f) => ({ ...f, profile_id: v }))} placeholder="Membre…" className="h-10"
                  options={[{ value: '', label: 'Membre…' }, ...profiles.map((p) => ({ value: p.id, label: `${p.first_name} ${p.last_name}` }))]} />
                <Input placeholder="Motif" value={exemptForm.reason} onChange={(e) => setExemptForm((f) => ({ ...f, reason: e.target.value }))} />
              </div>
              <Button size="sm" onClick={addExemption}>Accorder l'exemption</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function QForm({ onCreate }) {
  const [form, setForm] = useState({ title: '', description: '', target_subtype: SUBTYPES[0], status: 'draft', questions: [] });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const addQ = () => set('questions', [...form.questions, { id: `q${Date.now()}`, label: '', type: 'text', required: false, options: [] }]);
  const updQ = (i, k, v) => set('questions', form.questions.map((q, j) => j === i ? { ...q, [k]: v } : q));
  const delQ = (i) => set('questions', form.questions.filter((_, j) => j !== i));

  const submit = (e) => { e.preventDefault(); if (!form.title) return; onCreate(form); };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Titre *</Label><Input value={form.title} onChange={(e) => set('title', e.target.value)} required /></div>
        <div className="space-y-1.5"><Label>Cible</Label>
          <MobileSelect value={form.target_subtype} onChange={(v) => set('target_subtype', v)} className="h-10"
            options={SUBTYPES.map((s) => ({ value: s, label: s }))} />
        </div>
        <div className="space-y-1.5 col-span-2"><Label>Description</Label><Textarea value={form.description} onChange={(e) => set('description', e.target.value)} rows={2} /></div>
      </div>
      <div className="border-t border-slate-100 pt-3 space-y-3">
        <div className="flex items-center justify-between"><Label>Questions</Label><button type="button" onClick={addQ} className="text-sm text-amber-600 font-medium hover:underline">+ Ajouter</button></div>
        {form.questions.map((q, i) => {
          const dependents = form.questions.filter((x, j) => j < i && (x.type === 'choice' || x.type === 'multiple'));
          return (
            <div key={q.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex gap-2">
                <Input placeholder="Libellé de la question" value={q.label} onChange={(e) => updQ(i, 'label', e.target.value)} />
                <MobileSelect value={q.type} onChange={(v) => updQ(i, 'type', v)} className="h-10 w-40"
                  options={QTYPES.map((t) => ({ value: t, label: t }))} />
                <label className="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap"><input type="checkbox" checked={q.required} onChange={(e) => updQ(i, 'required', e.target.checked)} />Oblig.</label>
                <button type="button" onClick={() => delQ(i)} className="p-2 text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
              {(q.type === 'choice' || q.type === 'multiple') && (
                <Input placeholder="Options séparées par des virgules" value={(q.options || []).join(', ')} onChange={(e) => updQ(i, 'options', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
              )}
              {dependents.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>Afficher si</span>
                  <MobileSelect value={q.condition?.question_id || ''} onChange={(v) => updQ(i, 'condition', { ...q.condition, question_id: v, equals: q.condition?.equals || '' })} placeholder="toujours" className="h-8 px-2 text-xs"
                    options={[{ value: '', label: 'toujours' }, ...dependents.map((d) => ({ value: d.id, label: d.label || 'Question' }))]} />
                  {q.condition?.question_id && (
                    <Input className="h-8 w-40 text-xs" placeholder="réponse attendue" value={q.condition?.equals || ''} onChange={(e) => updQ(i, 'condition', { ...q.condition, equals: e.target.value })} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
    </form>
  );
}