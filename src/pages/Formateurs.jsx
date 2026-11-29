import { useState, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { businessRoleLabel } from '@/lib/roles';
import { statusColor, statusLabel, formatDateShort } from '@/lib/format';
import { useToast } from '@/components/ui/use-toast';
import { Check, X, Ban, RotateCcw, StickyNote, Pencil, Award, GraduationCap, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useAuth } from '@/lib/AuthContext';
import { isAdmin, canSuspendAccounts } from '@/lib/roles';
import DiplomeCategoryManager from '@/components/DiplomeCategoryManager';
import MemberEditDialog from '@/components/MemberEditDialog';
import MemberDiplomesDialog from '@/components/MemberDiplomesDialog';
import MemberF2fHistory from '@/components/MemberF2fHistory';
import MemberDetailDialog from '@/components/MemberDetailDialog';
import F2fManager from '@/components/f2f/F2fManager';
import Questionnaires from '@/pages/Questionnaires';
import DocumentsAdmin from '@/pages/DocumentsAdmin';

export default function Formateurs(){const {user}=useAuth();if(!isAdmin(user))return <div>Accès réservé au bureau.</div>;return <FormateursAdmin/>;}
function FormateursAdmin() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const canSuspend = canSuspendAccounts(user);
  const { items, reload } = useCollection('Profile', {}, '-created_date', 200);
  const [filter, setFilter] = useState('all');
  const [tab, setTab] = useState('membres');
  const [notesFor, setNotesFor] = useState(null);
  const [editFor, setEditFor] = useState(null);
  const [diplomesFor, setDiplomesFor] = useState(null);
  const [f2fFor, setF2fFor] = useState(null);
  const [detailFor, setDetailFor] = useState(null);
  const [noteText, setNoteText] = useState('');
  const [editingNote, setEditingNote] = useState(null);
  const { items: notes, reload: reloadNotes } = useCollection('ProfileInternalNote', { profile_id: notesFor?.id || '__none__' }, '-created_date', 50);
  const { toast } = useToast();

  // Seuls les profils formateurs / directeurs sont gérés ici ; les comptes bureau (permanent) sont gérés dans « Comptes ».
  const members = useMemo(() => items.filter((p) => p.business_role !== 'permanent'), [items]);
  const filtered = useMemo(
    () => (filter === 'all' ? members : members.filter((p) => p.status === filter)),
    [members, filter]
  );
  const counts = {
    pending: members.filter((p) => p.status === 'pending').length,
    active: members.filter((p) => p.status === 'active').length,
    suspended: members.filter((p) => p.status === 'suspended').length,
  };

  const qc = useQueryClient();
  const profileQueryKey = ['coll', 'Profile', '{}', '-created_date', 200];
  const statusMutation = useMutation({
    mutationFn: async ({ id, status }) => {
      const titles = { validate: 'Votre demande de compte a été validée', invalidate: 'Votre demande de compte a été invalidée', active: 'Votre compte a été activé', suspended: 'Votre compte a été suspendu', rejected: 'Votre demande a été refusée', pending: 'Votre demande est de nouveau à l\'étude' };
      const bodies = { validate: 'Votre demande de compte a été validée.', invalidate: 'La validation de votre demande a été retirée. Cette décision ne suspend pas votre compte.', active: 'Votre compte est désormais actif. Vous pouvez accéder à votre espace.', suspended: "Votre compte a été suspendu. Contactez l'organisme pour plus d'informations.", rejected: 'Votre demande de compte n\'a pas été acceptée.', pending: 'Le bureau a rouvert votre demande de compte. Vous serez informé de sa décision.' };
      const res = await base44.functions.invoke('updateMemberProfile', { profile_id: id, fields: ['validate', 'invalidate'].includes(status) ? {} : { status }, action: ['validate', 'invalidate'].includes(status) ? status : 'edit', notify_title: titles[status], notify_body: bodies[status] });
      if (res?.data?.error) throw new Error(res.data.error);
      return res;
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries(profileQueryKey);
      const previous = qc.getQueryData(profileQueryKey);
      qc.setQueryData(profileQueryKey, (old) => (old || []).map((p) => p.id !== id ? p : status === 'validate' ? { ...p, validation_status: 'validated', status: ['pending', 'rejected'].includes(p.status) ? 'active' : p.status } : status === 'invalidate' ? { ...p, validation_status: 'invalidated' } : { ...p, status }));
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) qc.setQueryData(profileQueryKey, context.previous);
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    },
    onSuccess: () => { toast({ title: 'Statut mis à jour' }); reload(); },
  });
  const act = (id, status) => statusMutation.mutate({ id, status });

  // Suppression d'une demande refusée : le profil disparaît, le compte de connexion reste.
  const remove = async (p) => {
    try {
      await base44.functions.invoke('manageAccounts', { action: 'delete_profile', profile_id: p.id });
      toast({ title: 'Demande supprimée' });
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const addNote = async () => {
    if (!noteText || !notesFor) return;
    try { const res=await base44.functions.invoke('confidentialNotes', {action:editingNote?'update':'create',profile_id:notesFor.id,id:editingNote?.id,expected_note:editingNote?.note||'',note:noteText});if(res.data?.error)throw new Error(res.data.error);setEditingNote(null);setNoteText('');reloadNotes(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Formateurs & directeurs</h1>
        <p className="text-slate-500 mt-1">Validez les demandes de compte et gérez les membres.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[['membres', 'Membres'], ['f2f', 'Sessions F2F'], ['questionnaires', 'Questionnaires'], ['documents', 'Documents']].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'f2f' && <F2fManager />}
      {tab === 'questionnaires' && <Questionnaires embedded />}
      {tab === 'documents' && <DocumentsAdmin embedded />}

      <div className={`grid grid-cols-3 gap-3 ${tab === 'membres' ? '' : 'hidden'}`}>
        {[['pending', 'En attente'], ['active', 'Actifs'], ['suspended', 'Suspendus']].map(([k, l]) => (
          <div key={k} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="text-xs uppercase text-slate-500 font-medium">{l}</div>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 mt-1">{counts[k]}</div>
          </div>
        ))}
      </div>

      <div className={`flex flex-wrap gap-2 ${tab === 'membres' ? '' : 'hidden'}`}>
        {[['all', 'Tous'], ['pending', 'En attente'], ['active', 'Actifs'], ['suspended', 'Suspendus'], ['rejected', 'Refusés']].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      <div className={`bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden ${tab === 'membres' ? '' : 'hidden'}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Nom</th>
                <th className="text-left font-medium px-5 py-2.5">Email</th>
                <th className="text-left font-medium px-5 py-2.5">Rôle</th>
                <th className="text-left font-medium px-5 py-2.5">Demande</th>
                <th className="text-left font-medium px-5 py-2.5">Statut</th>
                <th className="text-left font-medium px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">
                    <button onClick={() => setDetailFor(p)} className="text-left hover:text-amber-600 hover:underline">{p.first_name} {p.last_name}</button>
                  </td>
                  <td className="px-5 py-3 text-slate-600">{p.email}</td>
                  <td className="px-5 py-3 text-slate-600">{businessRoleLabel(p.business_role, p.civility)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(p.created_date)}</td>
                  <td className="px-5 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(p.status)}`}>
                      {statusLabel(p.status)}{p.validation_status === 'invalidated' ? ' · Demande invalidée' : p.validation_status === 'validated' ? ' · Demande validée' : ''}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex gap-1">
                      {p.status !== 'suspended' && p.status !== 'rejected' && (
                        <>
                          <button onClick={() => setDiplomesFor(p)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Valider" aria-label="Valider"><Check className="w-4 h-4" /></button>
                          <button onClick={() => setDiplomesFor(p)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Invalider la demande" aria-label="Invalider la demande"><X className="w-4 h-4" /></button>
                        </>
                      )}
                      {canSuspend && p.status === 'active' && (
                        <button onClick={() => act(p.id, 'suspended')} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-600 hover:bg-amber-50" title="Suspendre" aria-label="Suspendre"><Ban className="w-4 h-4" /></button>
                      )}
                      {canSuspend && p.status === 'suspended' && (
                        <button onClick={() => act(p.id, 'active')} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Réactiver" aria-label="Réactiver"><RotateCcw className="w-4 h-4" /></button>
                      )}
                      {canSuspend && p.status === 'rejected' && (
                        <>
                          <button onClick={() => act(p.id, 'pending')} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-amber-600 hover:bg-amber-50" title="Revenir sur la décision" aria-label="Revenir sur la décision"><RotateCcw className="w-4 h-4" /></button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Supprimer la demande" aria-label="Supprimer la demande"><Trash2 className="w-4 h-4" /></button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Supprimer cette demande ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Le profil de {p.first_name} {p.last_name} sera définitivement supprimé. Son compte de connexion reste inchangé.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={() => remove(p)} className="bg-red-600 text-white hover:bg-red-700">Supprimer</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </>
                      )}
                      <button onClick={() => setDiplomesFor(p)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Diplômes" aria-label="Diplômes"><Award className="w-4 h-4" /></button>
                      <button onClick={() => setF2fFor(p)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Historique F2F" aria-label="Historique F2F"><GraduationCap className="w-4 h-4" /></button>
                      <button onClick={() => setEditFor(p)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Modifier le profil" aria-label="Modifier le profil"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => {setEditingNote(null);setNoteText('');setNotesFor(p);}} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Notes confidentielles" aria-label="Notes confidentielles"><StickyNote className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-400">Aucun membre.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {admin && tab === 'membres' && <DiplomeCategoryManager />}

      {notesFor && (
        <Dialog open onOpenChange={() => setNotesFor(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Notes confidentielles — {notesFor.first_name} {notesFor.last_name}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {notes.map((n) => <div key={n.id} className="p-3 bg-slate-50 rounded-lg text-sm text-slate-700"><p className="whitespace-pre-wrap">{n.note}</p><p className="text-xs text-slate-500 mt-1">{formatDateShort(n.created_date)} · Auteur : {n.author_id || n.created_by_id || 'Non renseigné'}</p><button className="text-xs text-amber-700 underline mt-1" onClick={()=>{setEditingNote(n);setNoteText(n.note);}}>Modifier</button>{n.history?.length>0&&<details className="mt-2"><summary>Historique confidentiel</summary>{n.history.map((h,i)=><div key={i} className="border-t mt-2 pt-2"><p className="whitespace-pre-wrap">{h.previous_note}</p><p className="text-xs text-slate-500">{formatDateShort(h.at)} · Modification par {h.actor_id}</p></div>)}</details>}</div>)}
                {notes.length === 0 && <div className="text-slate-400 text-sm">Aucune note.</div>}
              </div>
              <div className="space-y-1.5"><Label>{editingNote?'Modifier la note confidentielle':'Nouvelle note confidentielle'}</Label><Textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={2} /></div>
            </div>
            <DialogFooter>{editingNote&&<Button variant="outline" onClick={()=>{setEditingNote(null);setNoteText('');}}>Annuler la modification</Button>}<Button onClick={addNote}>{editingNote?'Enregistrer':'Ajouter'}</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {editFor && <MemberEditDialog profile={editFor} onClose={() => setEditFor(null)} onSaved={reload} />}
      {diplomesFor && <MemberDiplomesDialog profile={diplomesFor} onClose={() => {setDiplomesFor(null); reload();}} onChanged={reload} />}
      {f2fFor && (
        <Dialog open onOpenChange={() => setF2fFor(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Historique F2F — {f2fFor.first_name} {f2fFor.last_name}</DialogTitle></DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto">
              <MemberF2fHistory profileId={f2fFor.id} />
            </div>
          </DialogContent>
        </Dialog>
      )}
      {detailFor && <MemberDetailDialog profile={detailFor} onClose={() => setDetailFor(null)} />}
    </div>
  );
}
