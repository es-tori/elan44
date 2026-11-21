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
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;

    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));

    let ins = null;
    if (user?.role === 'admin' && body.inscription_id) {
      ins = await svc.entities.Inscription.get(String(body.inscription_id).slice(0, 64))
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    } else {
      const ipOk = await checkRateLimit(svc, getClientIp(req), 'invoice_pdf', 30, 60 * 60 * 1000);
      if (!ipOk.allowed) return Response.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
      if (!body.reference || !body.access_token) {
        return Response.json({ error: 'Accès refusé' }, { status: 403 });
      }
      const found = listOf(await svc.entities.Inscription.filter(
        { reference: String(body.reference).slice(0, 64) }, '-created_date', 1,
      ));
      ins = found[0] || null;
      if (!ins || !ins.access_token || String(body.access_token) !== ins.access_token) {
        return Response.json({ error: 'Accès refusé' }, { status: 403 });
      }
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