import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { isAdmin } from '@/lib/roles';
import { GraduationCap, Check, Paperclip, FileText } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';

export default function F2fHistory() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const { items: profiles } = useCollection('Profile', { status: 'active' }, '-created_date', 200);
  const [selectedId, setSelectedId] = useState(null);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [loadingFile, setLoadingFile] = useState(null);
  const { toast } = useToast();

  // Members always view their own history; admins pick a member
  const targetId = admin ? selectedId : null;

  useEffect(() => {
    if (admin && !targetId) { setItems([]); return; }
    let cancelled = false;
    (async () => {
      try {
        setItems(null);
        const res = await base44.functions.invoke('getMyF2fHistory', { profile_id: targetId || undefined });
        if (cancelled) return;
        if (res?.data?.error) throw new Error(res.data.error);
        setItems(res.data.items || []);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [admin, targetId]);

  const memberProfiles = profiles.filter((p) => p.business_role === 'formateur' || p.business_role === 'directeur');

  const onFile = async (participation, file) => {
    setLoadingFile(participation.participation_id);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.entities.F2fParticipant.update(participation.participation_id, { file_uri });
      setItems((prev) => (prev || []).map((it) => it.participation_id === participation.participation_id ? { ...it, file_uri } : it));
      toast({ title: 'Fichier ajouté' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setLoadingFile(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Historique F2F</h1>
        <p className="text-slate-500 mt-1">Sessions de formation de formateurs suivies par chaque membre.</p>
      </div>

      {admin && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <label className="text-sm font-medium text-slate-700 block mb-2">Sélectionner un membre</label>
          <select
            className="w-full sm:max-w-md h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={selectedId || ''}
            onChange={(e) => setSelectedId(e.target.value || null)}
          >
            <option value="">— Choisir —</option>
            {memberProfiles.map((p) => (
              <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>
            ))}
          </select>
        </div>
      )}

      {error && <div className="text-sm text-red-600">Erreur : {error}</div>}

      {admin && !targetId ? (
        <div className="text-center text-slate-400 py-10">Sélectionnez un membre pour consulter son historique.</div>
      ) : !items ? (
        <div className="text-center text-slate-400 py-10">Chargement…</div>
      ) : items.length === 0 ? (
        <div className="text-center text-slate-400 py-10">Aucune session de formation de formateur.</div>
      ) : (
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.participation_id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-amber-600" />
                  <span className="font-medium text-slate-900 text-sm">
                    {it.session.type === 'initiale'
                      ? `Initiale — Niveau ${it.session.level || ''}`
                      : `Continue — ${it.session.theme || ''}`}
                  </span>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">{formatDateShort(it.session.session_date)}</span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <span className={`inline-flex items-center gap-1 text-xs ${it.attended ? 'text-green-600' : 'text-slate-400'}`}>
                  <Check className="w-3.5 h-3.5" /> {it.attended ? 'Présent' : 'Absent'}
                </span>
                {(it.file_uri || it.file_url) && (
                  <PrivateFileLink
                    file_uri={it.file_uri}
                    file_url={it.file_url}
                    label="Voir le justificatif"
                    className="text-xs text-amber-600 hover:underline inline-flex items-center gap-1"
                  />
                )}
              </div>
              {it.note && <p className="text-xs text-slate-600 mt-2 whitespace-pre-wrap">{it.note}</p>}
              {admin && (
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <label className="h-8 px-3 rounded-md border border-slate-200 inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer hover:bg-slate-50">
                    <Paperclip className="w-3.5 h-3.5" />
                    {loadingFile === it.participation_id ? 'Chargement…' : (it.file_uri || it.file_url) ? 'Remplacer le fichier' : 'Ajouter un fichier'}
                    <input
                      type="file"
                      className="hidden"
                      disabled={loadingFile === it.participation_id}
                      onChange={(e) => e.target.files[0] && onFile(it, e.target.files[0])}
                    />
                  </label>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}