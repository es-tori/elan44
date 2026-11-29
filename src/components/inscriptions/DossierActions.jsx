import { isFullyPaid } from '@/lib/inscriptionDates';
import { ArrowLeftRight, Banknote, Check, FileCheck, Inbox, Mail, Megaphone, Receipt, Trash2, X } from 'lucide-react';

/** Boutons d'action d'un dossier (niveau 1 de la soumission). */
export default function DossierActions({ inscription, busy, actions, compact }) {
  const due = (inscription.contract_amount || 0) - (inscription.amount_paid || 0);
  const items = [];
  if (inscription.status === 'pending') {
    items.push({ key: 'validate', icon: Check, label: 'Valider', title: 'Valider (envoi email)', tone: 'text-green-600', bg: 'bg-green-50 text-green-700', onClick: () => actions.validate(inscription), disabled: busy });
    items.push({ key: 'reject', icon: X, label: 'Refuser', title: 'Refuser', tone: 'text-red-600', bg: 'bg-red-50 text-red-700', onClick: () => actions.reject(inscription.id) });
  }
  items.push({ key: 'relance', icon: Mail, label: 'Relancer', title: 'Relancer par email', tone: 'text-amber-600', bg: 'bg-amber-50 text-amber-700', onClick: () => actions.relance(inscription), disabled: busy });
  if (isFullyPaid(inscription)) {
    items.push({ key: 'convocation', icon: Megaphone, label: 'Convocation', title: 'Envoyer une convocation', tone: 'text-blue-600', bg: 'bg-blue-50 text-blue-700', onClick: () => actions.convocation(inscription), disabled: busy });
  }
  if (due > 0) {
    items.push({ key: 'encaisser', icon: Banknote, label: 'Encaisser', title: 'Encaisser (règlement hors ligne)', tone: 'text-emerald-600', bg: 'bg-emerald-50 text-emerald-700', onClick: () => actions.encaisser(inscription) });
  }
  if ((inscription.contract_amount || 0) > 0 && due <= 0) {
    items.push({ key: 'facture', icon: Receipt, label: 'Facture', title: 'Renvoyer la facture acquittée', tone: 'text-slate-500', bg: 'bg-slate-50 text-slate-600', onClick: () => actions.facture(inscription), disabled: busy });
  }
  items.push({ key: 'stage', icon: ArrowLeftRight, label: 'Stage', title: 'Changer de stage (ouvert ou fermé)', tone: 'text-indigo-600', bg: 'bg-indigo-50 text-indigo-700', onClick: () => actions.stage(inscription) });
  items.push({ key: 'pieces', icon: FileCheck, label: 'Pièces', title: 'Pièces jointes et signature', tone: 'text-slate-500', bg: 'bg-slate-50 text-slate-600', onClick: () => actions.pieces(inscription) });
  items.push({ key: 'emails', icon: Inbox, label: 'Emails', title: 'Aperçu des emails du dossier', tone: 'text-slate-500', bg: 'bg-slate-50 text-slate-600', onClick: () => actions.emails(inscription.id) });
  items.push({ key: 'delete', icon: Trash2, label: 'Supprimer', title: 'Supprimer (corbeille 30 j)', tone: 'text-slate-400', bg: 'bg-slate-50 text-slate-500', onClick: () => actions.remove(inscription) });

  if (compact) {
    return (
      <div className="flex flex-wrap gap-1">
        {items.map((item) => (
          <button
            key={item.key}
            onClick={item.onClick}
            disabled={item.disabled}
            title={item.title}
            aria-label={item.title}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-50 ${item.tone}`}
          >
            <item.icon className="w-4 h-4" />
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <button
          key={item.key}
          onClick={item.onClick}
          disabled={item.disabled}
          className={`min-h-[44px] px-3 rounded-lg text-sm inline-flex items-center gap-1.5 disabled:opacity-50 ${item.bg}`}
        >
          <item.icon className="w-4 h-4" />{item.label}
        </button>
      ))}
    </div>
  );
}