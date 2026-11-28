import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Paperclip, Plus, Trash2 } from 'lucide-react';

const fmtSize = (n) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} Mo` : `${Math.max(1, Math.round((n || 0) / 1024))} Ko`);

/**
 * Documents joints à un email : dépôt de fichiers (stockage privé) et liste
 * des pièces déjà ajoutées, avec suppression.
 */
export default function EmailAttachmentsField({ value, onChange }) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);
  const list = Array.isArray(value) ? value : [];

  const add = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      const added = [];
      for (const file of files.slice(0, 5)) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        added.push({ name: file.name, file_uri, mime: file.type || 'application/pdf', size: file.size || 0 });
      }
      onChange([...list, ...added]);
    } catch (e) {
      toast({ title: 'Dépôt impossible', description: e.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-slate-400" />Documents joints
        </Label>
        <label className={`inline-flex items-center gap-1.5 text-sm ${uploading ? 'text-slate-400' : 'text-slate-600 hover:text-slate-900 cursor-pointer'}`}>
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          <span>{uploading ? 'Dépôt…' : 'Ajouter un document'}</span>
          <input
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
            className="hidden"
            onChange={add}
            disabled={uploading}
          />
        </label>
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-slate-500">
          Aucun document. Les fichiers déposés ici partent avec cet email (5 documents maximum, stockés de façon privée).
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {list.map((att, index) => (
            <li key={`${att.file_uri}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="truncate text-sm text-slate-700">{att.name}</span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs text-slate-400">{fmtSize(att.size)}</span>
                <button
                  type="button"
                  onClick={() => onChange(list.filter((_, i) => i !== index))}
                  title="Retirer ce document"
                  aria-label={`Retirer ${att.name}`}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}