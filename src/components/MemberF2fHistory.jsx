import { useAuth } from '@/lib/AuthContext';
import { isAdmin } from '@/lib/roles';
import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { formatDateShort } from '@/lib/format';
import { GraduationCap, Check } from 'lucide-react';
import PrivateFileLink from '@/components/PrivateFileLink';

export default function MemberF2fHistory({ profileId, refreshKey }) {
  const { user } = useAuth();
  const canReadConfidential = isAdmin(user);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setItems(null);setError(null);
    (async () => {
      try {
        const res = await base44.functions.invoke('getMyF2fHistory', { profile_id: profileId || undefined });
        if (cancelled) return;
        if (res?.data?.error) throw new Error(res.data.error);
        setItems(res.data.items || []);
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [profileId, refreshKey, user?.id]);

  if (error) return <div className="text-sm text-red-600">Erreur : {error}</div>;
  if (!items) return <div className="text-sm text-slate-400">Chargement…</div>;
  if (items.length === 0) {
    return <div className="text-sm text-slate-400">Aucune session de formation de formateur.</div>;
  }

  return (
    <div className="space-y-2">
      {items.map((it) => (
        <div key={it.participation_id} className="border border-slate-100 rounded-lg p-3">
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
          <div className="flex items-center gap-3 mt-1.5">
            <span className={`inline-flex items-center gap-1 text-xs ${it.attended ? 'text-green-600' : 'text-slate-400'}`}>
              <Check className="w-3.5 h-3.5" /> {it.attended ? 'Présent' : 'Absent'}
            </span>
            {(it.file_uri || it.file_url) && (
              <PrivateFileLink
                file_uri={it.file_uri}
                file_url={it.file_url}
                label="Justificatif"
                className="text-xs text-amber-600 hover:underline inline-flex items-center gap-1"
              />
            )}
          </div>
          {canReadConfidential && it.note && <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-wrap">{it.note}</p>}
        </div>
      ))}
    </div>
  );
}