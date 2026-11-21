import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
export const ELAN_LOGO_URL = 'https://base44.app/api/apps/6aaac533db1e4f3eeb19f2ef/files/mp/public/6aaac533db1e4f3eeb19f2ef/5cd90fc7f_logo-ofac.png';

let cache = undefined;
let promise = null;
const subs = new Set();

function load() {
  if (cache !== undefined) return Promise.resolve(cache);
  if (promise) return promise;
  promise = base44.entities.OrganizationSettings.list().then((r) => {
    cache = r[0] || null;
    subs.forEach((fn) => fn(cache));
    return cache;
  }).catch(() => {
    cache = null;
    return null;
  });
  return promise;
}

export default function OrgLogo({ className = '' }) {
  const [s, setS] = useState(cache);
  useEffect(() => {
    let alive = true;
    load().then((v) => { if (alive) setS(v); });
    const fn = (v) => { if (alive) setS(v); };
    subs.add(fn);
    return () => { alive = false; subs.delete(fn); };
  }, []);
  if (s?.logo_url) {
    return <img src={s.logo_url} alt="logo" className={`rounded-full object-cover shrink-0 ${className}`} />;
  }
  return <img src={ELAN_LOGO_URL} alt="OFAC" className={`rounded-full object-cover shrink-0 ${className}`} />;
}