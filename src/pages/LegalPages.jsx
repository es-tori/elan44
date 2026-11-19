import { useState } from 'react';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import RichTextEditor from '@/components/legal/RichTextEditor';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { logAction } from '@/lib/audit';
import { Plus, Eye, Check } from 'lucide-react';

const SLUGS = [
  { slug: 'mentions-legales', title: 'Mentions légales' },
  { slug: 'confidentialite', title: 'Politique de confidentialité' },
  { slug: 'cookies', title: 'Cookies & traceurs' },
  { slug: 'conditions', title: "Conditions d'utilisation" },
  { slug: 'conditions-formation', title: 'Conditions de formation' },
  { slug: 'reglement', title: 'Règlement intérieur' },
];

export default function LegalPages() {
  const { user } = useAuth();
  const { items, reload } = useCollection('LegalPage', {}, '-created_date', 100);
  const { items: versions } = useCollection('LegalPageVersion', {}, '-published_date', 200);
  const { toast } = useToast();
  const [editing, setEditing] = useState(null);

  const ensurePage = async (slug, title) => {
    let page = items.find((p) => p.slug === slug);
    if (!page) page = await base44.entities.LegalPage.create({ slug, title, status: 'draft', current_version: 0 });
    return page;
  };

  const openEditor = async (slug, title) => {
    const page = await ensurePage(slug, title);
    const pageVersions = versions.filter((v) => v.page_id === page.id).sort((a, b) => b.version_number - a.version_number);
    setEditing({ page, content: pageVersions[0]?.content || '', version: pageVersions[0]?.version_number || 0 });
  };

  const save = async (publish) => {
    try {
      const next = (editing.version || 0) + 1;
      await base44.entities.LegalPageVersion.create({ page_id: editing.page.id, version_number: next, content: editing.content, published_date: new Date().toISOString(), author: user?.email });
      if (publish) await base44.entities.LegalPage.update(editing.page.id, { status: 'published', current_version: next });
      else await base44.entities.LegalPage.update(editing.page.id, { status: 'draft', current_version: next });
      await logAction('legal.saved', `page:${editing.page.slug}`, 'ok', publish ? 'published' : 'draft');
      toast({ title: publish ? 'Page publiée' : 'Brouillon enregistré' });
      setEditing(null);
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Pages légales</h1><p className="text-slate-500 mt-1">Rédigez et publiez les textes applicables.</p></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SLUGS.map(({ slug, title }) => {
          const page = items.find((p) => p.slug === slug);
          return (
            <div key={slug} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900">{title}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {page ? <span className={`px-2 py-0.5 rounded-full ${page.status === 'published' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>{page.status === 'published' ? 'Publié' : 'Brouillon'} · v{page.current_version}</span> : 'À rédiger'}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => openEditor(slug, title)}>Éditer</Button>
            </div>
          );
        })}
      </div>
      {editing && (
        <Dialog open onOpenChange={() => setEditing(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{editing.page.title}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <Label>Contenu</Label>
              <RichTextEditor
                value={editing.content}
                onChange={(html) => setEditing({ ...editing, content: html })}
                placeholder="Rédigez le texte du document…"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => save(false)}>Enregistrer le brouillon</Button>
              <Button onClick={() => save(true)}><Check className="w-4 h-4 mr-2" />Publier</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}