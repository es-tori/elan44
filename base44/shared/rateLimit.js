// Shared rate-limiting helper for public backend functions.
// Uses a dedicated RateLimit entity, keyed by ip:action:bucketStart.
// Fail closed if the counter store is unavailable; public callers must not
// bypass abuse protection during a datastore failure.

// Caller-controlled headers (x-forwarded-for) are never trusted first: only the
// platform/proxy headers are used, and a forwarded chain is reduced to its last
// hop (the one added by the nearest proxy). Unresolvable callers share the
// 'unknown' bucket, which throttles them jointly instead of letting them rotate.
export function getClientIp(req) {
  const direct = req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip');
  if (direct) return String(direct).trim().slice(0, 64);
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const hops = String(xff).split(',').map((h) => h.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1].slice(0, 64);
  }
  return 'unknown';
}

export async function checkRateLimit(svc, ip, action, max, windowMs) {
  const now = Date.now();
  const bucketStart = new Date(Math.floor(now / windowMs) * windowMs);
  const bucketKey = bucketStart.toISOString();
  const key = `${ip}:${action}:${bucketKey}`;

  const listOf = (res) => (Array.isArray(res) ? res : res?.items || []);

  try {
    const existing = listOf(await svc.entities.RateLimit.filter({ key }, '-created_date', 1));
    if (!existing.length) {
      // Compteur de la fenêtre. Deux appels simultanés peuvent en créer deux :
      // l'incrément porte alors sur les deux et on retient la valeur la plus
      // élevée, jamais la plus basse.
      await svc.entities.RateLimit.create({ key, count: 0, window_start: bucketKey }).catch(() => null);
    }
    // Incrément atomique ($inc) : la base applique +1 sans lecture préalable,
    // donc des requêtes simultanées ne peuvent plus lire la même valeur puis
    // s'écraser mutuellement.
    const updated = await svc.entities.RateLimit.updateMany({ key }, { $inc: { count: 1 } });
    if (updated?.success !== true || updated.updated < 1) return { allowed: false, count: 0, unavailable: true };

    const records = listOf(await svc.entities.RateLimit.filter({ key }, '-created_date', 10));
    if (!records.length) return { allowed: false, count: 0, unavailable: true };
    const count = records.reduce((m, r) => Math.max(m, Number(r.count || 0)), 0);
    return { allowed: count <= max, count };
  } catch (e) {
    return { allowed: false, count: 0, unavailable: true };
  }
}