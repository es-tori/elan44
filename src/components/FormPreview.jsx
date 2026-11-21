import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Paperclip, PenLine } from 'lucide-react';

const MIME_LABEL = { 'application/pdf': 'PDF', 'image/jpeg': 'JPEG', 'image/png': 'PNG' };

const STATIC = ['first_name', 'last_name', 'email', 'phone', 'birth_date', 'message'];

export default function FormPreview({ form }) {
  const fields = form.fields || [];
  const extra = fields.filter((f) => !STATIC.includes(f.id));
  const labelOf = (id) => fields.find((f) => f.id === id)?.label || 'Champ';

  const renderStatic = (f) => {
    if (f.type === 'longtext') return <Textarea disabled rows={2} placeholder="—" />;
    if (f.type === 'select') return (
      <select disabled className="w-full h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400">
        <option>—</option>{(f.options || []).map((o) => <option key={o}>{o}</option>)}
      </select>
    );
    if (f.type === 'radio') return (
      <div className="space-y-1">{(f.options || []).map((o) => (
        <label key={o} className="flex items-center gap-2 text-sm text-slate-400"><input type="radio" disabled /> {o}</label>
      ))}</div>
    );
    if (f.type === 'checkbox') return (
      <div className="space-y-1">{(f.options || []).map((o) => (
        <label key={o} className="flex items-center gap-2 text-sm text-slate-400"><input type="checkbox" disabled /> {o}</label>
      ))}</div>
    );
    if (f.type === 'agreement') return (
      <label className="flex items-start gap-2 text-sm text-slate-400"><input type="checkbox" disabled className="mt-0.5" /> {f.label}{f.agreement_url && <span className="text-amber-500"> — consulter</span>}</label>
    );
    if (f.type === 'file') {
      const multiple = f.file_multiple === true;
      const maxMb = Math.min(Math.max(Number(f.file_max_size_mb) || 5, 1), 20);
      const maxFiles = Math.min(Math.max(Number(f.file_max_files) || 3, 1), 10);
      const accept = Array.isArray(f.file_accept) && f.file_accept.length ? f.file_accept : ['application/pdf', 'image/jpeg', 'image/png'];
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
    if (f.type === 'signature') return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
        <PenLine className="w-4 h-4 mx-auto mb-1 text-slate-400" />
        Signez ici (doigt, stylet ou souris)
      </div>
    );
    return <Input disabled placeholder="—" />;
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div>
          <h2 className="font-semibold text-slate-900">{form.title || "Formulaire d'inscription"}</h2>
          {form.description && <p className="text-sm text-slate-500 mt-1">{form.description}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label>Prénom *</Label><Input disabled placeholder="—" /></div>
          <div className="space-y-1.5"><Label>Nom *</Label><Input disabled placeholder="—" /></div>
          <div className="space-y-1.5 col-span-2"><Label>Email *</Label><Input disabled placeholder="—" /></div>
          <div className="space-y-1.5"><Label>Téléphone</Label><Input disabled placeholder="—" /></div>
          <div className="space-y-1.5"><Label>Date de naissance</Label><Input disabled placeholder="—" /></div>
        </div>
      </div>

      {extra.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="font-semibold text-slate-900">Informations complémentaires</h2>
          <div className="grid grid-cols-2 gap-4">
            {extra.map((f) => (
              <div key={f.id} className={`space-y-1.5 ${f.full_width ? 'col-span-2' : ''}`}>
                <Label>{f.label || 'Champ sans libellé'} {f.required && <span className="text-red-500">*</span>}</Label>
                {renderStatic(f)}
                {f.condition?.field_id && (
                  <div className="text-xs text-slate-400">Affiché si « {labelOf(f.condition.field_id)} » = {f.condition.value || '…'}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-2">
        <h2 className="font-semibold text-slate-900">Mode de règlement</h2>
        <p className="text-sm text-slate-500">Les moyens de paiement activés apparaîtront ici (carte, 3× sans frais, espèces…).</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-2">
        <h2 className="font-semibold text-slate-900">Consentement RGPD</h2>
        <label className="flex items-start gap-2 text-sm text-slate-400"><input type="checkbox" disabled className="mt-0.5" /> J'accepte que mes données soient traitées pour la gestion de mon inscription.</label>
      </div>

      <div className="text-center">
        <div className="inline-block px-6 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium">Valider mon inscription</div>
      </div>
    </div>
  );
}