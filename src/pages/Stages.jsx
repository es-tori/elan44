import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useMyProfile } from '@/hooks/useMyProfile';
import { isAdmin } from '@/lib/roles';
import { effectiveOpen, autoClosed } from '@/lib/stageAccess';
import { formatEUR, formatDateShort } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Plus, ArrowRight, Pencil, Lock, Unlock, Trash2 } from 'lucide-react';
import LieuForm from '@/components/LieuForm';
import LieuxManager from '@/components/lieux/LieuxManager';
import ClasseursManager from '@/components/classeurs/ClasseursManager';
import Questionnaires from '@/pages/Questionnaires';
import MobileSelect from '@/components/ui/mobile-select';
import PullToRefresh from '@/components/PullToRefresh';
import { STAGE_SUBTYPES } from '@/lib/stageSubtypes';

const SUBTYPES = {
  BAFA: ['BAFA Formation Générale', 'BAFA Approfondissement', 'BAFA Qualification'],
  BAFD: ['BAFD Formation Générale', 'BAFD Perfectionnement'],
};

export default function Stages() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const { profile: myProfile } = useMyProfile();
  const { items: stages, reload, setItems: setStages } = useCollection('Stage', {}, '-start_date', 100);
  const { items: lieux, reload: reloadLieux } = useCollection('Lieu', {}, '-created_date', 100);
  const { items: team } = useCollection('StageTeam', { profile_id: myProfile?.id || '__none__' }, '-assigned_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('stages');
  const [subtypeFilter, setSubtypeFilter] = useState('all');
  const [deleting, setDeleting] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const subtypeOptions = [...new Set([...STAGE_SUBTYPES, ...stages.map((s) => s.subtype).filter(Boolean)])];

  const today = new Date().toISOString().slice(0, 10);
  const liveStages = stages.filter((s) => !s.deleted_at);
  const visibleStages = (admin ? liveStages : liveStages.filter((s) => team.some((t) => t.stage_id === s.id)))
    .filter((s) => subtypeFilter === 'all' || s.subtype === subtypeFilter)
    .slice()
    .sort((a, b) => {
      // Sessions en cours ou à venir d'abord (la plus proche en tête),
      // puis les sessions passées, de la plus récente à la plus ancienne.
      const aUpcoming = (a.end_date || a.start_date || '') >= today;
      const bUpcoming = (b.end_date || b.start_date || '') >= today;
      if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
      const aStart = a.start_date || '';
      const bStart = b.start_date || '';
      return aUpcoming ? aStart.localeCompare(bStart) : bStart.localeCompare(aStart);
    });

  const create = async (data) => {
    setSaving(true);
    try {
      const created = await base44.entities.Stage.create({ ...data, is_open: true, manual_reopen: false });
      setStages((prev) => [created, ...prev]);
      toast({ title: 'Stage créé et ouvert aux inscriptions' });
      setOpen(false);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const update = async (data) => {
    setSaving(true);
    try {
      const { id, ...rest } = data;
      await base44.entities.Stage.update(editing.id, rest);
      setStages((prev) => prev.map((s) => s.id === editing.id ? { ...s, ...rest } : s));
      toast({ title: 'Stage mis à jour' });
      setEditing(null);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const qc = useQueryClient();
  const stageQueryKey = ['coll', 'Stage', '{}', '-start_date', 100];
  const toggleMutation = useMutation({
    mutationFn: async ({ stage, forceOpen }) => {
      await base44.entities.Stage.update(stage.id, { is_open: forceOpen, manual_reopen: forceOpen });
    },
    onMutate: async ({ stage, forceOpen }) => {
      await qc.cancelQueries(stageQueryKey);
      const previous = qc.getQueryData(stageQueryKey);
      qc.setQueryData(stageQueryKey, (old) => (old || []).map((x) => x.id === stage.id ? { ...x, is_open: forceOpen, manual_reopen: forceOpen } : x));
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) qc.setQueryData(stageQueryKey, context.previous);
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    },
    onSuccess: (_data, { forceOpen }) => { toast({ title: forceOpen ? 'Stage rouvert' : 'Stage fermé' }); },
  });
  const toggleOpen = (s, forceOpen) => toggleMutation.mutate({ stage: s, forceOpen });

  // Suppression douce : le stage part dans la corbeille (restaurable 30 jours)
  // et les inscriptions en ligne se ferment immédiatement.
  const remove = async () => {
    if (!deleting) return;
    setDeleteSaving(true);
    try {
      const result=await base44.functions.invoke('stageLifecycle',{action:'delete',stage_id:deleting.id,confirmed:true});
      if(result.data?.error)throw new Error(result.data.error);
      await qc.invalidateQueries({queryKey:['coll','Stage']});
      setStages((prev) => prev.filter((s) => s.id !== deleting.id));
      toast({ title: 'Stage supprimé', description: 'Ses dossiers sont conservés et il peut être restauré depuis la corbeille.' });
      setDeleting(null);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setDeleteSaving(false);
    }
  };

  return (
    <PullToRefresh onRefresh={reload}>
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Stages</h1>
          <p className="text-slate-500 mt-1">Gérez les sessions BAFA / BAFD. Ouverture auto à la création, fermeture auto la veille du début à 23h59.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          {admin && tab === 'stages' && <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Nouveau stage</Button></DialogTrigger>}
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Créer un stage</DialogTitle></DialogHeader>
            <StageForm lieux={lieux} reloadLieux={reloadLieux} saving={saving} onSubmit={create} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex flex-wrap gap-2">
        {(admin ? [['stages', 'Stages'], ['lieux', 'Lieux'], ['classeurs', 'Classeurs'], ['questionnaires', 'Questionnaires']] : [['stages', 'Stages']]).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {admin && tab === 'questionnaires' && <Questionnaires embedded />}
      {admin && tab === 'lieux' && <LieuxManager />}
      {admin && tab === 'classeurs' && <ClasseursManager />}

      {tab === 'stages' && (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <MobileSelect
          value={subtypeFilter}
          onChange={setSubtypeFilter}
          className="h-10 w-full sm:w-72"
          options={[{ value: 'all', label: 'Tous les types de stage' }, ...subtypeOptions.map((s) => ({ value: s, label: s }))]}
        />
        {subtypeFilter !== 'all' && (
          <button onClick={() => setSubtypeFilter('all')} className="text-sm text-slate-500 hover:text-slate-800 underline">
            Réinitialiser
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Code</th>
                <th className="text-left font-medium px-5 py-2.5">Sous-type</th>
                <th className="text-left font-medium px-5 py-2.5">Dates</th>
                <th className="text-left font-medium px-5 py-2.5">Lieu</th>
                <th className="text-left font-medium px-5 py-2.5">Tarif</th>
                <th className="text-left font-medium px-5 py-2.5">Places</th>
                <th className="text-left font-medium px-5 py-2.5">État</th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStages.map((s) => {
                const lieu = lieux.find((l) => l.id === s.lieu_id);
                const open = effectiveOpen(s);
                const closed = autoClosed(s);
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono font-medium text-slate-900">{s.code}</td>
                    <td className="px-5 py-3 text-slate-600">{s.subtype}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(s.start_date)} → {formatDateShort(s.end_date)}</td>
                    <td className="px-5 py-3 text-slate-600">{lieu?.name || '—'}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{formatEUR(s.price)}</td>
                    <td className="px-5 py-3 text-slate-600 tabular-nums">{s.capacity || '∞'}</td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${open ? 'bg-green-100 text-green-700' : closed ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                        {open ? 'Ouvert' : closed ? 'Fermé auto' : 'Fermé'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1">
                        <Link to={`/stages/${s.id}`} className="text-amber-600 hover:underline inline-flex items-center gap-1 text-sm">
                          Ouvrir <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        {admin && (
                          <>
                            <button onClick={() => setEditing(s)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Modifier" aria-label="Modifier"><Pencil className="w-4 h-4" /></button>
                            {open ? (
                              <button onClick={() => toggleOpen(s, false)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Fermer" aria-label="Fermer"><Lock className="w-4 h-4" /></button>
                            ) : (
                              <button onClick={() => toggleOpen(s, true)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Rouvrir" aria-label="Rouvrir"><Unlock className="w-4 h-4" /></button>
                            )}
                            <button onClick={() => setDeleting(s)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50 gap-1 px-2" title="Supprimer le stage" aria-label="Supprimer le stage"><Trash2 className="w-4 h-4" /><span className="text-sm">Supprimer</span></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visibleStages.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-400">{subtypeFilter !== 'all' ? 'Aucun stage de ce type.' : admin ? 'Aucun stage.' : 'Vous n\'êtes affecté à aucun stage.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {visibleStages.map((s) => {
          const lieu = lieux.find((l) => l.id === s.lieu_id);
          const open = effectiveOpen(s);
          const closed = autoClosed(s);
          return (
            <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono font-medium text-slate-900">{s.code}</div>
                  <div className="text-sm text-slate-500">{s.subtype}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${open ? 'bg-green-100 text-green-700' : closed ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                  {open ? 'Ouvert' : closed ? 'Fermé auto' : 'Fermé'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-sm">
                <div><span className="text-slate-400">Dates</span> <span className="text-slate-600">{formatDateShort(s.start_date)} → {formatDateShort(s.end_date)}</span></div>
                <div><span className="text-slate-400">Lieu</span> <span className="text-slate-600">{lieu?.name || '—'}</span></div>
                <div><span className="text-slate-400">Tarif</span> <span className="text-slate-600">{formatEUR(s.price)}</span></div>
                <div><span className="text-slate-400">Places</span> <span className="text-slate-600">{s.capacity || '∞'}</span></div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                <Link to={`/stages/${s.id}`} className="min-h-[44px] px-3 rounded-lg text-amber-700 bg-amber-50 inline-flex items-center gap-1.5 text-sm">
                  Ouvrir <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                {admin && (
                  <>
                    <button onClick={() => setEditing(s)} className="min-h-[44px] px-3 rounded-lg text-slate-600 bg-slate-50 inline-flex items-center gap-1.5 text-sm"><Pencil className="w-4 h-4" />Modifier</button>
                    {open ? (
                      <button onClick={() => toggleOpen(s, false)} className="min-h-[44px] px-3 rounded-lg text-red-700 bg-red-50 inline-flex items-center gap-1.5 text-sm"><Lock className="w-4 h-4" />Fermer</button>
                    ) : (
                      <button onClick={() => toggleOpen(s, true)} className="min-h-[44px] px-3 rounded-lg text-green-700 bg-green-50 inline-flex items-center gap-1.5 text-sm"><Unlock className="w-4 h-4" />Rouvrir</button>
                    )}
                    <button onClick={() => setDeleting(s)} className="min-h-[44px] px-3 rounded-lg text-red-700 bg-red-50 inline-flex items-center gap-1.5 text-sm"><Trash2 className="w-4 h-4" />Supprimer</button>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {visibleStages.length === 0 && <div className="text-center text-slate-400 py-10">{subtypeFilter !== 'all' ? 'Aucun stage de ce type.' : admin ? 'Aucun stage.' : "Vous n'êtes affecté à aucun stage."}</div>}
      </div>
      </>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Modifier le stage</DialogTitle></DialogHeader>
          {editing && <StageForm lieux={lieux} reloadLieux={reloadLieux} saving={saving} initial={editing} onSubmit={update} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && !deleteSaving && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le stage {deleting?.code} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le stage sera retiré de la liste et fermé aux inscriptions. Ses inscriptions, son équipe et ses frais sont conservés. Vous pouvez le restaurer depuis la corbeille.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSaving}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); remove(); }}
              disabled={deleteSaving}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {deleteSaving ? 'Suppression…' : 'Supprimer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </PullToRefresh>
  );
}

function StageForm({ lieux, reloadLieux, onSubmit, saving, initial }) {
  const [form, setForm] = useState({
    code: initial?.code || '',
    type: initial?.type || 'BAFA',
    subtype: initial?.subtype || 'BAFA Formation Générale',
    start_date: initial?.start_date || '',
    end_date: initial?.end_date || '',
    is_discontinuous: initial?.is_discontinuous || false,
    break_start: initial?.break_start || '',
    break_end: initial?.break_end || '',
    lieu_id: initial?.lieu_id || '',
    housing: initial?.housing || 'Internat',
    price: initial?.price ?? 0,
    deposit: initial?.deposit ?? 0,
    capacity: initial?.capacity ?? '',
    public_label: initial?.public_label || '',
    internal_notes: initial?.internal_notes || '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const [lieuOpen, setLieuOpen] = useState(false);
  const [creatingLieu, setCreatingLieu] = useState(false);
  const { toast } = useToast();

  const createLieu = async (data) => {
    setCreatingLieu(true);
    try {
      const l = await base44.entities.Lieu.create({ ...data, status: 'active' });
      reloadLieux();
      set('lieu_id', l.id);
      setLieuOpen(false);
      toast({ title: 'Lieu créé' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setCreatingLieu(false);
    }
  };

  const endBeforeStart = form.start_date && form.end_date && form.end_date < form.start_date;

  const submit = (e) => {
    e.preventDefault();
    if (!form.code || !form.start_date || !form.end_date) return;
    if (endBeforeStart) {
      toast({ title: 'Dates invalides', description: 'La fin du stage doit être après le début.', variant: 'destructive' });
      return;
    }
    onSubmit({
      ...form,
      price: Number(form.price) || 0,
      deposit: Number(form.deposit) || 0,
      capacity: form.capacity ? Number(form.capacity) : null,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Code session *</Label>
          <Input value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="BAFA-2026-01" required />
        </div>
        <div className="space-y-1.5">
          <Label>Type</Label>
          <MobileSelect value={form.type} className="h-10"
            onChange={(v) => { set('type', v); set('subtype', SUBTYPES[v][0]); }}
            options={[{ value: 'BAFA', label: 'BAFA' }, { value: 'BAFD', label: 'BAFD' }]} />
        </div>
        <div className="space-y-1.5 col-span-2">
          <Label>Sous-type</Label>
          <MobileSelect value={form.subtype} onChange={(v) => set('subtype', v)} className="h-10"
            options={SUBTYPES[form.type].map((s) => ({ value: s, label: s }))} />
        </div>
        <div className="space-y-1.5"><Label>Début *</Label><Input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} required /></div>
        <div className="space-y-1.5"><Label>Fin *</Label><Input type="date" value={form.end_date} min={form.start_date || undefined} onChange={(e) => set('end_date', e.target.value)} required /></div>
        {endBeforeStart && (
          <p className="col-span-2 text-xs text-red-600 -mt-2">La fin du stage doit être postérieure au début.</p>
        )}
        <div className="col-span-2">
          <label className="flex items-center gap-2 text-sm text-slate-700"><Checkbox checked={form.is_discontinuous} onCheckedChange={(v) => set('is_discontinuous', !!v)} /> Stage discontinu</label>
        </div>
        {form.is_discontinuous && (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5"><Label>Début de la pause (non stage)</Label><Input type="date" value={form.break_start} onChange={(e) => set('break_start', e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Fin de la pause (non stage)</Label><Input type="date" value={form.break_end} onChange={(e) => set('break_end', e.target.value)} /></div>
          </div>
        )}
        <div className="space-y-1.5 col-span-2">
          <div className="flex items-center justify-between">
            <Label>Lieu</Label>
            <button type="button" onClick={() => setLieuOpen(true)} className="text-sm text-amber-600 font-medium hover:underline">+ Créer un lieu</button>
          </div>
          <MobileSelect value={form.lieu_id} onChange={(v) => set('lieu_id', v)} placeholder="—" className="h-10"
            options={[{ value: '', label: '—' }, ...lieux.map((l) => ({ value: l.id, label: l.name }))]} />
          <Dialog open={lieuOpen} onOpenChange={setLieuOpen}>
            <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Nouveau lieu</DialogTitle></DialogHeader>
              <LieuForm saving={creatingLieu} submitLabel="Créer le lieu" onSubmit={createLieu} />
            </DialogContent>
          </Dialog>
        </div>
        <div className="space-y-1.5">
          <Label>Hébergement</Label>
          <MobileSelect value={form.housing} onChange={(v) => set('housing', v)} className="h-10"
            options={[{ value: 'Internat', label: 'Internat' }, { value: 'Externat', label: 'Externat' }]} />
        </div>
        <div className="space-y-1.5">
          <Label>Places max</Label>
          <Input type="number" min="0" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} placeholder="∞" />
        </div>
        <div className="space-y-1.5"><Label>Tarif total (€)</Label><Input type="number" min="0" step="0.01" value={form.price} onChange={(e) => set('price', e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Acompte (€)</Label><Input type="number" min="0" step="0.01" value={form.deposit} onChange={(e) => set('deposit', e.target.value)} /></div>
        <div className="space-y-1.5 col-span-2"><Label>Libellé public</Label><Input value={form.public_label} onChange={(e) => set('public_label', e.target.value)} placeholder="Stage BAFA — Formation générale" /></div>
        <div className="space-y-1.5 col-span-2"><Label>Notes de gestion (internes)</Label><Textarea value={form.internal_notes} onChange={(e) => set('internal_notes', e.target.value)} rows={2} /></div>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : initial ? 'Enregistrer' : 'Créer le stage'}</Button>
      </DialogFooter>
    </form>
  );
}