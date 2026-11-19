import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Image as ImageIcon, Pencil } from 'lucide-react';
import LieuForm from '@/components/LieuForm';
import PhotoLightbox from '@/components/lieux/PhotoLightbox';
import MobileSelect from '@/components/ui/mobile-select';

export default function Lieux() {
  const { items, reload } = useCollection('Lieu', {}, '-created_date', 100);
  const { items: photos, reload: reloadPhotos } = useCollection('LieuPhoto', {}, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [regionFilter, setRegionFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  const addPhoto = async (lieuId, file) => {
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      await base44.entities.LieuPhoto.create({ lieu_id: lieuId, file_url, order: 0 });
      reloadPhotos();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const create = async (data) => {
    setSaving(true);
    try {
      await base44.entities.Lieu.create({ ...data, status: 'active' });
      toast({ title: 'Lieu créé' });
      setOpen(false);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const update = async (data) => {
    setSaving(true);
    try {
      await base44.entities.Lieu.update(editing.id, data);
      toast({ title: 'Lieu mis à jour' });
      setEditing(null);
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const regions = Array.from(new Set(items.map((l) => l.region).filter(Boolean))).sort();
  const filtered = regionFilter ? items.filter((l) => l.region === regionFilter) : items;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Lieux</h1>
          <p className="text-slate-500 mt-1">Lieux de formation et informations pratiques.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />Ajouter un lieu</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Nouveau lieu</DialogTitle></DialogHeader>
            <LieuForm saving={saving} onSubmit={create} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex items-center gap-3">
        <Label className="text-slate-500">Région</Label>
        <MobileSelect value={regionFilter} onChange={setRegionFilter} className="h-9"
          options={[{ value: '', label: 'Toutes' }, ...regions.map((r) => ({ value: r, label: r }))]} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((l) => (
          <div key={l.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-slate-900">{l.name}</div>
              <button onClick={() => setEditing(l)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800" title="Modifier">
                <Pencil className="w-4 h-4" />
              </button>
            </div>
            <div className="text-sm text-slate-500 mt-1">
              {l.address}{l.address && ', '}{l.postal_code} {l.city}
            </div>
            <div className="text-xs text-slate-400 mt-1">{l.region}, {l.country}</div>
            {l.practical_info && <div className="text-xs text-slate-500 mt-2 line-clamp-2">{l.practical_info}</div>}
            <div className="mt-3 flex flex-wrap gap-2">
              {photos.filter((p) => p.lieu_id === l.id).map((p, i, all) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLightbox({ photos: all, index: i })}
                  aria-label="Agrandir la photo"
                  className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <img src={p.file_url} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />
                </button>
              ))}
              <label className="w-16 h-16 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400 cursor-pointer hover:border-amber-400 hover:text-amber-500">
                <ImageIcon className="w-5 h-5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files[0] && addPhoto(l.id, e.target.files[0])} />
              </label>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full text-center text-slate-400 py-10">Aucun lieu.</div>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Modifier le lieu</DialogTitle></DialogHeader>
          {editing && <LieuForm initial={editing} saving={saving} submitLabel="Enregistrer" onSubmit={update} />}
        </DialogContent>
      </Dialog>

      {lightbox && (
        <PhotoLightbox
          photos={lightbox.photos}
          startIndex={lightbox.index}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}