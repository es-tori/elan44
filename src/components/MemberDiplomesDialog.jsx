import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { Plus, Trash2, Pencil } from 'lucide-react';
import DiplomeForm from '@/components/DiplomeForm';
import JustificatifLink from '@/components/JustificatifLink';

function raeStatus(date) {
  if (!date) return null;
  const d = new Date(date);
  const now = new Date();
  if (d < now) return { label: 'Expiré', color: 'bg-red-100 text-red-700' };
  const months = (d - now) / (1000 * 60 * 60 * 24 * 30);
  if (months <= 6) return { label: 'À renouveler', color: 'bg-amber-100 text-amber-700' };
  return { label: 'OK', color: 'bg-green-100 text-green-700' };
}

export default function MemberDiplomesDialog({ profile, onClose }) {
  const { items: categories } = useCollection('DiplomeCategory', {}, 'ordre', 200);
  const { items: diplomes, reload } = useCollection('ProfileDiplome', { profile_id: profile.id }, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editDiplome, setEditDiplome] = useState(null);

  const upload = async (file) => {
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
    return file_uri;
  };

  // Un diplôme déjà saisi (par le membre ou par le bureau) est modifié, jamais dupliqué.
  const alreadyThere = (data, ignoreId) => diplomes.find((d) => d.id !== ignoreId && (
    data.category_id ? d.category_id === data.category_id : !d.category_id && (d.other_name || '') === (data.other_name || '')
  ));

  const add = async (data) => {
    const dup = alreadyThere(data);
    if (dup) { toast({ title: 'Diplôme déjà enregistré', description: 'Modifiez la ligne existante au lieu d\'en ajouter une seconde.', variant: 'destructive' }); return; }
    try { await base44.entities.ProfileDiplome.create({ ...data, profile_id: profile.id, owner_user_id: profile.created_by_id }); toast({ title: 'Diplôme ajouté' }); setOpen(false); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const edit = async (data) => {
    const dup = alreadyThere(data, editDiplome.id);
    if (dup) { toast({ title: 'Diplôme déjà enregistré', description: 'Cette catégorie existe déjà pour ce membre.', variant: 'destructive' }); return; }
    try { await base44.entities.ProfileDiplome.update(editDiplome.id, { ...data, owner_user_id: editDiplome.owner_user_id || profile.created_by_id }); toast({ title: 'Diplôme modifié' }); setEditDiplome(null); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const del = async (id) => {
    try { await base44.entities.ProfileDiplome.delete(id); reload(); }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <>
      <Dialog open onOpenChange={() => onClose()}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Diplômes — {profile.first_name} {profile.last_name}</DialogTitle>
          </DialogHeader>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setOpen(true)}><Plus className="w-4 h-4 mr-2" />Ajouter</Button>
          </div>
          <div className="space-y-3 max-h-[55vh] overflow-y-auto">
            {diplomes.map((d) => {
              const cat = categories.find((c) => c.id === d.category_id);
              const rae = cat?.requires_rae ? raeStatus(d.rae_date) : null;
              return (
                <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">{cat ? cat.name : d.other_name || 'Autre'}</div>
                    {cat?.requires_rae && d.rae_date && <div className="text-xs text-slate-500 mt-0.5">RAE : {formatDateShort(d.rae_date)}</div>}
                    {d.justificatif_url && (
                      <JustificatifLink value={d.justificatif_url} />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {rae && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${rae.color}`}>{rae.label}</span>}
                    <button onClick={() => setEditDiplome(d)} className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Modifier"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => del(d.id)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              );
            })}
            {diplomes.length === 0 && <div className="text-center text-slate-400 py-10">Aucun diplôme.</div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={onClose}>Fermer</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau diplôme</DialogTitle></DialogHeader>
          <DiplomeForm categories={categories} onUpload={upload} onSubmit={add} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editDiplome} onOpenChange={(o) => !o && setEditDiplome(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier le diplôme</DialogTitle></DialogHeader>
          {editDiplome && <DiplomeForm categories={categories} onUpload={upload} onSubmit={edit} initial={editDiplome} submitLabel="Enregistrer" />}
        </DialogContent>
      </Dialog>
    </>
  );
}