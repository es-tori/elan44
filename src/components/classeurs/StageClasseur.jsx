import { useCollection } from '@/lib/useCollection';
import { Folder, File } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';

// Classeur du type de session du stage, en lecture pour l'équipe pédagogique.
export default function StageClasseur({ subtype }) {
  const { items, loading } = useCollection('Classeur', {}, '-created_date', 200);
  const { items: files } = useCollection('ClasseurFile', {}, '-created_date', 500);

  const classeur = items.find((c) => !c.deleted_at && c.is_template && c.subtype === subtype);
  const classeurFiles = classeur ? files.filter((f) => f.classeur_id === classeur.id && !f.deleted_at) : [];

  if (loading) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Folder className="w-5 h-5 text-amber-500" />
        <div className="font-semibold text-slate-900">{subtype}</div>
      </div>
      {!classeur ? (
        <p className="text-sm text-slate-500 mt-2">Aucun classeur n'a encore été déposé pour ce type de session.</p>
      ) : (
        <div className="mt-3 space-y-1">
          {classeurFiles.map((f) => (
            <PrivateFileLink key={f.id} file_uri={f.file_uri} file_url={f.file_url} label={f.name} className="flex items-center gap-2 text-sm text-slate-600 hover:text-amber-600" icon={File} />
          ))}
          {classeurFiles.length === 0 && <div className="text-sm text-slate-400">Aucun fichier.</div>}
        </div>
      )}
    </div>
  );
}