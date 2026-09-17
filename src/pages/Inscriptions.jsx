import { useState, useMemo } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { formatEUR, formatDateShort, statusColor, statusLabel } from '@/lib/format';
import { useToast } from '@/components/ui/use-toast';
import { Check, X, Mail, Download, Banknote } from 'lucide-react';
import { downloadCSV, downloadPDF } from '@/lib/exports';

const TABS = [
  { key: 'pending', label: 'En attente' },
  { key: 'validated', label: 'Validées' },
  { key: 'rejected', label: 'Refusées' },
  { key: 'cancelled', label: 'Annulées' },
  { key: 'all', label: 'Toutes' },
];

export default function Inscriptions() {
  const { items, reload } = useCollection('Inscription', {}, '-created_date', 200);
  const { items: stages } = useCollection('Stage', {}, '-created_date', 200);
  const { toast } = useToast();
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    let list = tab === 'all' ? items : items.filter((i) => i.status === tab);
    if (q) {
      const s = q.toLowerCase();
      list = list.filter((i) =>
        `${i.first_name} ${i.last_name} ${i.email} ${i.reference || ''}`.toLowerCase().includes(s)
      );
    }
    return list;
  }, [items, tab, q]);

  const stageLabel = (sid) => stages.find((s) => s.id === sid)?.code || '—';

  const act = async (id, status) => {
    try {
      await base44.entities.Inscription.update(id, { status });
      toast({ title: status === 'validated' ? 'Dossier validé' : 'Dossier refusé' });
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const relance = async (i) => {
    const subject = `Relance — inscription ${stageLabel(i.stage_id)}`;
    const restant = (i.contract_amount || 0) - (i.amount_paid || 0);
    const body = `Bonjour ${i.first_name},\n\nVotre dossier d'inscription (réf. ${i.reference}) est en attente. Montant restant dû : ${restant.toFixed(2)} €.\n\nMerci de régulariser votre situation.\n\nOFAC`;
    window.location.href = `mailto:${i.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    await base44.entities.Relance.create({ inscription_id: i.id, sent_date: new Date().toISOString(), method: 'email', status: 'prepared' });
    toast({ title: 'Relance préparée' });
  };

  const encaisser = async (i) => {
    if (!window.confirm(`Marquer ce dossier comme entièrement payé (${formatEUR(i.contract_amount)}) ?`)) return;
    try {
      await base44.entities.Inscription.update(i.id, { amount_paid: i.contract_amount });
      toast({ title: 'Paiement enregistré' });
      reload();
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
  };

  const exportData = (type) => {
    const headers = ['Stagiaire', 'Email', 'Stage', 'Reçue le', 'Dû', 'Encaissé', 'Statut'];
    const rows = filtered.map((i) => [`${i.first_name} ${i.last_name}`, i.email, stageLabel(i.stage_id), formatDateShort(i.created_date), i.contract_amount, i.amount_paid, i.status]);
    if (type === 'csv') downloadCSV('inscriptions', [headers, ...rows]);
    else downloadPDF('inscriptions', 'Inscriptions', headers, rows);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Inscriptions</h1>
        <p className="text-slate-500 mt-1">Validez et suivez les dossiers stagiaires.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
              tab === t.key ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher nom, email…"
          className="ml-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm w-full sm:w-64"
        />
        <button onClick={() => exportData('csv')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />CSV</button>
        <button onClick={() => exportData('pdf')} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"><Download className="w-4 h-4" />PDF</button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Stagiaire</th>
                <th className="text-left font-medium px-5 py-2.5">Stage</th>
                <th className="text-left font-medium px-5 py-2.5">Reçue le</th>
                <th className="text-left font-medium px-5 py-2.5">Paiement</th>
                <th className="text-left font-medium px-5 py-2.5">Statut</th>
                <th className="text-left font-medium px-5 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                    <div className="text-xs text-slate-500">{i.email}</div>
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-600">{stageLabel(i.stage_id)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatDateShort(i.created_date)}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</td>
                  <td className="px-5 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex gap-1">
                      {i.status === 'pending' && (
                        <>
                          <button onClick={() => act(i.id, 'validated')} className="p-1.5 rounded-lg text-green-600 hover:bg-green-50" title="Valider"><Check className="w-4 h-4" /></button>
                          <button onClick={() => act(i.id, 'rejected')} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" title="Refuser"><X className="w-4 h-4" /></button>
                          <button onClick={() => relance(i)} className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50" title="Préparer une relance"><Mail className="w-4 h-4" /></button>
                        </>
                      )}
                      {(i.contract_amount || 0) - (i.amount_paid || 0) > 0 && (
                        <button onClick={() => encaisser(i)} className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Encaisser (règlement hors ligne)"><Banknote className="w-4 h-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-400">Aucun dossier.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}