// Copie serveur du moteur de conditions (identique à src/lib/formConditions.js).
// La validation serveur recalcule les questions visibles, les options autorisées
// et les champs obligatoires à partir de la configuration officielle du formulaire.
// Aucun import : le module reste pur et testable.

export const STATIC_FIELD_IDS = ['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'];

export const SOURCES = [
  { value: 'field', label: 'Réponse à une question' },
  { value: 'payment_method', label: 'Mode de règlement' },
  { value: 'formation', label: 'Formation (BAFA / BAFD)' },
  { value: 'subtype', label: 'Sous-type de session' },
  { value: 'stage', label: 'Session sélectionnée' },
  { value: 'birth_date', label: 'Date de naissance' },
  { value: 'age', label: 'Âge' },
];

export const OPERATORS = [
  { value: 'eq', label: 'est égal à' },
  { value: 'neq', label: 'est différent de' },
  { value: 'filled', label: 'est renseigné' },
  { value: 'empty', label: 'est vide' },
  { value: 'in', label: "contient l'une des réponses" },
  { value: 'all', label: 'contient toutes les réponses' },
  { value: 'gt', label: 'est supérieur à' },
  { value: 'gte', label: 'est supérieur ou égal à' },
  { value: 'lt', label: 'est inférieur à' },
  { value: 'lte', label: 'est inférieur ou égal à' },
];

export const OPERATORS_WITHOUT_VALUE = ['filled', 'empty'];

export const ACTION_TYPES = [
  { value: 'visibility:show', label: 'Afficher la question' },
  { value: 'visibility:hide', label: 'Masquer la question' },
  { value: 'required:require', label: 'Rendre obligatoire' },
  { value: 'required:optional', label: 'Rendre facultative' },
  { value: 'options:only', label: "Afficher seulement certaines options" },
  { value: 'options:hide', label: 'Masquer certaines options' },
];

// Identifiant stable d'une option : dérivé de son libellé, donc identique
// dans l'éditeur, l'aperçu, le formulaire public et le serveur.
export const optionKey = (label) => 'o:' + String(label ?? '').trim().toLowerCase();

export const optionLabel = (field, key) => {
  const options = Array.isArray(field?.options) ? field.options : [];
  return options.find((o) => optionKey(o) === key) ?? null;
};

export const newRuleId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const norm = (v) => String(v ?? '').trim().toLowerCase();
const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const isEmpty = (v) => (Array.isArray(v) ? v.length === 0 : String(v ?? '').trim() === '');

function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function toTime(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// Nombres d'abord, dates ensuite : une comparaison n'est possible que si les
// deux valeurs relèvent du même type.
function compareValues(a, b) {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na - nb;
  const ta = toTime(a);
  const tb = toTime(b);
  if (ta !== null && tb !== null) return ta - tb;
  return null;
}

export function ageOn(birthDate, referenceDate) {
  const birth = toTime(birthDate);
  if (birth === null) return null;
  const ref = toTime(referenceDate) ?? Date.now();
  const b = new Date(birth);
  const r = new Date(ref);
  let age = r.getFullYear() - b.getFullYear();
  const monthDiff = r.getMonth() - b.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && r.getDate() < b.getDate())) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

function referenceDate(ref, ctx) {
  if (ref === 'stage_start') return ctx.stage?.start_date || ctx.today;
  if (ref && /^\d{4}-\d{2}-\d{2}/.test(String(ref))) return ref;
  return ctx.today;
}

export function sourceValue(condition, ctx) {
  const values = ctx.values || {};
  switch (condition?.source || 'field') {
    case 'payment_method': return ctx.payment_method || '';
    case 'formation': return ctx.stage?.type || '';
    case 'subtype': return ctx.stage?.subtype || '';
    case 'stage': return ctx.stage?.id || '';
    case 'birth_date': return ctx.birth_date || '';
    case 'age': return ageOn(ctx.birth_date, referenceDate(condition.ref, ctx));
    default: return values[condition?.field_id] ?? '';
  }
}

export function matchCondition(condition, ctx) {
  if (!condition) return false;
  const raw = sourceValue(condition, ctx);
  const operator = condition.operator || 'eq';
  const expected = asList(condition.values?.length ? condition.values : condition.value)
    .filter((v) => !isEmpty(v));
  const actual = asList(raw).filter((v) => !isEmpty(v));

  if (operator === 'filled') return !isEmpty(raw);
  if (operator === 'empty') return isEmpty(raw);
  if (operator === 'eq' || operator === 'in') {
    return actual.some((v) => expected.some((e) => norm(v) === norm(e)));
  }
  if (operator === 'neq') return !actual.some((v) => expected.some((e) => norm(v) === norm(e)));
  if (operator === 'all') {
    return expected.length > 0 && expected.every((e) => actual.some((v) => norm(v) === norm(e)));
  }
  if (['gt', 'gte', 'lt', 'lte'].includes(operator)) {
    if (!expected.length) return false;
    return actual.some((v) => {
      const diff = compareValues(v, expected[0]);
      if (diff === null) return false;
      if (operator === 'gt') return diff > 0;
      if (operator === 'gte') return diff >= 0;
      if (operator === 'lt') return diff < 0;
      return diff <= 0;
    });
  }
  return false;
}

export function matchRule(rule, ctx) {
  const conditions = (Array.isArray(rule?.conditions) ? rule.conditions : []).filter(Boolean);
  if (!conditions.length) return false;
  return rule.logic === 'any'
    ? conditions.some((c) => matchCondition(c, ctx))
    : conditions.every((c) => matchCondition(c, ctx));
}

