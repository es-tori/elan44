import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { uploadPrivateFile } from '@/lib/privateFile';
import { Button } from '@/components/ui/button';
import { Paperclip, Trash2, Loader2, Plus } from 'lucide-react';

const DEFAULT_ACCEPT = ['application/pdf', 'image/jpeg', 'image/png'];
const MIME_LABEL = { 'application/pdf': 'PDF', 'image/jpeg': 'JPEG', 'image/png': 'PNG' };

function formatSize(bytes) {
  const value = Number(bytes || 0);
  if (!value) return '';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} Ko`;
  return `${(value / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Dépôt de pièces d'un champ « Fichier » : sélecteur de fichiers, simple ou
 * multiple selon la configuration, retrait et remplacement avant validation.
 * Chaque fichier est stocké en privé puis contrôlé par le serveur.
 */
export default function FormFileField({ field, value = [], onChange, ensureSession, disabled = false, onBusyChange }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const updateBusy=value=>{setBusy(value);onBusyChange?.(value);};

  const multiple = field?.file_multiple === true;
  const maxFiles = multiple ? Math.min(Math.max(Number(field?.file_max_files) || 3, 1), 10) : 1;
  const maxMb = Math.min(Math.max(Number(field?.file_max_size_mb) || 5, 1), 20);
  const maxBytes = maxMb * 1024 * 1024;
  const accept = Array.isArray(field?.file_accept) && field.file_accept.length ? field.file_accept : DEFAULT_ACCEPT;
  const formatsLabel = accept.map((m) => MIME_LABEL[m] || m).join(', ');
  const pieces = Array.isArray(value) ? value : [];

  const pick = () => inputRef.current?.click();

  const discard = async (sessionId, uploadId) => {
    await base44.functions.invoke('publicInscription', {
      action: 'discard_upload',
      session_id: sessionId,
      upload_id: uploadId,
    });
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length || busy || disabled) return;
    setError('');
    const room = multiple ? maxFiles - pieces.length : 1;
    if (room <= 0) {
      setError(`Maximum ${maxFiles} fichier(s). Retirez une pièce avant d'en ajouter une autre.`);
      return;
    }
    const picked = files.slice(0, room);
    if (files.length > room) setError(`Seulement ${room} fichier(s) accepté(s) à la fois.`);
    const tooBig = picked.find((f) => f.size > maxBytes);
    if (tooBig) {
      setError(`« ${tooBig.name} » dépasse ${maxMb} Mo.`);
      return;
    }
    const badType = picked.find((f) => !accept.includes(f.type));
    if (badType) {
      setError(`Format non accepté : ${formatsLabel} uniquement.`);
      return;
    }

    updateBusy(true);
    try {
      const sessionId = await ensureSession();
      const added = [];
      for (const file of picked) {
        const file_uri = await uploadPrivateFile(file);
        const res = await base44.functions.invoke('publicInscription', {
          action: 'register_upload',
          session_id: sessionId,
          field_id: field.id,
          file_uri,
          file_name: file.name,
          mime: file.type,
          size: file.size,
        });
        if (res.data?.error) throw new Error(res.data.error);
        added.push({ id: res.data.id, name: res.data.name, size: res.data.size });
      }
      if (!multiple) {
        // Remplacement : l'ancienne pièce n'est retirée qu'une fois la nouvelle acceptée.
        for (const old of pieces) await discard(sessionId, old.id).catch(() => null);
      }
      onChange(multiple ? [...pieces, ...added] : added);
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'Dépôt impossible. Réessayez.');
    } finally {
      updateBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (uploadId) => {
    if (busy || disabled) return;
    setError('');
    updateBusy(true);
    try {
      const sessionId = await ensureSession();
      await discard(sessionId, uploadId);
      onChange(pieces.filter((piece) => piece.id !== uploadId));
    } catch (e) {
      setError('Retrait impossible. Réessayez.');
    } finally {
      updateBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={accept.join(',')}
        multiple={multiple}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
        disabled={disabled}
      />

      {pieces.length > 0 && (
        <ul className="space-y-1.5">
          {pieces.map((piece) => (
            <li key={piece.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <Paperclip className="w-4 h-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{piece.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">{formatSize(piece.size)}</span>
              <button
                type="button"
                onClick={() => remove(piece.id)}
                disabled={busy || disabled}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-40"
                aria-label={`Retirer ${piece.name}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={pick}
        disabled={busy || disabled || (multiple && pieces.length >= maxFiles)}
      >
        {busy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : pieces.length && !multiple ? <Plus className="w-4 h-4 mr-1.5" /> : <Paperclip className="w-4 h-4 mr-1.5" />}
        {busy
          ? 'Dépôt…'
          : pieces.length && !multiple
            ? 'Remplacer le fichier'
            : multiple
              ? 'Choisir des fichiers'
              : 'Choisir un fichier'}
      </Button>

      <p className="text-xs text-slate-500">
        {formatsLabel} · {maxMb} Mo max{multiple ? ` · ${maxFiles} fichiers max` : ''}
      </p>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}