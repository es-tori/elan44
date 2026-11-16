// Shared rate-limiting helper for public backend functions.
// Uses a dedicated RateLimit entity, keyed by ip:action:bucketStart.
// Fails open (allows the request) if the counter store is unavailable,
// so a transient DB issue never blocks a legitimate user.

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

  try {
    const list = await svc.entities.RateLimit.filter({ key }, '-created_date', 1);
    const rec = list[0];
    if (!rec) {
      await svc.entities.RateLimit.create({ key, count: 1, window_start: bucketKey });
      return { allowed: 1 <= max, count: 1 };
    }
    const newCount = (rec.count || 0) + 1;
    if (newCount > max) return { allowed: false, count: rec.count || 0 };
    await svc.entities.RateLimit.update(rec.id, { count: newCount });
    return { allowed: true, count: newCount };
  } catch (e) {
    return { allowed: true, count: 0 };
  }
}