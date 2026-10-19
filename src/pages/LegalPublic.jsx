import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import ReactMarkdown from 'react-markdown';
import SolarBadge from '@/components/SolarBadge';

const TITLES = {
  'mentions-legales': 'Mentions légales',
  'confidentialite': 'Politique de confidentialité',
  'cookies': 'Cookies & traceurs',
  'conditions': "Conditions d'utilisation",
  'conditions-formation': 'Conditions de formation',
  'reglement': 'Règlement intérieur',
};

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

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <Link to="/" className="flex items-center gap-2.5"><SolarBadge className="w-9 h-9" /><span className="font-semibold text-slate-900 text-lg">OFAC</span></Link>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">{TITLES[slug] || 'Document'}</h1>
        {loading ? <p className="text-slate-400 mt-6">Chargement…</p> : content ? (
          <div className="prose prose-slate max-w-none mt-6"><ReactMarkdown>{content}</ReactMarkdown></div>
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