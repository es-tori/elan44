import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import MobileSelect from '@/components/ui/mobile-select';
import { Paperclip, PenLine } from 'lucide-react';

const MIME_LABEL = { 'application/pdf': 'PDF', 'image/jpeg': 'JPEG', 'image/png': 'PNG' };

export default function PreviewField({ field, value, required, allowedOptions, onChange, consent, onConsent }) {
  const options = allowedOptions ?? field.options ?? [];
  const val = value ?? '';

  if (field.type === 'longtext') return <Textarea value={val} onChange={(e) => onChange(e.target.value)} rows={3} />;

  if (field.type === 'select') {
    return (
      <MobileSelect
        value={val}
        onChange={onChange}
        className="h-10"
        options={[{ value: '', label: '—' }, ...options.map((o) => ({ value: o, label: o }))]}
      />
    );
  }

  if (field.type === 'radio') {
    return (
      <div className="space-y-1">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-2 text-sm text-slate-700">
            <input type="radio" name={field.id} value={o} checked={val === o} onChange={() => onChange(o)} required={required} /> {o}
          </label>
        ))}
      </div>
    );
  }

  if (field.type === 'checkbox') {
    const arr = Array.isArray(val) ? val : [];
    return (
      <div className="space-y-1">
        {options.map((o) => (
          <label key={o} className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={arr.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))}
            />
            {o}
          </label>
        ))}
      </div>
    );
  }

  if (field.type === 'agreement') {
    return (
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={!!consent} onChange={(e) => onConsent(e.target.checked)} required={required} className="mt-0.5" />
        <span>{field.label}{field.agreement_url && <span className="text-amber-600"> — consulter</span>}</span>
      </label>
    );
  }

  if (field.type === 'file') {
    const multiple = field.file_multiple === true;
    const maxMb = Math.min(Math.max(Number(field.file_max_size_mb) || 5, 1), 20);
    const maxFiles = Math.min(Math.max(Number(field.file_max_files) || 3, 1), 10);
    const accept = Array.isArray(field.file_accept) && field.file_accept.length ? field.file_accept : ['application/pdf', 'image/jpeg', 'image/png'];
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
          <Paperclip className="w-3.5 h-3.5" />
          {multiple ? 'Choisir des fichiers' : 'Choisir un fichier'}
        </span>
        <div className="mt-1">
          {accept.map((m) => MIME_LABEL[m] || m).join(', ')} · {maxMb} Mo max{multiple ? ` · ${maxFiles} fichiers max` : ''}
        </div>
      </div>
    );
  }

  if (field.type === 'signature') {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
        <PenLine className="w-4 h-4 mx-auto mb-1 text-slate-400" />
        Signez ici (doigt, stylet ou souris)
      </div>
    );
  }

  const type = field.type === 'tel' ? 'tel' : field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : 'text';
  return <Input type={type} value={val} onChange={(e) => onChange(e.target.value)} required={required} />;
}