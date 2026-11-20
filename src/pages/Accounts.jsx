import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { logAction } from '@/lib/audit';
import { UserPlus } from 'lucide-react';

export default function Accounts() {
  const { items, reload } = useCollection('User', {}, '-created_date', 200);
  // Seuls les comptes du bureau sont gérés ici ; les formateurs et directeurs
  // sont gérés dans « Formateurs ».
  const admins = items.filter((u) => u.role === 'admin');
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);

  const invite = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await base44.users.inviteUser(email, 'admin');
      await logAction('account.invited', `user:${email}`);
      toast({ title: 'Invitation envoyée' });
      setOpen(false);
      setEmail('');
      reload();
    } catch (err) { toast({ title: 'Erreur', description: err.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div><h1 className="text-2xl font-semibold text-slate-900">Comptes du bureau</h1><p className="text-slate-500 mt-1">Invitez et gérez les comptes du bureau. Les formateurs et directeurs se gèrent dans « Formateurs ».</p></div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><UserPlus className="w-4 h-4 mr-2" />Inviter</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Inviter un compte bureau</DialogTitle></DialogHeader>
            <form onSubmit={invite} className="space-y-4">
              <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Envoi…' : 'Inviter'}</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr><th className="text-left font-medium px-5 py-2.5">Nom</th><th className="text-left font-medium px-5 py-2.5">Email</th><th className="text-left font-medium px-5 py-2.5">Rôle</th><th className="text-left font-medium px-5 py-2.5">Créé le</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {admins.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{u.full_name || '—'}</td>
                  <td className="px-5 py-3 text-slate-600">{u.email}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{u.role}</span></td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(u.created_date)}</td>
                </tr>
              ))}
              {admins.length === 0 && <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-400">Aucun compte.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md:hidden space-y-3">
        {admins.map((u) => (
          <div key={u.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium text-slate-900">{u.full_name || '—'}</div>
                <div className="text-sm text-slate-500">{u.email}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{u.role}</span>
            </div>
            <div className="text-sm text-slate-500 border-t border-slate-100 pt-2">Créé le {formatDateShort(u.created_date)}</div>
          </div>
        ))}
        {admins.length === 0 && <div className="text-center text-slate-400 py-10">Aucun compte.</div>}
      </div>
    </div>
  );
}