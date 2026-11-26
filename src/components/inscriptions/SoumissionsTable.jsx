import { Fragment, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { useAuth } from '@/lib/AuthContext';
import { formatEUR, formatDateShort, statusColor, statusLabel } from '@/lib/format';
import { ArrowLeftRight, Banknote, Check, ChevronDown, ChevronRight, FileCheck, Inbox, Mail, Megaphone, Receipt, SlidersHorizontal, Trash2, X } from 'lucide-react';
import AnswerGrid from '@/components/inscriptions/AnswerGrid';
import AnswersDisplayDialog from '@/components/inscriptions/AnswersDisplayDialog';

const CORE_IDS = ['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'];
const CORE_COLUMNS = [
  { id: 'first_name', label: 'Prénom', type: 'text', width: 150 },
  { id: 'last_name', label: 'Nom', type: 'text', width: 150 },
  { id: 'email', label: 'Email', type: 'email', width: 200 },
  { id: 'phone', label: 'Téléphone', type: 'tel', width: 140 },
  { id: 'birth_date', label: 'Naissance', type: 'date', width: 140 },
  { id: 'message', label: 'Message', type: 'longtext', width: 220 },
];

// Champs réunis dans une seule colonne du tableau des réponses.
const buildGroups = (fields) => {
  const text = (f) => (f.label || '').toLowerCase();
  const street = fields.find((f) => /rue/.test(text(f)));
  const postal = fields.find((f) => /code postal/.test(text(f)));
  const city = fields.find((f) => /^ville\b/.test(text(f).trim()));
  const emergency = fields.filter((f) => /urgence/.test(text(f)));
  const emergencyName = emergency.find((f) => /nom/.test(text(f)) && !/pr[ée]nom/.test(text(f)));
  const emergencyFirst = emergency.find((f) => /pr[ée]nom/.test(text(f)));

  const groups = [];
  const address = [street?.id, postal?.id, city?.id].filter(Boolean);
  if (address.length > 1) {
    groups.push({ id: 'group_address', kind: 'group', label: 'Adresse', width: 280, hidden: false, sources: address });
  }
  const contact = [emergencyName?.id, emergencyFirst?.id].filter(Boolean);
  if (contact.length > 1) {
    groups.push({ id: 'group_emergency', kind: 'group', label: "Contact d'urgence", width: 220, hidden: false, sources: contact });
  }
  return groups;
};

const defaultColumns = (fields) => {
  const groups = buildGroups(fields);
  const grouped = new Set(groups.flatMap((g) => g.sources));
  const core = CORE_COLUMNS.map((c) => {
    const field = fields.find((f) => f.id === c.id);
    return { id: c.id, kind: 'core', label: field?.label || c.label, width: c.width, hidden: false };
  });
  const out = [...core];
  for (const f of fields.filter((x) => !CORE_IDS.includes(x.id))) {
    const group = groups.find((g) => g.sources[0] === f.id);
    if (group) out.push(group);
    out.push({
      id: f.id,
      kind: 'field',
      label: f.label || 'Question',
      width: f.type === 'longtext' ? 240 : 180,
      hidden: grouped.has(f.id),
    });
  }
  return out;
};

// Le réglage enregistré prime ; les questions ajoutées au formulaire depuis
// sont reprises automatiquement, et celles qui n'existent plus sont retirées.
const buildColumns = (config, fields) => {
  const base = defaultColumns(fields);
  const baseById = Object.fromEntries(base.map((c) => [c.id, c]));
  const saved = (config?.columns || [])
    .filter((c) => c.kind === 'custom' || c.kind === 'group' || baseById[c.id])
    .map((c) => ({ ...(baseById[c.id] || {}), ...c }));
  const savedIds = new Set(saved.map((c) => c.id));
  return [...saved, ...base.filter((c) => !savedIds.has(c.id))].map((c) => {
    const field = fields.find((f) => f.id === c.id);
    const coreType = CORE_COLUMNS.find((x) => x.id === c.id)?.type;
    if (c.kind === 'group') {
      return {
        ...c,
        type: 'group',
        options: [],
        parts: (c.sources || []).map((id) => ({
          id,
          label: fields.find((f) => f.id === id)?.label || '',
          type: fields.find((f) => f.id === id)?.type || 'text',
        })),
      };
    }
    return { ...c, type: c.kind === 'custom' ? 'text' : field?.type || coreType || 'text', options: field?.options || [] };
  });
};

/** Boutons d'action d'un dossier (niveau 1 de la soumission). */
function DossierActions({ inscription, busy, actions, compact }) {
  const due = (inscription.contract_amount || 0) - (inscription.amount_paid || 0);
  const items = [];
  if (inscription.status === 'pending') {
    items.push({ key: 'validate', icon: Check, label: 'Valider', title: 'Valider (envoi email)', tone: 'text-green-600', bg: 'bg-green-50 text-green-700', onClick: () => actions.validate(inscription), disabled: busy });
    items.push({ key: 'reject', icon: X, label: 'Refuser', title: 'Refuser', tone: 'text-red-600', bg: 'bg-red-50 text-red-700', onClick: () => actions.reject(inscription.id) });
  }
  items.push({ key: 'relance', icon: Mail, label: 'Relancer', title: 'Relancer par email', tone: 'text-amber-600', bg: 'bg-amber-50 text-amber-700', onClick: () => actions.relance(inscription), disabled: busy });
  if (inscription.status === 'validated') {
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
      <div className="flex gap-1">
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

/**
 * Soumissions : un tableau à deux niveaux. Le premier reprend le dossier et
 * ses actions, le second déplie les champs du formulaire remplis.
 */
export default function SoumissionsTable({ inscriptions, stages, lastRelance, busy, canEdit, actions, onSaved }) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(() => new Set());
  const [displayOpen, setDisplayOpen] = useState(false);
  const { items: configs, reload: reloadConfig } = useCollection('InscriptionTableConfig', { key: 'global' }, '-created_date', 1);
  const { items: forms } = useCollection('InscriptionForm', { is_active: true, is_default: true }, '-created_date', 1);

  const fields = forms[0]?.fields || [];
  const config = configs[0];
  const columns = useMemo(() => buildColumns(config, fields), [config, fields]);

  const saveColumns = async (next) => {
    if (config) await base44.entities.InscriptionTableConfig.update(config.id, { columns: next });
    else await base44.entities.InscriptionTableConfig.create({ key: 'global', columns: next });
    reloadConfig();
  };

  const toggle = (id) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const stageLabel = (stageId) => stages.find((s) => s.id === stageId)?.code || '—';
  const authorName = user?.full_name || user?.email || '';

  const grid = (inscription) => (
    <AnswerGrid
      inscription={inscription}
      columns={columns}
      canEdit={canEdit}
      authorName={authorName}
      onSaved={onSaved}
      onOpenPieces={actions.pieces}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {inscriptions.length} soumission(s) · dépliez une ligne pour voir les réponses du formulaire.
        </p>
        <button
          onClick={() => setDisplayOpen(true)}
          className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-4 h-4" />Affichage
        </button>
      </div>

      {/* Niveau 1 et 2, version bureau */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="w-10 px-3 py-2.5" />
                <th className="text-left font-medium px-3 py-2.5">Stagiaire</th>
                <th className="text-left font-medium px-3 py-2.5">Stage</th>
                <th className="text-left font-medium px-3 py-2.5">Reçue le</th>
                <th className="text-left font-medium px-3 py-2.5">Paiement</th>
                <th className="text-left font-medium px-3 py-2.5">Statut</th>
                <th className="text-left font-medium px-3 py-2.5">Dernière relance</th>
                <th className="text-left font-medium px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inscriptions.map((i) => {
                const relance = lastRelance[i.id];
                const open = expanded.has(i.id);
                return (
                  <Fragment key={i.id}>
                    <tr className={open ? 'bg-slate-50/60' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-3 align-top">
                        <button
                          onClick={() => toggle(i.id)}
                          aria-label={open ? 'Masquer les réponses' : 'Afficher les réponses'}
                          title={open ? 'Masquer les réponses' : 'Afficher les réponses'}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100"
                        >
                          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                        <div className="text-xs text-slate-500">{i.email}</div>
                        <div className="text-[11px] font-mono text-slate-400">{i.reference}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600">{stageLabel(i.stage_id)}</td>
                      <td className="px-3 py-3 text-slate-600 tabular-nums">{formatDateShort(i.created_date)}</td>
                      <td className="px-3 py-3 text-slate-600 tabular-nums">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</td>
                      <td className="px-3 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
                      </td>
                      <td className="px-3 py-3 text-slate-600 tabular-nums">
                        {relance ? (
                          <div>
                            <div>{formatDateShort(relance.sent_date)}</div>
                            {relance.status === 'failed' && <div className="text-xs text-red-500">échec</div>}
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-3">
                        <DossierActions inscription={i} busy={busy === i.id} actions={actions} compact />
                      </td>
                    </tr>
                    {open && (
                      <tr>
                        <td />
                        <td colSpan={7} className="px-3 pb-4 pt-1">{grid(i)}</td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {inscriptions.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-400">Aucune soumission.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Version mobile */}
      <div className="md:hidden space-y-3">
        {inscriptions.map((i) => {
          const relance = lastRelance[i.id];
          const open = expanded.has(i.id);
          return (
            <div key={i.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-900">{i.first_name} {i.last_name}</div>
                  <div className="text-xs text-slate-500">{i.email}</div>
                  <div className="text-[11px] font-mono text-slate-400">{i.reference}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(i.status)}`}>{statusLabel(i.status)}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-sm">
                <div><span className="text-slate-400">Stage</span> <span className="font-mono text-slate-600">{stageLabel(i.stage_id)}</span></div>
                <div><span className="text-slate-400">Reçue le</span> <span className="text-slate-600">{formatDateShort(i.created_date)}</span></div>
                <div><span className="text-slate-400">Paiement</span> <span className="text-slate-600">{formatEUR(i.amount_paid)} / {formatEUR(i.contract_amount)}</span></div>
                <div><span className="text-slate-400">Relance</span> <span className="text-slate-600">{relance ? formatDateShort(relance.sent_date) : '—'}</span></div>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <DossierActions inscription={i} busy={busy === i.id} actions={actions} />
              </div>
              <button
                onClick={() => toggle(i.id)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700"
              >
                {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                {open ? 'Masquer les réponses' : 'Voir les réponses du formulaire'}
              </button>
              {open && grid(i)}
            </div>
          );
        })}
        {inscriptions.length === 0 && <div className="text-center text-slate-400 py-10">Aucune soumission.</div>}
      </div>

      <AnswersDisplayDialog
        open={displayOpen}
        onClose={() => setDisplayOpen(false)}
        columns={columns}
        onSave={saveColumns}
      />
    </div>
  );
}