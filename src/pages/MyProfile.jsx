import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { isAdmin, rolesForUser, businessRoleLabel } from '@/lib/roles';
import { statusColor, statusLabel } from '@/lib/format';
import { Camera, Award, GraduationCap, Trash2 } from 'lucide-react';
import MobileSelect from '@/components/ui/mobile-select';
import MemberDossierPanel from '@/components/MemberDossierPanel';
import MemberF2fHistory from '@/components/MemberF2fHistory';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';

export default function MyProfile() {
  const { user, logout } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { toast } = useToast();
  const admin = isAdmin(user);

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const res = await base44.functions.invoke('deleteMyAccount', {});
      if (res?.data?.error) throw new Error(res.data.error);
      logout();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
      setDeleting(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const list = await base44.entities.Profile.filter({ owner_user_id: user.id }, '-created_date', 1);
        setProfile(list[0] || null);
      } catch (e) {
        /* ignore */
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  const onAvatar = async (file) => {
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      if (profile?.id) {
        const res = await base44.functions.invoke('updateMyProfile', { fields: { avatar_url: file_url } });
        if (res?.data?.profile) setProfile(res.data.profile);
      } else {
        setProfile((p) => ({ ...(p || {}), avatar_url: file_url }));
      }
      toast({ title: 'Photo mise à jour' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const save = async (data) => {
    setSaving(true);
    try {
      const res = await base44.functions.invoke('updateMyProfile', {
        fields: { ...data, avatar_url: profile?.avatar_url || null },
      });
      if (res?.data?.error) throw new Error(res.data.error);
      if (res?.data?.profile) setProfile(res.data.profile);
      toast({ title: 'Profil enregistré' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-slate-400">Chargement…</div>;

  const avatar = profile?.avatar_url;
  const initial = (profile?.first_name || user?.email || '?').charAt(0).toUpperCase();

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Mon profil</h1>
        <p className="text-slate-500 mt-1">Vos informations personnelles{admin ? ' (compte bureau)' : ' (compte formateur)'}.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-4 mb-6">
          <div className="relative">
            {avatar ? (
              <img src={avatar} alt="" className="w-16 h-16 rounded-full object-cover border border-slate-200" />
            ) : (
              <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-2xl font-semibold">{initial}</div>
            )}
            <label className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-50 shadow-sm">
              <Camera className="w-3.5 h-3.5 text-slate-600" />
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files[0] && onAvatar(e.target.files[0])} disabled={uploading} />
            </label>
          </div>
          <div>
            <div className="font-semibold text-slate-900 text-lg">
              {profile ? `${profile.first_name} ${profile.last_name}` : 'Profil à compléter'}
            </div>
            <div className="text-sm text-slate-500">{user?.email}</div>
            <div className="flex items-center gap-2 mt-1">
              {profile?.status && (
                <span className={`text-xs px-2 py-0.5 rounded-full ${statusColor(profile.status)}`}>{statusLabel(profile.status)}</span>
              )}
              {profile?.business_role && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{businessRoleLabel(profile.business_role, profile.civility)}</span>
              )}
            </div>
          </div>
        </div>
        <ProfileForm initial={profile} saving={saving} onSubmit={save} admin={admin} />
      </div>

      {!admin && profile?.id && <MemberDossierPanel key={profile.id+':'+profile.business_role} />}

      {!admin && (
        <Link to="/mes-diplomes" className="block bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300 transition">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><Award className="w-5 h-5" /></div>
            <div>
              <div className="font-semibold text-slate-900">Mes diplômes BAFA / BAFD</div>
              <div className="text-xs text-slate-500 mt-0.5">Justificatifs et renouvellement RAE</div>
            </div>
          </div>
        </Link>
      )}

      {!admin && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><GraduationCap className="w-5 h-5" /></div>
            <div>
              <div className="font-semibold text-slate-900">Mes formations de formateur (F2F)</div>
              <div className="text-xs text-slate-500 mt-0.5">Sessions initiales et continues, présence et justificatifs</div>
            </div>
          </div>
          <MemberF2fHistory />
        </div>
      )}

      <div className="border border-red-200 rounded-xl p-5 bg-red-50/40">
        <div className="flex items-center gap-3 mb-2">
          <Trash2 className="w-5 h-5 text-red-600" />
          <div className="font-semibold text-red-900">Supprimer mon compte</div>
        </div>
        <p className="text-sm text-red-700/80 mb-3">Cette action est définitive. Toutes vos données (profil, diplômes, historique F2F, affectations de stage) seront effacées.</p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Supprimer mon compte</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Supprimer définitivement mon compte ?</AlertDialogTitle>
              <AlertDialogDescription>
                Vous allez perdre l'accès à votre espace et l'ensemble de vos données sera effacé de manière irréversible : profil, justificatifs de diplômes, historique de formations F2F, affectations aux stages, réponses aux questionnaires et notifications. Cette action ne peut pas être annulée.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={deleteAccount} disabled={deleting} className="bg-red-600 text-white hover:bg-red-700">
                {deleting ? 'Suppression…' : 'Oui, supprimer mon compte'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

function ProfileForm({ initial, onSubmit, saving, admin }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    first_name: initial?.first_name || '',
    last_name: initial?.last_name || '',
    civility: initial?.civility || '',
    phone: initial?.phone || '',
    business_role: initial?.business_role || 'formateur',
    parcours: initial?.parcours || '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  // Le libellé du rôle suit la civilité choisie (Formatrice / Directrice).
  const roleOptions = rolesForUser(user, form.civility);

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
          <Label>Civilité</Label>
          <MobileSelect
            value={form.civility}
            onChange={(v) => set('civility', v)}
            className="h-10"
            placeholder="—"
            options={[
              { value: '', label: '—' },
              { value: 'M.', label: 'M.' },
              { value: 'Mme', label: 'Mme' },
              { value: 'Autre', label: 'Autre' },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Rôle</Label>
          <MobileSelect
            value={form.business_role}
            onChange={(v) => set('business_role', v)}
            className="h-10"
            disabled={!!initial && !['pending','rejected'].includes(initial.status)}
            options={roleOptions.map((r) => ({ value: r.value, label: r.label }))}
          />
          {initial && <p className="text-xs text-slate-400">Choisissez formateur ou directeur avant la validation. Un profil déjà approuvé reste conservé.</p>}
        </div>
        <div className="space-y-1.5 col-span-2">
          <Label>Parcours de stage — texte historique</Label>
          <Textarea value={form.parcours} onChange={(e) => set('parcours', e.target.value)} rows={3} />
        </div>
      </div>
      <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
    </form>
  );
}
