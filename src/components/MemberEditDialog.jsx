import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import MobileSelect from '@/components/ui/mobile-select';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { canSuspendAccounts } from '@/lib/accessRoles';
import { businessRoleLabel } from '@/lib/roles';

const FIELDS = [
  { key: 'civility', label: 'Civilité' },
  { key: 'first_name', label: 'Prénom' },
  { key: 'last_name', label: 'Nom' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Téléphone' },
  { key: 'business_role', label: 'Rôle' },
  { key: 'status', label: 'Statut' },
  { key: 'parcours', label: 'Parcours' },
];

const selectClass = 'w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm';

export default function MemberEditDialog({ profile, onClose, onSaved }) {
  const { user } = useAuth();
  const canSuspend = canSuspendAccounts(user);
  const [form, setForm] = useState(() => ({
    civility: profile.civility || '',
    first_name: profile.first_name || '',
    last_name: profile.last_name || '',
    email: profile.email || '',
    phone: profile.phone || '',
    business_role: profile.business_role || 'formateur',
    status: profile.status || 'pending',
    parcours: profile.parcours || '',
  }));
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const changed = FIELDS.filter((f) => (form[f.key] ?? '') !== (profile[f.key] ?? '')).map((f) => f.label);

  const save = async () => {
    if (!form.first_name || !form.last_name || !form.email) {
      toast({ title: 'Champs requis', description: 'Prénom, nom et email sont obligatoires.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const notify_title = changed.length ? 'Mise à jour de votre profil' : null;
      const notify_body = changed.length ? `Un administrateur a mis à jour votre profil : ${changed.join(', ')}.` : null;
      const res = await base44.functions.invoke('updateMemberProfile', {
        profile_id: profile.id,
        fields: Object.fromEntries(Object.entries(form).filter(([k,v]) => v !== (profile[k] ?? ''))),
        notify_title,
        notify_body,
      });
      if (res?.data?.error) throw new Error(res.data.error);
      toast({ title: 'Profil mis à jour' });
      onSaved();
      onClose();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Modifier le profil — {profile.first_name} {profile.last_name}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Civilité</Label>
            <MobileSelect value={form.civility} onChange={(v) => set('civility', v)} placeholder="—" options={[
              { value: '', label: '—' },
              { value: 'M.', label: 'M.' },
              { value: 'Mme', label: 'Mme' },
              { value: 'Autre', label: 'Autre' },
            ]} />
          </div>
          <div className="space-y-1.5">
            <Label>Téléphone</Label>
            <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Prénom</Label>
            <Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Nom</Label>
            <Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} />
          </div>
          <div className="space-y-1.5 col-span-2">
            <Label>Email</Label>
            <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Rôle</Label>
            <MobileSelect disabled={profile.status==='active'} value={form.business_role} onChange={(v) => set('business_role', v)} options={[
              { value: 'formateur', label: businessRoleLabel('formateur', form.civility) },
              { value: 'directeur', label: businessRoleLabel('directeur', form.civility) },
            ]} />
          </div>
          <div className="space-y-1.5">
            <Label>Statut</Label>
            {canSuspend ? <>
            <MobileSelect value={form.status} onChange={(v) => set('status', v)} options={[
              { value: 'pending', label: 'En attente' },
              ...(profile.status==='active'||profile.status==='suspended'?[{ value: 'active', label: 'Actif (approuvé)' }]:[]),
              { value: 'suspended', label: 'Suspendu' },
              ...(profile.status==='rejected'?[{value:'rejected',label:'Refusé (ancien statut)'}]:[]),
            ]} /></> : <p className="text-sm text-slate-500">{profile.status} — validation depuis la liste des demandes</p>}
          </div>
          <div className="space-y-1.5 col-span-2">
            <Label>Parcours de stage — texte historique</Label>
            <Textarea value={form.parcours} onChange={(e) => set('parcours', e.target.value)} rows={3} />
          </div>
        </div>
        {changed.length > 0 && (
          <div className="text-xs text-slate-500">
            Modifications : {changed.join(', ')}. Le membre sera notifié par email et sur son espace.
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
