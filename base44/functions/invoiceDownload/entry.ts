import { isAdministrator as hasAdminAccess } from '../../shared/accessRoles.js';
import { optionalUser } from '../../shared/authGuard.js';
import { requireDossierAccess, textField } from '../../shared/dossierAccess.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';
import { checkRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { errorResponse } from '../../shared/publicError.js';
import { buildInvoicePdf, invoiceDataFromRecords } from '../../shared/invoicePdf.js';

const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

/**
 * Téléchargement de la facture acquittée d'un dossier.
 * Stagiaire : référence + jeton aléatoire remis au dépôt du dossier.
 * Bureau : administrateur connecté, par identifiant de dossier.
 */
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;

    const user = await optionalUser(base44);

    let ins = null;
    if (hasAdminAccess(user) && body.inscription_id) {
      ins = await svc.entities.Inscription.get(textField(body.inscription_id, 64, 'dossier'))
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    } else {
      const ipOk = await checkRateLimit(svc, getClientIp(req), 'invoice_pdf', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
      ins = await requireDossierAccess(svc, body, { emailRequired: false });
    }

    if (!ins || ins.deleted_at) return Response.json({ error: 'Dossier introuvable' }, { status: 404 });

    const invoices = listOf(await svc.entities.Invoice.filter({ inscription_id: ins.id }, '-created_date', 1));
    const invoice = invoices[0] || null;
    if (!invoice) return Response.json({ error: 'Aucune facture pour ce dossier' }, { status: 404 });

    const orgs = listOf(await svc.entities.OrganizationSettings.list('-created_date', 1));
    const data = invoiceDataFromRecords(invoice, ins, orgs[0] || null);

    const bytes = buildInvoicePdf(data);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);

    return Response.json({ filename: `facture-${invoice.number}.pdf`, base64: btoa(binary) });
  } catch (error) {
    return errorResponse(error, 'invoiceDownload');
  }
}