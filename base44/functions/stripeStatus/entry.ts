import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';
import { errorResponse } from '../../shared/publicError.js';

export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const key = secrets.get('STRIPE_SECRET_KEY');
    if (!key) return Response.json({ connected: false, mode: null, charges_enabled: false, reason: 'no_key' });

    const res = await fetch('https://api.stripe.com/v1/account', {
      headers: { Authorization: `Bearer ${key}` },
    });

    if (!res.ok) {
      return Response.json({ connected: false, mode: key.startsWith('sk_live') ? 'live' : 'test', charges_enabled: false, reason: 'api_error' });
    }

    const data = await res.json();
    return Response.json({
      connected: true,
      mode: key.startsWith('sk_live') ? 'live' : 'test',
      charges_enabled: !!data.charges_enabled,
    });
  } catch (error) {
    return errorResponse(error, 'stripeStatus');
  }
}