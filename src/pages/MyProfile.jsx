import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { isAdmin, BUSINESS_ROLES } from '@/lib/roles';
import { statusColor, statusLabel } from '@/lib/format';

export default function MyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const admin = isAdmin(user);

  useEffect(() => {
    (async () => {
      try {
        const list = await base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1);
        setProfile(list[0] || null);
      } catch (e) {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  const save = async (data) => {
    setSaving(true);
    try {
      if (profile?.id) {
        const updated = await base44.entities.Profile.update(profile.id, data);
        setProfile(updated);
      } else {
        const created = await base44.entities.Profile.create({
          ...data,
          email: user.email,
          status: admin ? 'active' : 'pending',
        });
        setProfile(created);
      }
      toast({ title: 'Profil enregistré' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Mon profil</h1>
        <p className="text-slate-500 mt-1">Vos informations personnelles.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-2xl font-semibold">
            {(profile?.first_name || user?.email || '?').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="font-semibold text-slate-900 text-lg">
              {profile ? `${profile.first_name} ${profile.last_name}` : 'Profil à compléter'}
            </div>
            <div className="text-sm text-slate-500">{user?.email}</div>
            {profile?.status && (
              <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded-full ${statusColor(profile.status)}`}>
                {statusLabel(profile.status)}
              </span>
            )}
          </div>
        </div>
        <ProfileForm initial={profile} saving={saving} onSubmit={save} />
      </div>
    </div>
  );
}

function ProfileForm({ initial, onSubmit, saving }) {
  const [form, setForm] = useState({
    first_name: initial?.first_name || '',
    last_name: initial?.last_name || '',
    phone: initial?.phone || '',
    business_role: initial?.business_role || 'formateur',
    parcours: initial?.parcours || '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e) => {
    e.preventDefault();
    if (!form.first_name || !form.last_name) return;
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Prénom *</Label><Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} required /></div>
        <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} required /></div>
        <div className="space-y-1.5"><Label>Téléphone</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        <div className="space-y-1.5">
          <Label>Rôle demandé</Label>
          <select
            className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
            value={form.business_role}
            onChange={(e) => set('business_role', e.target.value)}
            disabled={!!initial}
          >
            {BUSINESS_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5 col-span-2">
          <Label>Parcours de formation</Label>
          <Textarea value={form.parcours} onChange={(e) => set('parcours', e.target.value)} rows={3} />
        </div>
      </div>
      <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
    </form>
  );
}