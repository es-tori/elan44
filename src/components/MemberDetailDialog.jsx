import { useCollection } from '@/lib/useCollection';
import { businessRoleLabel } from '@/lib/roles';
import { statusColor, statusLabel, formatDateShort } from '@/lib/format';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Mail, Phone, Calendar, MapPin, GraduationCap, Award } from 'lucide-react';
import MemberF2fHistory from '@/components/MemberF2fHistory';

export default function MemberDetailDialog({ profile, onClose }) {
  const { items: team } = useCollection('StageTeam', { profile_id: profile.id }, '-assigned_date', 100);
  const { items: stages } = useCollection('Stage', {}, '-start_date', 200);
  const { items: lieux } = useCollection('Lieu', {}, '-created_date', 200);

  const stageHistory = team
    .map((t) => {
      const stage = stages.find((s) => s.id === t.stage_id);
      if (!stage) return null;
      return { ...t, stage, lieu: lieux.find((l) => l.id === stage.lieu_id) };
    })
    .filter(Boolean);

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            {profile.avatar_url && <img src={profile.avatar_url} alt="" className="w-10 h-10 rounded-full object-cover" />}
            <span>{profile.first_name} {profile.last_name}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Informations</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <InfoRow icon={Mail} label="Email" value={profile.email} />
              <InfoRow icon={Phone} label="Téléphone" value={profile.phone || '—'} />
              <div>
                <div className="text-xs text-slate-500">Civilité</div>
                <div className="text-slate-900 font-medium">{profile.civility || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Rôle</div>
                <div className="text-slate-900 font-medium">{businessRoleLabel(profile.business_role, profile.civility)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Statut</div>
                <div><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(profile.status)}`}>{statusLabel(profile.status)}</span></div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Inscrit le</div>
                <div className="text-slate-900 font-medium tabular-nums">{formatDateShort(profile.created_date)}</div>
              </div>
            </div>
            {profile.parcours && (
              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Parcours</div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{profile.parcours}</p>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1.5"><GraduationCap className="w-4 h-4" /> Historique F2F</h3>
            <MemberF2fHistory profileId={profile.id} />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide flex items-center gap-1.5"><Calendar className="w-4 h-4" /> Historique des stages</h3>
            {stageHistory.length === 0 ? (
              <div className="text-sm text-slate-400">Aucun stage assigné.</div>
            ) : (
              <div className="space-y-2">
                {stageHistory.map((t) => (
                  <div key={t.id} className="border border-slate-100 rounded-lg p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 text-sm">{t.stage.code} · {t.stage.subtype}</span>
                      <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{formatDateShort(t.stage.start_date)} → {formatDateShort(t.stage.end_date)}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1"><Award className="w-3 h-3" /> {businessRoleLabel(t.role, profile.civility)}</span>
                      {t.lieu && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {t.lieu.name}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function InfoRow({ icon: Icon, label, value }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-slate-900 font-medium flex items-center gap-1.5">
        {Icon && <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
        <span className="truncate">{value}</span>
      </div>
    </div>
  );
}