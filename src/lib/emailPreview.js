// Aperçu des emails d'un dossier : mêmes variables, même mise en page
// (bandeau logo + pied de page de l'organisme) que l'email réellement envoyé.
import { AUTO_EMAILS } from '@/lib/autoEmails';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC[c]);

const FALLBACK_LOGO = 'https://base44.app/api/apps/6aaac533db1e4f3eeb19f2ef/files/mp/public/6aaac533db1e4f3eeb19f2ef/5cd90fc7f_logo-ofac.png';
const FALLBACK_EMAIL = 'contact@ofacfrance.com';

// Emails liés au dossier d'inscription, dans l'ordre où ils sont envoyés.
export const DOSSIER_EMAIL_KEYS = ['validation', 'convocation', 'relance'];

export const dossierEmailFallback = (key) => {
  const entry = AUTO_EMAILS.find((e) => e.key === key);
  return entry ? { subject: entry.defaultSubject, html: entry.defaultHtml } : { subject: '', html: '' };
};

export function buildDossierVars(ins, stage) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const token = ins?.access_token ? `&t=${encodeURIComponent(ins.access_token)}` : '';
  return {
    first_name: ins?.first_name || '',
    last_name: ins?.last_name || '',
    reference: ins?.reference || '',
    email: ins?.email || '',
    link: `${origin}/inscription/suivi?ref=${encodeURIComponent(ins?.reference || '')}${token}`,
    stage_code: stage?.code || '',
    stage_label: stage?.public_label || stage?.code || '',
    start_date: stage?.start_date || '',
    end_date: stage?.end_date || '',
  };
}

export function renderSubject(subject, vars) {
  return String(subject || '').replace(/\{\{(\w+)\}\}/g, (_, k) =>
    vars[k] == null ? '' : String(vars[k]).replace(/[<>\r\n]+/g, ' '));
}

function innerHtml(html) {
  let out = String(html || '');
  const body = out.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (body) out = body[1];
  return out
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<\/?html[^>]*>/gi, '')
    .trim();
}

export function renderEmailPreview(html, vars, org) {
  const body = String(html || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] == null ? '' : esc(vars[k])));
  const name = org?.display_name || 'OFAC';
  const logo = org?.logo_url || FALLBACK_LOGO;
  const email = org?.public_email || FALLBACK_EMAIL;
  const phone = org?.public_phone || '';
  const footer = org?.footer_text || '';

  return `<!DOCTYPE html>
<html lang="fr"><body style="margin:0;padding:0;background-color:#ffffff;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;font-family:'Inter',Arial,sans-serif;color:#0f172a;">
    <div style="background:#0f172a;padding:22px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="padding-right:12px;">
          <img src="${esc(logo)}" alt="${esc(name)}" width="46" height="46" style="display:block;width:46px;height:46px;border:0;border-radius:8px;background:#ffffff;object-fit:contain;" />
        </td>
        <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.02em;vertical-align:middle;">${esc(name)}</td>
      </tr></table>
    </div>
    <div style="padding:28px 32px;">${innerHtml(body)}</div>
    <div style="padding:18px 32px 26px;border-top:1px solid #e5e7eb;color:#64748b;font-size:12px;line-height:1.6;">
      ${footer ? `<div>${esc(footer)}</div>` : ''}
      <div style="margin-top:6px;">
        <a href="mailto:${esc(email)}" style="color:#0f172a;text-decoration:none;font-weight:600;">${esc(email)}</a>${phone ? ` · ${esc(phone)}` : ''}
      </div>
    </div>
  </div>
</body></html>`;
}