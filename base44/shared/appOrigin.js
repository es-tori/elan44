// Trusted origin resolution for links and redirects built server-side.
// The Origin/Referer header is caller-controlled: it is only accepted when it
// points at one of the app's own hosts, never at an arbitrary domain.

export const DEFAULT_APP_ORIGIN = 'https://elan-ofac.org';

const TRUSTED_HOSTS = new Set(['elan-ofac.org', 'www.elan-ofac.org']);

export function isTrustedOrigin(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return TRUSTED_HOSTS.has(host) || host === 'base44.app' || host.endsWith('.base44.app');
  } catch (e) {
    return false;
  }
}

// Always returns a trusted origin: the caller's origin only when it is one of
// the app's own hosts, otherwise the app's canonical domain.
export function resolveAppOrigin(req) {
  const candidate = req?.headers?.get?.('origin') || req?.headers?.get?.('referer') || '';
  if (isTrustedOrigin(candidate)) {
    const url = new URL(candidate);
    return `${url.protocol}//${url.host}`;
  }
  return DEFAULT_APP_ORIGIN;
}