import { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useAdminAccounts } from '@/hooks/useAdminAccounts';
import { canManageAdminRoles } from '@/lib/accessRoles';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
const LABELS = { super_administrateur: 'Super administrateur', administrateur_membre: 'Administrateur membre', administrateur_bureau: 'Administrateur bureau' };
export default function Accounts() {
  const { user } = useAuth();
  const { items, reload, loading, error } = useAdminAccounts();
  const allowed = canManageAdminRoles(user);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('administrateur_bureau');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const save = async (action, target = {}) => {
    if (!allowed) return;
    setSaving(true);
    try {
      const r = await base44.functions.invoke('manageAccounts', { action, email, access_role: role, ...target });
      if (r.data?.error) throw new Error(r.data.error);
      toast({ title: r.data?.role_assignment_required ? 'Invitation envoyée. Attribuez le rôle après la création du compte.' : 'Rôle enregistré' });
      await reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-semibold">Comptes administrateurs</h1><p className="text-slate-500">Seul le super administrateur attribue les niveaux bureau et membre.</p></div>
    {loading && <p>Chargement…</p>}{error && <p role="alert">Impossible de charger les comptes.</p>}
    <div className="space-y-3">{items.map(u => <div key={u.id} className="border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-medium">{u.full_name || u.email}</p><p className="text-sm text-slate-500">{u.email} · {LABELS[u.access_role]}</p></div>
      {allowed && u.id !== user.id && u.access_role !== 'super_administrateur' && <select aria-label={'Rôle de ' + u.email} value={u.access_role} disabled={saving} onChange={e => save('set_admin_role', { user_id: u.id, access_role: e.target.value })} className="border rounded-md p-2">
        <option value="administrateur_bureau">Administrateur bureau</option><option value="administrateur_membre">Administrateur membre</option>
      </select>}
    </div>)}</div>
    {allowed && <form onSubmit={e => { e.preventDefault(); save('set_admin_role'); }} className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Attribuer un rôle à un compte existant</h2>
      <Input type="email" aria-label="Email du compte" placeholder="Email du compte" value={email} onChange={e => setEmail(e.target.value)} required />
      <select aria-label="Niveau administrateur" value={role} onChange={e => setRole(e.target.value)} className="border rounded-md p-2"><option value="administrateur_bureau">Administrateur bureau</option><option value="administrateur_membre">Administrateur membre</option></select>
      <div className="flex gap-2"><Button disabled={saving}>Attribuer</Button><Button type="button" variant="outline" disabled={saving || !email} onClick={() => save('invite_admin')}>Inviter un nouveau compte</Button></div>
      <p className="text-sm text-slate-500">Une invitation seule ne donne aucun droit administrateur. Attribuez le rôle une fois le compte créé.</p>
    </form>}
  </div>;
}
