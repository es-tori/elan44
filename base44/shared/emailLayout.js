// Mise en page commune à tous les emails envoyés par l'application :
// bandeau avec le logo de l'organisme, corps du message, pied de page contact.
// Le logo, le nom et les coordonnées viennent de OrganizationSettings
// (Paramètres > Identité visuelle).

export const FALLBACK_LOGO_URL = 'https://base44.app/api/apps/6aaac533db1e4f3eeb19f2ef/files/mp/public/6aaac533db1e4f3eeb19f2ef/5cd90fc7f_logo-ofac.png';
export const CONTACT_EMAIL = 'contact@ofacfrance.com';

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => HTML_ENTITIES[c]);

export async function loadOrg(svc) {
  try {
    const res = await svc.entities.OrganizationSettings.list('-created_date', 1);
    const list = Array.isArray(res) ? res : (res?.items || []);
    return list[0] || null;
  } catch (e) {
    return null;
  }
}

export function contactEmailOf(org) {
  return (org && org.public_email) || CONTACT_EMAIL;
}

// Un modèle peut être un fragment ou un document HTML complet : on ne garde
// que le corps du message pour l'insérer dans la mise en page commune.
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

export function renderEmailLayout({ html, org }) {
  const name = (org && org.display_name) || 'OFAC';
  const logo = (org && org.logo_url) || FALLBACK_LOGO_URL;
  const email = contactEmailOf(org);
  const phone = (org && org.public_phone) || '';
  const footer = (org && org.footer_text) || '';

  return `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:0;background-color:#ffffff;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;font-family:'Inter',Arial,sans-serif;color:#0f172a;">
    <div style="background:#0f172a;padding:22px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="padding-right:12px;">
          <img src="${esc(logo)}" alt="${esc(name)}" width="46" height="46" style="display:block;width:46px;height:46px;border:0;border-radius:8px;background:#ffffff;object-fit:contain;" />
        </td>
        <td style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:0.02em;vertical-align:middle;">${esc(name)}</td>
      </tr></table>
    </div>
    <div style="padding:28px 32px;">${innerHtml(html)}</div>
    <div style="padding:18px 32px 26px;border-top:1px solid #e5e7eb;color:#64748b;font-size:12px;line-height:1.6;">
      ${footer ? `<div>${esc(footer)}</div>` : ''}
      <div style="margin-top:6px;">
        <a href="mailto:${esc(email)}" style="color:#0f172a;text-decoration:none;font-weight:600;">${esc(email)}</a>${phone ? ` · ${esc(phone)}` : ''}
      </div>
    </div>
  </div>
</body>
</html>`;
}