import { notificationQuery, notificationIsRead } from '@/lib/notificationAccess';
import { useAdminAccounts } from '@/hooks/useAdminAccounts';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { Bell, ChevronRight, Send } from 'lucide-react';
import MobileSelect from '@/components/ui/mobile-select';

const TARGETS = [
  { value: 'all', label: 'Tous les membres' },
  { value: 'formateurs', label: 'Formateurs' },
  { value: 'directeurs', label: 'Directeurs' },
  { value: 'bureau', label: 'Bureau / Permanents' },
];

const TYPE_LABELS = {
  stage_convocation_reminder: 'Rappel de convocations',
  frais_attribution: 'Frais attribué',
  frais_a_verifier: 'Frais à vérifier',
  frais_refuse: 'Frais refusé',
  frais_justificatif: 'Justificatif demandé',
  frais_justificatif_depose: 'Justificatif déposé',
  message: 'Message',
};

export default function Notifications() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const admin = isAdmin(user);
  const { items, reload, setItems } = useCollection('Notification', notificationQuery(user?.id), '-created_date', 50);
  const { items: profiles } = useCollection('Profile', { status: 'active' }, '-created_date', 200);
  const { items: users } = useAdminAccounts();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState({ title: '', body: '' });
  const [target, setTarget] = useState('all');
  const [saving, setSaving] = useState(false);

  const unread = items.filter((n) => !notificationIsRead(n, user?.id)).length;

  const openNotif = async (n) => {
    if (!notificationIsRead(n, user?.id)) {
      const shared=n.type==='stage_convocation_reminder';
      setItems((prev) => (prev || []).map((x) => x.id!==n.id?x:shared?{...x,read_by:[...(x.read_by||[]),user.id]}:{...x,is_read:true}));
      if(shared)await base44.functions.invoke('stageConvocations',{action:'mark_read',notification_id:n.id});
      else await base44.entities.Notification.update(n.id, { is_read: true }).catch(() => null);
    }
    if (n.context) navigate(n.context);
  };

  const markAll = async () => {
    await base44.entities.Notification.updateMany(
      { recipient_id: user.id, is_read: false, type: { $ne: 'stage_convocation_reminder' } },
      { $set: { is_read: true } },
    ).catch(() => null);
    if(admin)await base44.functions.invoke('stageConvocations',{action:'mark_read'});
    reload();
  };

  const send = async (e) => {
    e.preventDefault();
    if (!msg.title) return;
    setSaving(true);
    try {
      let recipientIds = [];
      if (target === 'bureau') {
        recipientIds = users.filter((u) => isAdmin(u)).map((u) => u.id);
      } else {
        let list = profiles;
        if (target === 'formateurs') list = list.filter((p) => p.business_role === 'formateur');
        if (target === 'directeurs') list = list.filter((p) => p.business_role === 'directeur');
        recipientIds = list.map((p) => p.owner_user_id).filter(Boolean);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
            Notifications
            {unread > 0 && (
              <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-xs font-semibold tabular-nums">
                {unread}
              </span>
            )}
          </h1>
          <p className="text-slate-500 mt-1">
            {unread > 0 ? `${unread} notification${unread > 1 ? 's' : ''} non lue${unread > 1 ? 's' : ''}.` : 'Vos alertes et messages.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {admin && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button variant="outline"><Send className="w-4 h-4 mr-2" />Nouveau message</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Message ciblé</DialogTitle></DialogHeader>
                <form onSubmit={send} className="space-y-4">
                  <div className="space-y-1.5"><Label>Destinataires</Label>
                    <MobileSelect value={target} onChange={setTarget} className="h-10"
                      options={TARGETS.map((t) => ({ value: t.value, label: t.label }))} />
                  </div>
                  <div className="space-y-1.5"><Label>Titre *</Label><Input value={msg.title} onChange={(e) => setMsg((m) => ({ ...m, title: e.target.value }))} required /></div>
                  <div className="space-y-1.5"><Label>Message</Label><Textarea value={msg.body} onChange={(e) => setMsg((m) => ({ ...m, body: e.target.value }))} rows={4} /></div>
                  <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Envoi…' : 'Envoyer'}</Button></DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )}
          {unread > 0 && <button onClick={markAll} className="text-sm text-amber-600 font-medium hover:underline">Tout marquer lu</button>}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
        {items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => openNotif(n)}
            className={`w-full text-left px-5 py-4 flex gap-3 transition-colors hover:bg-slate-50 ${!notificationIsRead(n, user?.id) ? 'bg-amber-50/40' : ''}`}
          >
            <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${notificationIsRead(n, user?.id) ? 'bg-transparent' : 'bg-amber-500'}`} />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`font-medium ${notificationIsRead(n, user?.id) ? 'text-slate-700' : 'text-slate-900'}`}>{n.title}</span>
                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500 bg-slate-100 rounded-full px-2 py-0.5">
                  {TYPE_LABELS[n.type] || 'Notification'}
                </span>
              </div>
              {n.body && <p className="text-sm text-slate-600 mt-1">{n.body}</p>}
              <div className="text-xs text-slate-400 mt-1 tabular-nums">{formatDate(n.created_date)}</div>
            </div>
            {n.context && <ChevronRight className="w-4 h-4 text-slate-300 shrink-0 mt-1" />}
          </button>
        ))}
        {items.length === 0 && (
          <div className="px-5 py-12 text-center text-slate-400 flex flex-col items-center gap-2"><Bell className="w-6 h-6" /> Aucune notification.</div>
        )}
      </div>
    </div>
  );
}
