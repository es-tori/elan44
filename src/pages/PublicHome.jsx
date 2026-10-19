import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import OrgLogo from '@/components/OrgLogo';
import { LogIn, UserPlus, GraduationCap } from 'lucide-react';

export default function PublicHome() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 bg-white pt-[calc(env(safe-area-inset-top))]">
        <OrgLogo className="w-9 h-9" />
        <span className="font-semibold text-slate-900 text-lg">OFAC</span>
      </header>
      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-16 flex flex-col justify-center">
        <div className="text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-sm font-medium ring-1 ring-amber-200 mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Formations BAFA / BAFD
          </div>
          <h1 className="text-4xl sm:text-5xl font-semibold text-slate-900 tracking-tight leading-tight">
            Organisme de formation BAFA & BAFD
          </h1>
          <p className="mt-5 text-lg text-slate-600 leading-relaxed">
            Élan — OFAC accompagne formateurs, directeurs et stagiaires : inscriptions,
            dossiers, stages et conformité, dans un espace sécurisé.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Button asChild size="lg" className="h-12">
              <Link to="/login"><LogIn className="w-4 h-4 mr-2" />Se connecter</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-12">
              <Link to="/register"><UserPlus className="w-4 h-4 mr-2" />Créer un compte</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-12">
              <Link to="/inscription"><GraduationCap className="w-4 h-4 mr-2" />S'inscrire à une formation</Link>
            </Button>
          </div>
        </div>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-6 text-sm text-slate-500">
          © OFAC — Organisme de formation BAFA / BAFD
        </div>
      </footer>
    </div>
  );
}