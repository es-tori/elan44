import { useState } from 'react';
import { useMyProfile } from '@/hooks/useMyProfile';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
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

export default function Diplomes() {
  const { profile } = useMyProfile();
  const { items: categories } = useCollection('DiplomeCategory', { is_active: true }, 'ordre', 100);
  const { items: diplomes, reload } = useCollection('ProfileDiplome', { profile_id: profile?.id }, '-created_date', 100);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const upload = async (file) => {
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
    return file_uri;
  };

  // Le profil est rattaché côté serveur : le navigateur ne peut pas attribuer un diplôme à quelqu'un d'autre.
  const add = async (data) => {
    try {
      const res = await base44.functions.invoke('memberRecords', { action: 'diplome_create', data });
      if (res?.data?.error) throw new Error(res.data.error);
      toast({ title: 'Diplôme ajouté' }); setOpen(false); reload();
    }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const del = async (id) => {
    try {
      const res = await base44.functions.invoke('memberRecords', { action: 'diplome_delete', id });
      if (res?.data?.error) throw new Error(res.data.error);
      reload();
    }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };
  const [editDiplome, setEditDiplome] = useState(null);
  const edit = async (data) => {
    try {
      const res = await base44.functions.invoke('memberRecords', { action: 'diplome_update', id: editDiplome.id, data });
      if (res?.data?.error) throw new Error(res.data.error);
      toast({ title: 'Diplôme modifié' }); setEditDiplome(null); reload();
    }
    catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  if (!profile) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Mes diplômes</h1><p className="text-slate-500 mt-1">Justificatifs et renouvellement RAE.</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Ajouter</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Nouveau diplôme</DialogTitle></DialogHeader><DiplomeForm categories={categories} onUpload={upload} onSubmit={add} /></DialogContent>
        </Dialog>
      </div>
      <Dialog open={!!editDiplome} onOpenChange={(o) => !o && setEditDiplome(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier le diplôme</DialogTitle></DialogHeader>
          {editDiplome && <DiplomeForm categories={categories} onUpload={upload} onSubmit={edit} initial={editDiplome} submitLabel="Enregistrer" />}
        </DialogContent>
      </Dialog>
      <div className="space-y-3">
        {diplomes.map((d) => {
          const cat = categories.find((c) => c.id === d.category_id);
          const rae = cat?.requires_rae ? raeStatus(d.rae_date) : null;
          return (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900">{cat ? cat.name : d.other_name || 'Autre'}</div>
                {cat?.requires_rae && d.rae_date && <div className="text-xs text-slate-500 mt-0.5">RAE : {formatDateShort(d.rae_date)}</div>}
                {d.justificatif_url && <JustificatifLink value={d.justificatif_url} label="Justificatif" />}
              </div>
              <div className="flex items-center gap-2">
                {rae && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${rae.color}`}>{rae.label}</span>}
                <button onClick={() => setEditDiplome(d)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-slate-600 hover:bg-slate-100" title="Modifier" aria-label="Modifier"><Pencil className="w-4 h-4" /></button>
                <button onClick={() => del(d.id)} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Supprimer" aria-label="Supprimer"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          );
        })}
        {diplomes.length === 0 && <div className="text-center text-slate-400 py-10">Aucun diplôme.</div>}
      </div>
    </div>
  );
}