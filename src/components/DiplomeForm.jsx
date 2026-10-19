import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import MobileSelect from '@/components/ui/mobile-select';

export default function DiplomeForm({ categories, onUpload, onSubmit, initial, submitLabel = 'Ajouter' }) {
  const [form, setForm] = useState(() => ({
    category_id: initial?.category_id || (initial?.other_name ? 'other' : ''),
    other_name: initial?.other_name || '',
    rae_date: initial?.rae_date || '',
    justificatif_url: initial?.justificatif_url || '',
  }));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const isOther = form.category_id === 'other';
  const cat = categories.find((c) => c.id === form.category_id);

  const submit = (e) => {
    e.preventDefault();
    if (!form.category_id) return;
    setSaving(true);
    onSubmit({ category_id: isOther ? null : form.category_id, other_name: isOther ? form.other_name : null, rae_date: cat?.requires_rae ? form.rae_date : null, justificatif_url: form.justificatif_url || null });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label>Catégorie</Label>
        <MobileSelect
          value={form.category_id}
          onChange={(v) => set('category_id', v)}
          placeholder="—"
          className="h-10"
          options={[
            { value: '', label: '—' },
            ...categories.map((c) => ({ value: c.id, label: `${c.name}${c.requires_rae ? ' (RAE)' : ''}${c.is_active === false ? ' (archivée)' : ''}` })),
            { value: 'other', label: 'Autre' },
          ]}
        />
      </div>
      {isOther && <div className="space-y-1.5"><Label>Nom du diplôme</Label><Input value={form.other_name} onChange={(e) => set('other_name', e.target.value)} required /></div>}
      {cat?.requires_rae && <div className="space-y-1.5"><Label>Date RAE</Label><Input type="date" value={form.rae_date} onChange={(e) => set('rae_date', e.target.value)} /></div>}
      <div className="space-y-1.5"><Label>Justificatif</Label>
        <Input type="file" accept="application/pdf,image/*" onChange={async (e) => { if (e.target.files[0]) { const url = await onUpload(e.target.files[0]); set('justificatif_url', url); } }} />
        {form.justificatif_url && <div className="text-xs text-green-600">Fichier chargé</div>}
      </div>
      <DialogFooter><Button type="submit" disabled={saving}>{submitLabel}</Button></DialogFooter>
    </form>
  );
}