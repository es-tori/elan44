// In-app notifications for the Permanents' side of the expense workflow.
// Every write is best-effort: a notification failure must never lose the
// expense change that triggered it.

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

export async function notifyPermanents(svc, { senderId, type, title, body, context }) {
  try {
    const [adminsRes, permsRes] = await Promise.allSettled([
      svc.entities.User.filter({ $or: [{ role: 'admin' }, { access_role: { $in: ['super_administrateur', 'administrateur_membre', 'administrateur_bureau'] } }] }, '-created_date', 200),
      svc.entities.Profile.filter({ business_role: 'permanent', status: 'active' }, '-created_date', 200),
    ]);
    const ids = new Set();
    if (adminsRes.status === 'fulfilled') {
      listOf(adminsRes.value).forEach((u) => { if (u?.id) ids.add(u.id); });
    }
    if (permsRes.status === 'fulfilled') {
      listOf(permsRes.value).forEach((p) => { if (p?.owner_user_id) ids.add(p.owner_user_id); });
    }
    if (senderId) ids.delete(senderId);
    if (ids.size === 0) return 0;
    const rows = [...ids].map((rid) => ({
      recipient_id: rid,
      sender_id: senderId || '',
      type,
      title,
      body,
      context: context || '',
      is_read: false,
    }));
    const created = await svc.entities.Notification.bulkCreate(rows).catch(() => null);
    return Array.isArray(created) ? created.length : rows.length;
  } catch (e) {
    return 0;
  }
}

export const euro = (n) => `${Number(n || 0).toFixed(2).replace('.', ',')} €`;

export const frenchDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR');
};
