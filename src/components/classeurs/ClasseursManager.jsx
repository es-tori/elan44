import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { Plus, Folder, File } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';
import { STAGE_SUBTYPES } from '@/lib/stageSubtypes';

// Un classeur par type de session (et non par formateur) : le bureau le tient à
// jour ici, les formateurs du stage le consultent depuis la fiche du stage.
export default function ClasseursManager() {
  const { items, reload } = useCollection('Classeur', {}, '-created_date', 200);
  const { items: files, reload: reloadFiles } = useCollection('ClasseurFile', {}, '-created_date', 500);
  const { toast } = useToast();

  const classeurFor = (subtype) => items.find((c) => !c.deleted_at && c.is_template && c.subtype === subtype);

  const createFor = async (subtype) => {
    try {
      await base44.entities.Classeur.create({ name: subtype, is_template: true, subtype });
      toast({ title: 'Classeur créé' });
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  const upload = async (classeurId, file) => {
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.ClasseurFile.create({ classeur_id: classeurId, name: file.name, file_uri, mime: file.type, size: file.size });
      reloadFiles();
      toast({ title: 'Fichier ajouté' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Un classeur par type de session, commun à toutes les sessions de ce type. Les formateurs du stage y accèdent depuis la fiche du stage.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {STAGE_SUBTYPES.map((subtype) => {
          const classeur = classeurFor(subtype);
          if (!classeur) {
            return (
              <div key={subtype} className="bg-white border border-dashed border-slate-300 rounded-xl p-4">
                <div className="flex items-center gap-2"><Folder className="w-5 h-5 text-slate-300" /><div className="font-semibold text-slate-700">{subtype}</div></div>
                <p className="text-sm text-slate-500 mt-1">Aucun classeur pour ce type de session.</p>
                <Button size="sm" variant="outline" className="mt-3" onClick={() => createFor(subtype)}>
                  <Plus className="w-4 h-4 mr-1" />Créer le classeur
                </Button>
              </div>
            );
          }
          const classeurFiles = files.filter((f) => f.classeur_id === classeur.id && !f.deleted_at);
          return (
            <div key={subtype} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-center gap-2"><Folder className="w-5 h-5 text-amber-500" /><div className="font-semibold text-slate-900">{subtype}</div></div>
              <div className="text-xs text-slate-400 mt-2">{classeurFiles.length} fichier(s)</div>
              <div className="mt-3 space-y-1">
                {classeurFiles.map((f) => (
                  <PrivateFileLink key={f.id} file_uri={f.file_uri} file_url={f.file_url} label={f.name} className="flex items-center gap-2 text-sm text-slate-600 hover:text-amber-600" icon={File} />
                ))}
                {classeurFiles.length === 0 && <div className="text-sm text-slate-400">Aucun fichier.</div>}
              </div>
              <label className="mt-3 inline-block">
                <span className="text-sm text-amber-600 font-medium hover:underline cursor-pointer">+ Ajouter un fichier</span>
                <input type="file" className="hidden" onChange={(e) => e.target.files[0] && upload(classeur.id, e.target.files[0])} />
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}