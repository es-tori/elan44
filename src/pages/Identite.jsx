import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import SolarBadge from '@/components/SolarBadge';
import { Image as ImageIcon } from 'lucide-react';

export default function Identite() {
  const [s, setS] = useState(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    base44.entities.OrganizationSettings.list().then((r) => {
      if (r[0]) setS(r[0]);
      else setS({ display_name: 'OFAC', project_name: 'Élan', logo_url: '', footer_text: 'OFAC — Organisme de formation BAFA / BAFD', public_email: '', public_phone: '' });
    });
  }, []);

  const set = (k, v) => setS((f) => ({ ...f, [k]: v }));
  const onLogo = async (file) => {
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      set('logo_url', file_url);
    } catch (e) { toast({ title: 'Upload échoué', description: e.message, variant: 'destructive' }); }
  };
  const save = async () => {
    setSaving(true);
    try {
      if (s.id) await base44.entities.OrganizationSettings.update(s.id, s);
      else { const c = await base44.entities.OrganizationSettings.create(s); setS(c); }
      toast({ title: 'Identité enregistrée' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  if (!s) return <div className="text-slate-400">Chargement…</div>;

  return (
    <div className="space-y-6 max-w-2xl">
      <div><h1 className="text-2xl font-semibold text-slate-900">Identité visuelle</h1><p className="text-slate-500 mt-1">Paramètres publics de l'organisme.</p></div>
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-4">
          {s.logo_url ? <img src={s.logo_url} alt="logo" className="w-24 h-24 rounded-2xl object-cover border border-slate-200" /> : <SolarBadge className="w-24 h-24" />}
          <div>
            <Label>Logo (carré, PNG/JPEG/WebP, 500 Ko max)</Label>
            <Input type="file" accept="image/*" className="mt-2" onChange={(e) => e.target.files[0] && onLogo(e.target.files[0])} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5"><Label>Nom affiché</Label><Input value={s.display_name} onChange={(e) => set('display_name', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Nom du projet</Label><Input value={s.project_name} onChange={(e) => set('project_name', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Email public</Label><Input type="email" value={s.public_email || ''} onChange={(e) => set('public_email', e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Téléphone public</Label><Input value={s.public_phone || ''} onChange={(e) => set('public_phone', e.target.value)} /></div>
          <div className="space-y-1.5 col-span-2"><Label>Texte de pied de page</Label><Textarea value={s.footer_text || ''} onChange={(e) => set('footer_text', e.target.value)} rows={2} /></div>
        </div>
        <Button onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
      </div>
    </div>
  );
}