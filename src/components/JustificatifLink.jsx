import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Download, AlertTriangle } from 'lucide-react';

export default function JustificatifLink({ value, label = 'Télécharger le justificatif' }) {
  const [loading, setLoading] = useState(false);
  if (!value) return null;

  // Un lien externe n'est jamais présenté comme un document officiel :
  // l'adresse réelle est affichée pour que le lecteur sache où il va.
  if (value.startsWith('http')) {
    let host = value;
    try { host = new URL(value).host; } catch { /* adresse illisible */ }
    return (
      <a
        href={value}
        target="_blank"
        rel="noopener noreferrer nofollow"
        referrerPolicy="no-referrer"
        title="Lien externe, non vérifié par l'organisme"
        className="text-sm text-amber-700 hover:underline inline-flex items-center gap-1 mt-1"
      >
        <AlertTriangle className="w-4 h-4 shrink-0" />Lien externe non vérifié — {host}
      </a>
    );
  }

  return (
    <a
      href="#"
      onClick={async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        try {
          const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: value });
          window.open(signed_url, '_blank');
        } catch (err) { /* ignore */ }
        setLoading(false);
      }}
      className="text-sm text-amber-600 hover:underline inline-flex items-center gap-1 mt-1"
    >
      <Download className="w-4 h-4" />{loading ? 'Chargement…' : label}
    </a>
  );
}