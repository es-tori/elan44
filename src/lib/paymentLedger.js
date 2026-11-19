// Règles de calcul des paiements — SOURCE UNIQUE pour tous les onglets
// (Super Admin, Finances > Paiements, Suivi financier, Tableau de bord).
// Le socle comptable est PaymentAttempt (transactions Stripe). Aucun enregistrement
// n'est supprimé ni masqué : doublons et orphelins sont seulement écartés des totaux
// et signalés séparément pour vérification.

export const OPEN_STATUSES = ['created', 'pending', 'action_required'];
export const FAILED_STATUSES = ['failed', 'expired'];
export const DUPLICATE = 'doublon';
export const ORPHAN = 'orphelin';
export const DELETED_DOSSIER = 'dossier_supprime';

export const ANOMALY_LABEL = {
  [DUPLICATE]: 'Doublon (même session ou clé d’idempotence)',
  [ORPHAN]: 'Paiement orphelin (dossier introuvable)',
  [DELETED_DOSSIER]: 'Dossier supprimé (corbeille)',
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const sum = (rows) => rows.reduce((s, r) => s + num(r.attempt.amount), 0);

function groupBy(list, keyFn) {
  const map = new Map();
  for (const item of list) {
    const key = keyFn(item);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return Array.from(map.values());
}

export function buildLedger({ attempts = [], inscriptions = [], stages = [], mode = 'live' }) {
  const insById = Object.fromEntries(inscriptions.map((i) => [i.id, i]));
  const stageById = Object.fromEntries(stages.map((s) => [s.id, s]));

  const ordered = [...attempts].sort(
    (a, b) => String(a.created_date || '').localeCompare(String(b.created_date || ''))
  );

  const duplicateIds = new Set();
  const duplicateGroups = [];
  for (const group of [
    ...groupBy(ordered.filter((a) => a.stripe_session_id), (a) => a.stripe_session_id),
    ...groupBy(ordered.filter((a) => a.idempotency_key), (a) => a.idempotency_key),
  ]) {
    if (group.length < 2) continue;
    duplicateGroups.push(group.map((a) => a.id));
    group.slice(1).forEach((a) => duplicateIds.add(a.id));
  }

  const rows = ordered.map((attempt) => {
    const inscription = insById[attempt.inscription_id] || null;
    let anomaly = null;
    if (!inscription) anomaly = ORPHAN;
    else if (inscription.deleted_at) anomaly = DELETED_DOSSIER;
    else if (duplicateIds.has(attempt.id)) anomaly = DUPLICATE;
    return {
      attempt,
      inscription,
      stage: inscription ? stageById[inscription.stage_id] || null : null,
      anomaly,
      mode: attempt.mode || 'live',
    };
  });

  const inMode = rows.filter((r) => mode === 'all' || r.mode === mode);
  const counted = inMode.filter((r) => !r.anomaly);
  // Une transaction vérifiée par le bureau et volontairement ignorée reste conservée
  // et exclue des totaux, mais ne réapparaît plus dans la liste des anomalies.
  const anomalies = inMode.filter((r) => r.anomaly && !r.attempt.ignored);

  const succeeded = counted.filter((r) => r.attempt.status === 'succeeded');
  const pending = counted.filter((r) => OPEN_STATUSES.includes(r.attempt.status));
  const failed = counted.filter((r) => FAILED_STATUSES.includes(r.attempt.status));

  const byStage = {};
  for (const row of succeeded) {
    const key = row.inscription?.stage_id || '—';
    byStage[key] = (byStage[key] || 0) + num(row.attempt.amount);
  }

  const activeInscriptions = inscriptions.filter((i) => !i.deleted_at);
  const deletedInscriptions = inscriptions.filter((i) => i.deleted_at);

  return {
    rows,
    counted,
    anomalies,
    duplicateGroups,
    byStage,
    totals: {
      encaisse: sum(succeeded),
      attente: sum(pending),
      echecs: failed.length,
      transactions: counted.length,
      succeededCount: succeeded.length,
    },
    dossiers: {
      montantSaisiActif: activeInscriptions.reduce((s, i) => s + num(i.amount_paid), 0),
      montantSaisiSupprime: deletedInscriptions.reduce((s, i) => s + num(i.amount_paid), 0),
      actifs: activeInscriptions.length,
      supprimes: deletedInscriptions.length,
    },
    anomalyTotals: anomalies.reduce((s, r) => s + num(r.attempt.amount), 0),
    modes: {
      live: rows.filter((r) => r.mode === 'live').length,
      test: rows.filter((r) => r.mode === 'test').length,
    },
  };
}