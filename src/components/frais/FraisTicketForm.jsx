import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DialogFooter } from '@/components/ui/dialog';
import MobileSelect from '@/components/ui/mobile-select';
import { Trash2 } from 'lucide-react';
import { ACCEPT_ATTR, validateJustificatifFile } from '@/lib/fraisStatus';

const CATEGORIES = ['Transport', 'Alimentation', 'Matériel pédagogique', 'Autres'];

export default function FraisTicketForm({ teamMembers, isPermanent, onSubmit }) {
  const [form, setForm] = useState({ category: 'Transport', designation: '', ticket_date: '', amount: '' });
  const [file, setFile] = useState(null);
  const [beneficiary, setBeneficiary] = useState('');
  const [advances, setAdvances] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (isPermanent && !beneficiary) {
      setError('Sélectionnez le Directeur ou le Formateur à qui attribuer ce frais.');
      return;
    }
    if (!file) {
      setError('Le justificatif est obligatoire (PDF, PNG ou JPEG, 5 Mo max).');
      return;
    }
    const fileError = validateJustificatifFile(file);
    if (fileError) {
      setError(fileError);
      return;
    }
    if (!form.ticket_date) {
      setError('La date du ticket est obligatoire.');
      return;
    }
    if (!(Number(form.amount) > 0)) {
      setError('Le montant doit être supérieur à 0 €.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        ...form,
        amount: Number(form.amount),
        file,
        beneficiary_profile_id: beneficiary,
        advances,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {isPermanent && (
        <div className="space-y-1.5">
          <Label>Attribuer à (membre de l'équipe du stage)</Label>
          <MobileSelect
            value={beneficiary}
            onChange={setBeneficiary}
            placeholder="Directeur ou Formateur…"
            className="h-10"
            options={[
              { value: '', label: 'Directeur ou Formateur…' },
              ...teamMembers.map((m) => ({ value: m.id, label: `${m.first_name} ${m.last_name}` })),
            ]}
          />
          <p className="text-xs text-slate-500">Un Permanent ne peut pas enregistrer un frais en son nom.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Catégorie</Label>
          <MobileSelect value={form.category} onChange={(v) => set('category', v)} className="h-10"
            options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
        </div>
        <div className="space-y-1.5"><Label>Date du ticket</Label><Input type="date" value={form.ticket_date} onChange={(e) => set('ticket_date', e.target.value)} required /></div>
        <div className="space-y-1.5 col-span-2"><Label>Désignation</Label><Input value={form.designation} onChange={(e) => set('designation', e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Montant total (€)</Label><Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => set('amount', e.target.value)} required /></div>
        <div className="space-y-1.5">
          <Label>Justificatif obligatoire (PDF, PNG ou JPEG — 5 Mo max)</Label>
          <input
            type="file"
            accept={ACCEPT_ATTR}
            onChange={(e) => { const f = e.target.files && e.target.files[0]; setFile(f || null); setError(f ? '' : 'Le justificatif est obligatoire (PDF, PNG ou JPEG, 5 Mo max).'); }}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-slate-200"
          />
        </div>
      </div>

      {error ? <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p> : null}

      {!isPermanent && teamMembers.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <Label>Avances pour d'autres membres (facultatif)</Label>
          {advances.map((a, i) => (
            <div key={i} className="flex gap-2">
              <MobileSelect value={a.beneficiary_id} onChange={(v) => setAdvances((arr) => arr.map((x, j) => j === i ? { ...x, beneficiary_id: v } : x))} placeholder="Bénéficiaire…" className="h-10 flex-1"
                options={[{ value: '', label: 'Bénéficiaire…' }, ...teamMembers.map((m) => ({ value: m.id, label: `${m.first_name} ${m.last_name}` }))]} />
              <Input type="number" min="0" step="0.01" placeholder="Montant" className="w-32" value={a.amount} onChange={(e) => setAdvances((arr) => arr.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} />
              <button type="button" onClick={() => setAdvances((arr) => arr.filter((_, j) => j !== i))} className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-red-600" aria-label="Supprimer l'avance"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setAdvances((arr) => [...arr, { beneficiary_id: '', amount: 0 }])} className="text-sm text-amber-600 font-medium hover:underline">+ Ajouter une avance</button>
        </div>
      )}

      <DialogFooter><Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : 'Ajouter'}</Button></DialogFooter>
    </form>
  );
}