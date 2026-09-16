const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

export const formatEUR = (n) => eur.format(Number(n || 0));

export const formatDate = (d) => {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit', month: 'long', year: 'numeric',
    }).format(new Date(d));
  } catch { return String(d); }
};

export const formatDateShort = (d) => {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    }).format(new Date(d));
  } catch { return String(d); }
};

export const statusLabel = (s) => ({
  pending: 'En attente', validated: 'Validée', rejected: 'Refusée',
  cancelled: 'Annulée', active: 'Actif', suspended: 'Suspendu', archived: 'Archivé',
}[s] || s);

export const statusColor = (s) => ({
  pending: 'bg-amber-100 text-amber-700',
  validated: 'bg-green-100 text-green-700',
  active: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  cancelled: 'bg-red-100 text-red-700',
  suspended: 'bg-red-100 text-red-700',
  archived: 'bg-slate-100 text-slate-600',
}[s] || 'bg-slate-100 text-slate-600');