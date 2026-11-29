import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';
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
import { Plus, UserPlus, UserMinus, Check, Paperclip } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';
import MobileSelect from '@/components/ui/mobile-select';

export default function F2fManager(){const {user}=useAuth();if(!isAdmin(user))return <div>Accès réservé au bureau.</div>;return <F2fManagerAdmin/>;}
function F2fManagerAdmin() {
  const { items, reload } = useCollection('F2fSession', {}, '-session_date', 100);
  const { items: participants, reload: reloadP } = useCollection('F2fParticipant', {}, '-added_date', 500);
  const { items: profiles } = useCollection('Profile', { status: 'active' }, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(null);
  const [addPid, setAddPid] = useState({});

  const create = async (data) => {
    try { await base44.entities.F2fSession.create(data); toast({ title: 'Session F2F créée' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const addParticipant = async (f2fId, profileId) => {
    try { await base44.entities.F2fParticipant.create({ f2f_id: f2fId, profile_id: profileId, added_date: new Date().toISOString() }); reloadP(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const removeParticipant = async (pid) => { await base44.entities.F2fParticipant.delete(pid); reloadP(); };
  const setAttended = async (p, v) => { try { await base44.entities.F2fParticipant.update(p.id, { attended: v }); reloadP(); } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); } };
  const setNote = async (p, note) => { try { const res=await base44.functions.invoke('confidentialNotes',{action:'f2f_update',id:p.id,note,expected_note:p.note||''});if(res.data?.error)throw new Error(res.data.error);reloadP(); } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); } };
  const onFile = async (p, file) => {
    try { const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file }); await base44.entities.F2fParticipant.update(p.id, { file_uri }); reloadP(); toast({ title: 'Fichier ajouté' }); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-slate-500">Sessions F2F initiales et continues — présence, commentaires confidentiels et fichiers.</p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouvelle session</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Nouvelle session F2F</DialogTitle></DialogHeader><F2fForm onCreate={create} /></DialogContent>
        </Dialog>
      </div>
      <div className="space-y-3">
        {items.map((s) => {
          const parts = participants.filter((p) => p.f2f_id === s.id);
          const present = parts.filter((p) => p.attended).length;
          return (
            <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{s.type === 'initiale' ? `Initiale — Niveau ${s.level}` : `Continue — ${s.theme || ''}`}</div>
                  <div className="text-sm text-slate-500 mt-0.5">{formatDateShort(s.session_date)} · {parts.length} participant(s) · {present} présent(s)</div>
                </div>
                <Button variant="outline" size="sm" onClick={() => setActive(active === s.id ? null : s.id)}>Participants</Button>
              </div>
              {s.program && <p className="text-sm text-slate-600 mt-2 whitespace-pre-wrap">{s.program}</p>}
              {active === s.id && (
                <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
                  {parts.map((p) => {
                    const prof = profiles.find((pr) => pr.id === p.profile_id);
                    return (
                      <div key={p.id} className="border border-slate-100 rounded-lg p-3 space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setAttended(p, !p.attended)}
                              className={`min-h-[44px] min-w-[44px] rounded-md border flex items-center justify-center ${p.attended ? 'bg-green-600 border-green-600 text-white' : 'border-slate-300 text-transparent hover:border-green-500'}`}
                              title="Présence"
                              aria-label={p.attended ? 'Marquer absent' : 'Marquer présent'}
                            ><Check className="w-3.5 h-3.5" /></button>
                            <span className="text-slate-800 font-medium">{prof ? `${prof.first_name} ${prof.last_name}` : '—'}</span>
                            {p.attended && <span className="text-xs text-green-600">Présent</span>}
                          </div>
                          <button onClick={() => removeParticipant(p.id)} className="text-red-600 p-1 min-w-[44px] min-h-[44px] inline-flex items-center justify-center" aria-label="Retirer le participant"><UserMinus className="w-4 h-4" /></button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            className="h-8 text-xs flex-1 min-w-[160px]"
                            aria-label="Commentaire confidentiel réservé au bureau"
                            placeholder="Commentaire confidentiel (bureau uniquement)"
                            defaultValue={p.note || ''}
                            onBlur={(e) => { if ((p.note || '') !== e.target.value) setNote(p, e.target.value); }}
                          />
                          <label className="min-h-[44px] px-3 rounded-md border border-slate-200 flex items-center gap-1 text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                            <Paperclip className="w-3.5 h-3.5" />
                            {p.file_url ? 'Remplacer' : 'Fichier'}
                            <input type="file" className="hidden" onChange={(e) => e.target.files[0] && onFile(p, e.target.files[0])} />
                          </label>
                          {(p.file_uri || p.file_url) && (
                            <PrivateFileLink file_uri={p.file_uri} file_url={p.file_url} label="Voir" className="min-h-[44px] px-3 rounded-md border border-slate-200 inline-flex items-center gap-1 text-xs text-amber-600 hover:bg-amber-50" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex gap-2 pt-1">
                    <MobileSelect
                      value={addPid[s.id] || ''}
                      onChange={(v) => setAddPid((prev) => ({ ...prev, [s.id]: v }))}
                      placeholder="Ajouter un participant…"
                      className="flex-1"
                      options={[
                        { value: '', label: 'Ajouter un participant…' },
                        ...profiles.filter((pr) => (pr.business_role === 'formateur' || pr.business_role === 'directeur') && !parts.some((p) => p.profile_id === pr.id)).map((pr) => ({ value: pr.id, label: `${pr.first_name} ${pr.last_name}` })),
                      ]}
                    />
                    <Button size="sm" onClick={() => { const v = addPid[s.id]; if (v) { addParticipant(s.id, v); setAddPid((prev) => ({ ...prev, [s.id]: '' })); } }} aria-label="Ajouter le participant" className="min-h-[44px] md:min-h-0"><UserPlus className="w-4 h-4" /></Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {items.length === 0 && <div className="text-center text-slate-400 py-10">Aucune session F2F.</div>}
      </div>
    </div>
  );
}

function F2fForm({ onCreate }) {
  const [form, setForm] = useState({ type: 'initiale', level: 1, theme: '', session_date: '', program: '' });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e) => { e.preventDefault(); if (!form.session_date) return; onCreate(form); };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Type</Label>
          <MobileSelect value={form.type} onChange={(v) => set('type', v)} className="h-10"
            options={[{ value: 'initiale', label: 'Initiale' }, { value: 'continue', label: 'Continue' }]} />
        </div>
        {form.type === 'initiale'
          ? <div className="space-y-1.5"><Label>Niveau (1-4)</Label><Input type="number" min="1" max="4" value={form.level} onChange={(e) => set('level', Number(e.target.value))} /></div>
          : <div className="space-y-1.5"><Label>Thème</Label><Input value={form.theme} onChange={(e) => set('theme', e.target.value)} /></div>}
        <div className="space-y-1.5 col-span-2"><Label>Date *</Label><Input type="date" value={form.session_date} onChange={(e) => set('session_date', e.target.value)} required /></div>
        <div className="space-y-1.5 col-span-2"><Label>Programme</Label><Textarea value={form.program} onChange={(e) => set('program', e.target.value)} rows={3} /></div>
      </div>
      <DialogFooter><Button type="submit">Créer</Button></DialogFooter>
    </form>
  );
}