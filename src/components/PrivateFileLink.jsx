import { useState } from 'react';
import { getSignedFileUrl } from '@/lib/privateFile';
import { FileText, Loader2 } from 'lucide-react';

export default function PrivateFileLink({ file_uri, file_url, label = 'Voir', className = '', icon: Icon = FileText }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const open = async (e) => {
    if (file_url) return; // legacy public link — let the anchor behave normally
    e.preventDefault();
    if (!file_uri) return;
    setLoading(true);
    setError('');
    try {
      const url = await getSignedFileUrl(file_uri);
      window.open(url, '_blank', 'noreferrer');
    } catch (err) {
      setError('Accès impossible');
    } finally {
      setLoading(false);
    }
  };

  if (file_url) {
    return (
      <a href={file_url} target="_blank" rel="noreferrer" className={className}>
        <Icon className="w-3.5 h-3.5" /> {label}
      </a>
    );
  }
  return (
    <button type="button" onClick={open} className={className} disabled={loading}>
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />} {label}
      {error && <span className="text-red-500 ml-1">{error}</span>}
    </button>
  );
}