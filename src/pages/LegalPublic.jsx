import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import ReactMarkdown from 'react-markdown';
import OrgLogo from '@/components/OrgLogo';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

const TITLES = {
  'mentions-legales': 'Mentions légales',
  'confidentialite': 'Politique de confidentialité',
  'cookies': 'Cookies & traceurs',
  'conditions': "Conditions d'utilisation",
  'conditions-formation': 'Conditions de formation',
  'reglement': 'Règlement intérieur',
};

const isHtml = (value) => /<\/?[a-z][\s\S]*>/i.test(value);

const CONTENT_CLASSES = "mt-6 text-slate-700 leading-relaxed [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-slate-900 [&_h1]:mt-8 [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mt-6 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-slate-900 [&_h3]:mt-5 [&_h3]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_li]:mb-1 [&_a]:text-amber-600 [&_a]:underline [&_strong]:font-semibold";

export default function LegalPublic() {
  const { slug } = useParams();
  const [page, setPage] = useState(null);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const pages = await base44.entities.LegalPage.filter({ slug, status: 'published' }, '-current_version', 1);
        if (pages[0]) {
          setPage(pages[0]);
          const versions = await base44.entities.LegalPageVersion.filter({ page_id: pages[0].id }, '-version_number', 1);
          setContent(versions[0]?.content || '');
        }
      } catch (e) { /* ignore */ }
      finally { setLoading(false); }
    })();
  }, [slug]);

  // Le contenu stocké n'est jamais injecté brut : il passe par une liste
  // blanche de balises (script, style, iframe et attributs on* supprimés).
  const safeHtml = useMemo(() => (isHtml(content) ? sanitizeHtml(content) : ''), [content]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <Link to="/" className="flex items-center gap-2.5"><OrgLogo className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">{TITLES[slug] || 'Document'}</h1>
        {loading ? <p className="text-slate-400 mt-6">Chargement…</p> : content ? (
          <div className={CONTENT_CLASSES}>
            {isHtml(content) ? (
              <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
            ) : (
              <ReactMarkdown>{content}</ReactMarkdown>
            )}
          </div>
        ) : (
          <div className="mt-6 p-6 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-sm">
            Ce document n'est pas encore publié. Il sera disponible dès sa publication par l'organisme.
          </div>
        )}
        <Link to="/" className="inline-block mt-10 text-sm text-amber-600 font-medium hover:underline">Retour à l'accueil</Link>
      </main>
    </div>
  );
}