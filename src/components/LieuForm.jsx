import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import AddressAutocomplete from '@/components/AddressAutocomplete';

export default function LieuForm({ onSubmit, saving, submitLabel = 'Créer', initial }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    address: initial?.address || '',
    city: initial?.city || '',
    postal_code: initial?.postal_code || '',
    region: initial?.region || '',
    country: initial?.country || 'France',
    practical_info: initial?.practical_info || '',
    internal_notes: initial?.internal_notes || '',
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e) => {
    e.preventDefault();
    if (!form.name || !form.region) return;
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5"><Label>Nom *</Label><Input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
        <div className="space-y-1.5"><Label>Région *</Label><Input value={form.region} onChange={(e) => set('region', e.target.value)} required /></div>
        <div className="space-y-1.5 col-span-2">
          <Label>Adresse</Label>
          <AddressAutocomplete
            value={form.address}
            onChange={(v) => set('address', v)}
            placeholder="Rechercher puis compléter l'adresse…"
            onSelect={(a) => {
              set('address', a.address);
              set('postal_code', a.postal_code);
              set('city', a.city);
              if (a.region) set('region', a.region);
            }}
          />
          <p className="text-xs text-slate-400">Saisissez une adresse pour remplir automatiquement le code postal, la ville et la région.</p>
        </div>
        <div className="space-y-1.5"><Label>Code postal</Label><Input value={form.postal_code} onChange={(e) => set('postal_code', e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Ville</Label><Input value={form.city} onChange={(e) => set('city', e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Pays</Label><Input value={form.country} onChange={(e) => set('country', e.target.value)} /></div>
        <div className="space-y-1.5 col-span-2"><Label>Informations pratiques</Label><Textarea value={form.practical_info} onChange={(e) => set('practical_info', e.target.value)} rows={2} /></div>
        <div className="space-y-1.5 col-span-2"><Label>Notes internes</Label><Textarea value={form.internal_notes} onChange={(e) => set('internal_notes', e.target.value)} rows={2} /></div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>{saving ? 'Enregistrement…' : submitLabel}</Button>
      </div>
    </form>
  );
}