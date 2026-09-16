import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { formatDate } from '@/lib/format';
import { Bell } from 'lucide-react';

export default function Notifications() {
  const { user } = useAuth();
  const { items, reload } = useCollection('Notification', { recipient_id: user?.id }, '-created_date', 50);

  const markAll = async () => {
    for (const n of items.filter((n) => !n.is_read)) {
      await base44.entities.Notification.update(n.id, { is_read: true });
    }
    reload();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Notifications</h1>
          <p className="text-slate-500 mt-1">Vos alertes et messages.</p>
        </div>
        {items.some((n) => !n.is_read) && (
          <button onClick={markAll} className="text-sm text-amber-600 font-medium hover:underline">
            Tout marquer lu
          </button>
        )}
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
          <div className="px-5 py-12 text-center text-slate-400 flex flex-col items-center gap-2">
            <Bell className="w-6 h-6" /> Aucune notification.
          </div>
        )}
      </div>
    </div>
  );
}