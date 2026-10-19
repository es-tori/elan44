import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

const JOTFORM_BASE = 'https://api.jotform.com/API';

function pickAnswer(answers, needles) {
  for (const key of Object.keys(answers)) {
    const a = answers[key] || {};
    const label = `${a.name || ''} ${a.text || ''}`.toLowerCase();
    if (needles.some((n) => label.includes(n))) {
      const ans = a.answer;
      return Array.isArray(ans) ? ans.join(', ') : ans;
    }
  }
  return null;
}

function normDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function mapSubmission(sub, batch) {
  const answers = sub.answers || {};
  const first = pickAnswer(answers, ['prenom', 'prénom', 'first name', 'firstname']);
  const last = pickAnswer(answers, ['nom de famille', 'last name', 'lastname', 'surname', 'nom']);
  const email = pickAnswer(answers, ['email', 'e-mail', 'courriel', 'mail']);
  const phone = pickAnswer(answers, ['telephone', 'téléphone', 'tel', 'phone', 'mobile', 'portable', 'gsm']);
  const birth = pickAnswer(answers, ['naissance', 'birth', 'date de naissance', 'birthday', 'date of birth']);
  const stageCode = pickAnswer(answers, ['stage', 'session', 'code', 'formation', 'formule', 'choix']);

  const emailVal = email && String(email).includes('@') ? String(email).trim() : null;

  return {
    source: 'jotform',
    source_id: String(sub.id),
    raw_payload: sub,
    reference: `JOT-${sub.id}`,
    jotform_stage_id: sub.form_id ? String(sub.form_id) : null,
    stage_code: stageCode ? String(stageCode).trim() : null,
    first_name: first ? String(first).trim() : null,
    last_name: last ? String(last).trim() : null,
    email: emailVal,
    phone: phone ? String(phone).trim() : null,
    birth_date: normDate(birth),
    status: 'pending',
    import_status: 'pending',
    import_batch: batch,
  };
}

async function fetchAllSubmissions(apiKey, formId) {
  const all = [];
  let offset = 0;
  const limit = 1000;
  let guard = 0;
  while (guard < 50) {
    guard++;
    const endpoint = formId
      ? `${JOTFORM_BASE}/form/${encodeURIComponent(formId)}/submissions?apiKey=${encodeURIComponent(apiKey)}&limit=${limit}&offset=${offset}`
      : `${JOTFORM_BASE}/user/submissions?apiKey=${encodeURIComponent(apiKey)}&limit=${limit}&offset=${offset}`;
    const resp = await fetch(endpoint, {
      signal: AbortSignal.timeout(30000),
      headers: { Accept: 'application/json', APIKEY: apiKey },
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new Error(`Jotform API ${resp.status}: ${body.slice(0, 200)}`);
    }
    const data = await resp.json();
    const content = Array.isArray(data.content) ? data.content : [];
    all.push(...content);
    if (content.length < limit) break;
    offset += limit;
  }
  return all;
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const apiKey = secrets.get('JOTFORM_API_KEY');
    if (!apiKey) return Response.json({ error: 'JOTFORM_API_KEY non configuré' }, { status: 500 });
    const formId = secrets.get('JOTFORM_FORM_ID');

    const submissions = await fetchAllSubmissions(apiKey, formId);

    const batch = `api-${new Date().toISOString().slice(0, 10)}`;
    const records = submissions
      .map((s) => mapSubmission(s, batch))
      .filter((r) => r.source_id);

    const result = { fetched: submissions.length, staged: records.length, created: 0, updated: 0 };
    if (records.length) {
      const up = await base44.entities.JotformInscription.upsert(records, { key: 'source_id' });
      result.created = up.created || 0;
      result.updated = up.updated || 0;
    }
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}