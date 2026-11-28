// Shared email template rendering for inscription lifecycle emails (sent via Gmail).
// Templates are stored in the EmailTemplate entity and edited from the FormBuilder.
// Variables use {{name}} placeholders.

export const AVAILABLE_VARIABLES = [
  'first_name', 'last_name', 'reference', 'email', 'link',
  'stage_code', 'stage_label', 'start_date', 'end_date',
];

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Values interpolated into email HTML come from public form fields: they are
// escaped so no submitted text can inject markup, links or layout.
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);
}

export function interpolate(str, vars, { escape = true } = {}) {
  return (str || '').replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (vars[k] == null) return '';
    return escape ? escapeHtml(vars[k]) : String(vars[k]).replace(/[<>\r\n]+/g, ' ');
  });
}

export function buildVars(ins, origin, stage) {
  const tokenParam = ins.access_token ? `&t=${encodeURIComponent(ins.access_token)}` : '';
  return {
    first_name: ins.first_name || '',
    last_name: ins.last_name || '',
    reference: ins.reference || '',
    email: ins.email || '',
    link: `${origin}/inscription/suivi?ref=${encodeURIComponent(ins.reference || '')}${tokenParam}`,
    stage_code: stage?.code || '',
    stage_label: stage?.public_label || stage?.code || '',
    start_date: stage?.start_date || '',
    end_date: stage?.end_date || '',
  };
}

// Modèle applicable à un dossier : la version propre au type de stage
// (BAFA FG, Appro…) si elle existe, sinon le modèle commun.
export async function loadTemplate(svc, key, subtype) {
  const res = await svc.entities.EmailTemplate.filter({ key, is_active: { $ne: false } }, '-created_date', 100);
  const items = Array.isArray(res) ? res : (res?.items || []);
  if (subtype) {
    const specific = items.find((t) => t.subtype === subtype);
    if (specific) return specific;
  }
  return items.find((t) => !t.subtype) || null;
}

export function renderTemplate(template, vars) {
  return {
    // Subject is plain text: entities are not decoded there, so only markup is stripped.
    subject: interpolate(template.subject || '', vars, { escape: false }),
    html: interpolate(template.html || '', vars),
  };
}

// Fallback defaults used when no template exists in the database yet.
export const DEFAULT_TEMPLATES = {
  relance: {
    subject: "Rappel : votre dossier d'inscription est incomplet",
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #b45309;">Rappel : votre dossier d'inscription est incomplet</h2>
      <p>Bonjour {{first_name}},</p>
      <p>Votre dossier d'inscription <strong>{{reference}}</strong> est toujours en attente de finalisation. Il semble que vous n'ayez pas terminé votre inscription.</p>
      <p>Pensez à compléter votre dossier dès que possible afin de ne pas perdre votre place.</p>
      <p style="margin: 24px 0;">
        <a href="{{link}}" style="display: inline-block; background: #b45309; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Suivre mon dossier</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
      <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
    </div>`,
  },
  validation: {
    subject: 'Votre pré-inscription est confirmée — {{stage_code}}',
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #15803d;">Votre pré-inscription est confirmée</h2>
      <p>Bonjour {{first_name}},</p>
      <p>Votre pré-inscription <strong>{{reference}}</strong> au stage <strong>{{stage_label}}</strong> ({{stage_code}}) est enregistrée. Vous trouverez votre fiche de pré-inscription en pièce jointe.</p>
      <p>Vous pouvez suivre l'état de votre dossier et vos paiements à tout moment.</p>
      <p style="margin: 24px 0;">
        <a href="{{link}}" style="display: inline-block; background: #15803d; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Suivre mon dossier</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
      <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
    </div>`,
  },
  convocation: {
    subject: "Convocation au stage {{stage_code}}",
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #1e3a8a;">Convocation au stage {{stage_code}}</h2>
      <p>Bonjour {{first_name}},</p>
      <p>Vous êtes convoqué(e) au stage <strong>{{stage_label}}</strong> ({{stage_code}}).</p>
      <p><strong>Du :</strong> {{start_date}}<br><strong>Au :</strong> {{end_date}}</p>
      <p>Merci de vous présenter à l'heure indiquée. Pensez à apporter vos documents et votre matériel.</p>
      <p style="margin: 24px 0;">
        <a href="{{link}}" style="display: inline-block; background: #1e3a8a; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Voir mon dossier</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
      <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
    </div>`,
  },
};