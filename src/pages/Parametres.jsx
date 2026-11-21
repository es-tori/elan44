import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/use-toast';
import SolarBadge from '@/components/SolarBadge';
import SuperAdmin from '@/pages/SuperAdmin';
import AutoEmailsSettings from '@/components/settings/AutoEmailsSettings';
import { CreditCard, FileText, ShieldCheck, ScrollText, Trash2, Users, Wallet, Image as ImageIcon } from 'lucide-react';

const PREFS = [
  { to: '/moyens-paiement', icon: CreditCard, label: 'Moyens de paiement', desc: 'Activer et configurer les règlements' },
  { to: '/pages-legales', icon: FileText, label: 'Pages légales', desc: 'Mentions, confidentialité, cookies' },
  { to: '/rgpd', icon: ShieldCheck, label: 'Conformité & RGPD', desc: 'Registres, demandes, incidents' },
  { to: '/comptes', icon: Users, label: 'Comptes & droits', desc: 'Inviter et gérer les administrateurs' },
  { to: '/taches', icon: Wallet, label: 'Tâches & conservation', desc: 'Tâches de fond et rétention' },
  { to: '/journal', icon: ScrollText, label: 'Journal de sécurité', desc: 'Événements sensibles' },
  { to: '/corbeille', icon: Trash2, label: 'Corbeille', desc: 'Restaurer ou purger' },
];

export default function Parametres() {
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
    try { const { file_url } = await base44.integrations.Core.UploadPublicFile({ file }); set('logo_url', file_url); }
    catch (e) { toast({ title: 'Upload échoué', description: e.message, variant: 'destructive' }); }
  };
  const save = async () => {
    setSaving(true);
    try {
      if (s.id) await base44.entities.OrganizationSettings.update(s.id, s);
      else { const c = await base44.entities.OrganizationSettings.create(s); setS(c); }
      toast({ title: 'Paramètres enregistrés' });
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <Tabs defaultValue="pilotage" className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Paramètres & administration</h1>
        <p className="text-slate-500 mt-1">Pilotage de l'organisme, identité visuelle et préférences générales.</p>
      </div>
      <TabsList>
        <TabsTrigger value="pilotage">Pilotage</TabsTrigger>
        <TabsTrigger value="organisme">Organisme</TabsTrigger>
        <TabsTrigger value="emails">Emails automatiques</TabsTrigger>
      </TabsList>

      <TabsContent value="pilotage">
        <SuperAdmin />
      </TabsContent>

      <TabsContent value="emails">
        <AutoEmailsSettings />
      </TabsContent>

      <TabsContent value="organisme">
        {!s ? <div className="text-slate-400">Chargement…</div> : (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 max-w-2xl">
              <h2 className="font-semibold text-slate-900">Identité de l'organisme</h2>
              <div className="flex items-center gap-4">
                {s.logo_url ? <img src={s.logo_url} alt="logo" className="w-20 h-20 rounded-2xl object-cover border border-slate-200" /> : <SolarBadge className="w-20 h-20" />}
                <div>
                  <Label>Logo (carré, PNG/JPEG/WebP)</Label>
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

            <div>
              <h2 className="font-semibold text-slate-900 mb-3">Préférences générales</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {PREFS.map((p) => (
                  <Link key={p.to} to={p.to} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:border-amber-300 hover:ring-2 hover:ring-amber-400/20 transition">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><p.icon className="w-5 h-5" /></div>
                      <div><div className="font-semibold text-slate-900">{p.label}</div><div className="text-xs text-slate-500 mt-0.5">{p.desc}</div></div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}