// Condition historique d'un champ ({ field_id, value }) : simple égalité.
function legacyVisible(field, ctx) {
  const condition = field?.condition;
  if (!condition?.field_id) return true;
  const raw = condition.field_id === 'payment_method'
    ? ctx.payment_method
    : (ctx.values || {})[condition.field_id];
  return asList(raw).some((v) => norm(v) === norm(condition.value));
}

/**
 * Résout l'état du formulaire pour un jeu de réponses.
 * Retourne { visible, required, allowedOptions, values }.
 *
 * Règles de priorité, déterministes :
 * - une action « masquer » l'emporte sur toute autre règle ;
 * - une question ciblée par une action « afficher » n'est visible que si une
 *   règle correspondante s'applique ;
 * - « rendre facultative » l'emporte sur « rendre obligatoire ».
 *
 * Les réponses des questions masquées et des options indisponibles sont
 * retirées à chaque passe : une réponse inactive n'influence jamais la suite.
 * Le calcul est répété jusqu'à stabilité (dépendances en cascade).
 */
export function resolveForm(form, context = {}) {
  const fields = Array.isArray(form?.fields) ? form.fields : [];
  const rules = Array.isArray(form?.rules) ? form.rules : [];
  const baseCtx = { today: new Date().toISOString().slice(0, 10), ...context };

  // Cibles d'une action « afficher » : masquées par défaut.
  const showTargets = new Set();
  for (const rule of rules) {
    for (const action of Array.isArray(rule?.actions) ? rule.actions : []) {
      if (action?.type === 'visibility' && action.mode === 'show' && action.target_id) showTargets.add(action.target_id);
    }
  }

  let values = { ...(baseCtx.values || {}) };
  let resolved = { visible: {}, required: {}, allowedOptions: {}, values };

  for (let pass = 0; pass < 12; pass += 1) {
    const ctx = { ...baseCtx, values };
    const matched = [];
    for (const rule of rules) {
      if (matchRule(rule, ctx)) {
        for (const action of Array.isArray(rule.actions) ? rule.actions : []) {
          if (action?.target_id) matched.push(action);
        }
      }
    }

    const visible = {};
    const required = {};
    const allowedOptions = {};

    for (const field of fields) {
      const mine = matched.filter((a) => a.target_id === field.id);
      const hidden = mine.some((a) => a.type === 'visibility' && a.mode === 'hide');
      const shown = mine.some((a) => a.type === 'visibility' && a.mode === 'show');
      visible[field.id] = hidden ? false : (showTargets.has(field.id) ? shown : legacyVisible(field, ctx));

      const optional = mine.some((a) => a.type === 'required' && a.mode === 'optional');
      const mandatory = mine.some((a) => a.type === 'required' && a.mode === 'require');
      required[field.id] = optional ? false : (mandatory ? true : field.required === true);

      if (Array.isArray(field.options) && field.options.length) {
        const labelsOf = (list) => list.flatMap((a) => (a.option_keys || []).map((k) => optionLabel(field, k)).filter(Boolean));
        const only = labelsOf(mine.filter((a) => a.type === 'options' && a.mode === 'only'));
        const dropped = labelsOf(mine.filter((a) => a.type === 'options' && a.mode === 'hide'));
        let allowed = field.options.slice();
        if (only.length) {
          const keep = new Set(only);
          allowed = allowed.filter((o) => keep.has(o));
        }
        if (dropped.length) {
          const drop = new Set(dropped);
          allowed = allowed.filter((o) => !drop.has(o));
        }
        if (allowed.length !== field.options.length) allowedOptions[field.id] = allowed;
      }
    }

    const nextValues = {};
    let changed = false;
    for (const [key, value] of Object.entries(values)) {
      if (visible[key] === false) { changed = true; continue; }
      const allowed = allowedOptions[key];
      if (allowed) {
        if (Array.isArray(value)) {
          const kept = value.filter((v) => allowed.includes(v));
          if (kept.length !== value.length) {
            changed = true;
            if (!kept.length) continue;
            nextValues[key] = kept;
            continue;
          }
        } else if (!isEmpty(value) && !allowed.includes(value)) {
          changed = true;
          continue;
        }
      }
      nextValues[key] = value;
    }

    resolved = { visible, required, allowedOptions, values: nextValues };
    const stable = !changed && JSON.stringify(nextValues) === JSON.stringify(values);
    values = nextValues;
    if (stable) break;
  }

  return resolved;
}

/**
 * Détecte une dépendance circulaire entre questions (A dépend de B qui dépend
 * de A). Retourne le premier cycle trouvé, ou null.
 */
export function findConditionCycle(form) {
  const edges = new Map();
  const link = (from, to) => {
    if (!from || !to) return;
    if (!edges.has(from)) edges.set(from, new Set());
    edges.get(from).add(to);
  };

  for (const field of form?.fields || []) {
    if (field.condition?.field_id && field.condition.field_id !== 'payment_method') link(field.condition.field_id, field.id);
  }
  for (const rule of form?.rules || []) {
    const sources = (rule.conditions || [])
      .filter((c) => (c?.source || 'field') === 'field' && c.field_id)
      .map((c) => c.field_id);
    for (const action of rule.actions || []) {
      for (const source of sources) link(source, action?.target_id);
    }
  }

  const state = new Map();
  const stack = [];
  const walk = (id) => {
    const status = state.get(id);
    if (status === 1) {
      const index = stack.indexOf(id);
      return [...stack.slice(index), id];
    }
    if (status === 2) return null;
    state.set(id, 1);
    stack.push(id);
    for (const next of edges.get(id) || []) {
      const cycle = walk(next);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };

  for (const id of edges.keys()) {
    const cycle = walk(id);
    if (cycle) return cycle;
  }
  return null;
}