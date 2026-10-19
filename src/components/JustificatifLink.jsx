import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Download } from 'lucide-react';

export default function JustificatifLink({ value, label = 'Télécharger le justificatif' }) {
  const [loading, setLoading] = useState(false);
  if (!value) return null;
  const isPublic = value.startsWith('http');

  if (isPublic) {
    return (
      <a href={value} target="_blank" rel="noreferrer" download className="text-sm text-amber-600 hover:underline inline-flex items-center gap-1 mt-1">
        <Download className="w-4 h-4" />{label}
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