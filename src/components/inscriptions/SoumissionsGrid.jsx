import { useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { formatEUR, formatDateShort, statusColor, statusLabel } from '@/lib/format';
import { Pin } from 'lucide-react';
import { AnswerCell, GroupCell } from '@/components/inscriptions/AnswerGrid';
import DossierActions from '@/components/inscriptions/DossierActions';

// Colonnes du dossier toujours affichées, avant et après les réponses.
const META_BEFORE = [
  { id: '__index', label: 'N°', width: 48, fixed: true },
  { id: '__name', label: 'Nom complet', width: 210, fixed: true },
  { id: '__stage', label: 'Stage', width: 130 },
];
const META_AFTER = [
  { id: '__payment', label: 'Paiement', width: 150 },
  { id: '__status', label: 'Statut', width: 120 },
  { id: '__relance', label: 'Relance', width: 110 },
  { id: '__actions', label: 'Actions', width: 380 },
];

// Nom et prénom sont déjà repris dans la colonne « Nom complet ».
const HIDDEN_FROM_GRID = ['first_name', 'last_name'];

const buildBase = (columns) => [
  ...META_BEFORE,
  ...columns.filter((c) => !c.hidden && !HIDDEN_FROM_GRID.includes(c.id)),
  ...META_AFTER,
];

// Applique le réglage enregistré (largeur, colonnes figées, ordre) et place
// les colonnes figées en tête pour qu'elles restent collées à gauche.
const buildLayout = (base, saved) => {
  const savedCols = saved?.columns || [];
  const savedById = Object.fromEntries(savedCols.map((c) => [c.id, c]));
  const merged = base.map((c) => ({
    ...c,
    width: Number(savedById[c.id]?.width) || c.width,
    pinned: c.fixed ? true : Boolean(savedById[c.id]?.pinned),
  }));
  const savedOrder = savedCols.map((c) => c.id).filter((id) => merged.some((m) => m.id === id));
  const ordered = [
    ...savedOrder.map((id) => merged.find((m) => m.id === id)),
    ...merged.filter((m) => !savedOrder.includes(m.id)),
  ];
  const pinned = ordered
    .filter((c) => c.pinned)
    .sort((a, b) => Number(Boolean(b.fixed)) - Number(Boolean(a.fixed)));
  return [...pinned, ...ordered.filter((c) => !c.pinned)];
};

/**
 * Tableau quadrillé des soumissions : une ligne par dossier, toutes les
 * réponses en colonnes. Largeur réglable au glisser, colonnes à figer.
 */
export default function SoumissionsGrid({ inscriptions, columns, stages, lastRelance, busy, canEdit, actions, onSaved, authorName }) {
  const { items: configs, reload } = useCollection('InscriptionTableConfig', { key: 'grid' }, '-created_date', 1);
  const saved = configs[0];
  const base = useMemo(() => buildBase(columns), [columns]);
  const layout = useMemo(() => buildLayout(base, saved), [base, saved]);
  const [cols, setCols] = useState(layout);
  const colsRef = useRef(cols);

  useEffect(() => { setCols(layout); }, [layout]);
  useEffect(() => { colsRef.current = cols; }, [cols]);

  const persist = async (next) => {
    const payload = next.map((c) => ({ id: c.id, label: c.label, width: Math.round(c.width), pinned: Boolean(c.pinned) }));
    if (saved) await base44.entities.InscriptionTableConfig.update(saved.id, { columns: payload });
    else await base44.entities.InscriptionTableConfig.create({ key: 'grid', columns: payload });
    reload();
  };

  const startResize = (event, id) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = colsRef.current.find((c) => c.id === id)?.width || 180;
    const move = (e) => {
      const width = Math.max(70, Math.round(startWidth + e.clientX - startX));
      setCols((list) => list.map((c) => (c.id === id ? { ...c, width } : c)));
    };
    const stop = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
      document.body.style.userSelect = '';
      persist(colsRef.current);
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
  };

  const togglePin = (id) => {
    const next = buildLayout(base, {
      columns: colsRef.current.map((c) => ({ id: c.id, width: c.width, pinned: c.id === id ? !c.pinned : c.pinned })),
    });
    setCols(next);
    persist(next);
  };

  let offset = 0;
  const rendered = cols.map((c) => {
    const left = c.pinned ? offset : null;
    if (c.pinned) offset += c.width;
    return { ...c, left };
  });
  const lastPinnedId = [...rendered].reverse().find((c) => c.pinned)?.id;
  const totalWidth = rendered.reduce((sum, c) => sum + c.width, 0);

  const stageLabel = (stageId) => stages.find((s) => s.id === stageId)?.code || '—';

  const renderCell = (inscription, column, index) => {
    if (column.id === '__index') return <span className="text-xs tabular-nums text-slate-400">{index + 1}</span>;
    if (column.id === '__name') {
      return (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-900">{inscription.first_name} {inscription.last_name}</div>
          <div className="truncate text-xs text-slate-500">{inscription.email}</div>
          <div className="truncate font-mono text-[11px] text-slate-400">{inscription.reference}</div>
        </div>
      );
    }
    if (column.id === '__stage') return <span className="font-mono text-slate-600">{stageLabel(inscription.stage_id)}</span>;
    if (column.id === '__payment') {
      const due = (inscription.contract_amount || 0) - (inscription.amount_paid || 0);
      return (
        <div className="tabular-nums">
          <div className="text-slate-700">{formatEUR(inscription.amount_paid)}</div>
          <div className="text-xs text-slate-400">sur {formatEUR(inscription.contract_amount)}</div>
          {due > 0 && <div className="text-xs text-amber-600">reste {formatEUR(due)}</div>}
        </div>
      );
    }
    if (column.id === '__status') {
      return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(inscription.status)}`}>{statusLabel(inscription.status)}</span>;
    }
    if (column.id === '__relance') {
      const relance = lastRelance?.[inscription.id];
      if (!relance) return <span className="text-slate-400">—</span>;
      return (
        <div className="tabular-nums text-slate-600">
          <div>{formatDateShort(relance.sent_date)}</div>
          {relance.status === 'failed' && <div className="text-xs text-red-500">échec</div>}
        </div>
      );
    }
    if (column.id === '__actions') {
      return <DossierActions inscription={inscription} busy={busy === inscription.id} actions={actions} compact />;
    }
    if (column.type === 'group') {
      return (
        <GroupCell
          inscription={inscription}
          column={column}
          canEdit={canEdit}
          authorName={authorName}
          onSaved={onSaved}
        />
      );
    }
    return (
      <AnswerCell
        inscription={inscription}
        column={column}
        canEdit={canEdit}
        authorName={authorName}
        onSaved={onSaved}
        onOpenPieces={actions.pieces}
      />
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="max-h-[72vh] overflow-auto">
        <table className="table-fixed border-collapse text-sm" style={{ width: totalWidth }}>
          <colgroup>
            {rendered.map((c) => <col key={c.id} style={{ width: c.width }} />)}
          </colgroup>
          <thead>
            <tr>
              {rendered.map((c) => (
                <th
                  key={c.id}
                  style={{ left: c.left ?? undefined }}
                  className={`group/th sticky top-0 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left align-bottom text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${c.pinned ? 'z-40' : 'z-30'} ${c.id === lastPinnedId ? 'shadow-[2px_0_0_0_#cbd5e1]' : ''}`}
                >
                  <div className="flex items-center gap-1">
                    <span className="truncate">{c.label}</span>
                    {!c.fixed && (
                      <button
                        type="button"
                        onClick={() => togglePin(c.id)}
                        title={c.pinned ? 'Détacher la colonne' : 'Figer la colonne'}
                        aria-label={c.pinned ? 'Détacher la colonne' : 'Figer la colonne'}
                        className={`ml-auto shrink-0 rounded p-0.5 hover:bg-slate-200 ${c.pinned ? 'text-blue-600' : 'text-slate-300 group-hover/th:text-slate-500'}`}
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <span
                    onMouseDown={(e) => startResize(e, c.id)}
                    role="separator"
                    aria-label={`Ajuster la colonne ${c.label}`}
                    className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-blue-400/60"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inscriptions.map((inscription, index) => (
              <tr key={inscription.id} className="group">
                {rendered.map((c) => (
                  <td
                    key={c.id}
                    style={{ left: c.left ?? undefined }}
                    className={`border-b border-r border-slate-200 px-2 py-1.5 align-top ${c.pinned ? 'sticky z-10 bg-white group-hover:bg-slate-50' : ''} ${c.id === lastPinnedId ? 'shadow-[2px_0_0_0_#e2e8f0]' : ''}`}
                  >
                    {renderCell(inscription, c, index)}
                  </td>
                ))}
              </tr>
            ))}
            {!inscriptions.length && (
              <tr>
                <td colSpan={rendered.length} className="px-4 py-10 text-center text-slate-400">Aucune soumission.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}