import { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { isAdmin } from '@/lib/roles';
import { formatDate } from '@/lib/format';
import { logAction } from '@/lib/audit';
import { Bell, Send } from 'lucide-react';

const TARGETS = [
  { value: 'all', label: 'Tous les membres' },
  { value: 'formateurs', label: 'Formateurs' },
  { value: 'directeurs', label: 'Directeurs' },
  { value: 'bureau', label: 'Bureau / Permanents' },
];

export default function Notifications() {
  const { user } = useAuth();
  const admin = isAdmin(user);
  const { items, reload } = useCollection('Notification', { recipient_id: user?.id }, '-created_date', 50);
  const { items: profiles } = useCollection('Profile', { status: 'active' }, '-created_date', 200);
  const { items: users } = useCollection('User', {}, '-created_date', 200);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState({ title: '', body: '' });
  const [target, setTarget] = useState('all');
  const [saving, setSaving] = useState(false);

  const markAll = async () => {
    for (const n of items.filter((n) => !n.is_read)) {
      await base44.entities.Notification.update(n.id, { is_read: true });
    }
    reload();
  };

  const send = async (e) => {
    e.preventDefault();
    if (!msg.title) return;
    setSaving(true);
    try {
      let recipientIds = [];
      if (target === 'bureau') {
        recipientIds = users.filter((u) => u.role === 'admin').map((u) => u.id);
      } else {
        let list = profiles;
        if (target === 'formateurs') list = list.filter((p) => p.business_role === 'formateur');
        if (target === 'directeurs') list = list.filter((p) => p.business_role === 'directeur');
        recipientIds = list.map((p) => p.created_by_id).filter(Boolean);
      }
      recipientIds = Array.from(new Set(recipientIds));
      if (recipientIds.length === 0) {
        toast({ title: 'Aucun destinataire', description: 'Aucun compte ne correspond à cette cible.', variant: 'destructive' });
        setSaving(false);
        return;
      }
      await base44.entities.Notification.bulkCreate(
        recipientIds.map((rid) => ({ recipient_id: rid, sender_id: user.id, type: 'message', title: msg.title, body: msg.body, is_read: false }))
      );
      await logAction('notification.sent', `target:${target};to:${recipientIds.length}`);
      toast({ title: 'Message envoyé', description: `${recipientIds.length} destinataire(s)` });
      setOpen(false);
      setMsg({ title: '', body: '' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Notifications</h1>
          <p className="text-slate-500 mt-1">Vos alertes et messages.</p>
        </div>
        <div className="flex items-center gap-3">
          {admin && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button variant="outline"><Send className="w-4 h-4 mr-2" />Nouveau message</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Message ciblé</DialogTitle></DialogHeader>
                <form onSubmit={send} className="space-y-4">
                  <div className="space-y-1.5"><Label>Destinataires</Label>
                    <select className="w-full h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                      {TARGETS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5"><Label>Titre *</Label><Input value={msg.title} onChange={(e) => setMsg((m) => ({ ...m, title: e.target.value }))} required /></div>
                  <div className="space-y-1.5"><Label>Message</Label><Textarea value={msg.body} onChange={(e) => setMsg((m) => ({ ...m, body: e.target.value }))} rows={4} /></div>
                  <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Envoi…' : 'Envoyer'}</Button></DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
          {items.some((n) => !n.is_read) && <button onClick={markAll} className="text-sm text-amber-600 font-medium hover:underline">Tout marquer lu</button>}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {items.map((n) => (
          <div key={n.id} className={`px-5 py-4 flex gap-3 ${!n.is_read ? 'bg-amber-50/40' : ''}`}>
            <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.is_read ? 'bg-transparent' : 'bg-amber-500'}`} />
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-slate-900">{n.title}</div>
                <div className="text-xs text-slate-400 tabular-nums">{formatDate(n.created_date)}</div>
              </div>
              {n.body && <p className="text-sm text-slate-600 mt-0.5">{n.body}</p>}
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="px-5 py-12 text-center text-slate-400 flex flex-col items-center gap-2"><Bell className="w-6 h-6" /> Aucune notification.</div>
        )}
      </div>
    </div>
  );
}