import { useEffect, lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import { Navigate } from 'react-router-dom';
import ProtectedRoute from '@/components/ProtectedRoute';
import AppLayout from '@/components/AppLayout';
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const PublicHome = lazy(() => import('@/pages/PublicHome'));
const PublicInscription = lazy(() => import('@/pages/PublicInscription'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Formateurs = lazy(() => import('@/pages/Formateurs'));
const Stages = lazy(() => import('@/pages/Stages'));
const StageDetail = lazy(() => import('@/pages/StageDetail'));
const Inscriptions = lazy(() => import('@/pages/Inscriptions'));
const Lieux = lazy(() => import('@/pages/Lieux'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const MyProfile = lazy(() => import('@/pages/MyProfile'));
const Frais = lazy(() => import('@/pages/Frais'));
const DocumentsAdmin = lazy(() => import('@/pages/DocumentsAdmin'));
const Signer = lazy(() => import('@/pages/Signer'));
const Questionnaires = lazy(() => import('@/pages/Questionnaires'));
const RespondQuestionnaire = lazy(() => import('@/pages/RespondQuestionnaire'));
const F2f = lazy(() => import('@/pages/F2f'));
const F2fHistory = lazy(() => import('@/pages/F2fHistory'));
const Classeurs = lazy(() => import('@/pages/Classeurs'));
const LegalPages = lazy(() => import('@/pages/LegalPages'));
const LegalPublic = lazy(() => import('@/pages/LegalPublic'));
const PaymentMethods = lazy(() => import('@/pages/PaymentMethods'));
const AuditLogPage = lazy(() => import('@/pages/AuditLogPage'));
const Corbeille = lazy(() => import('@/pages/Corbeille'));
const Rgpd = lazy(() => import('@/pages/Rgpd'));
const MesDonnees = lazy(() => import('@/pages/MesDonnees'));
const Accounts = lazy(() => import('@/pages/Accounts'));
const PaiementRetour = lazy(() => import('@/pages/PaiementRetour'));
const InscriptionSuivi = lazy(() => import('@/pages/InscriptionSuivi'));
const Diplomes = lazy(() => import('@/pages/Diplomes'));
const FormBuilder = lazy(() => import('@/pages/FormBuilder'));
const Identite = lazy(() => import('@/pages/Identite'));
const Taches = lazy(() => import('@/pages/Taches'));
const Finances = lazy(() => import('@/pages/Finances'));
const Parametres = lazy(() => import('@/pages/Parametres'));
const GithubSync = lazy(() => import('@/pages/GithubSync'));

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[200px]"><div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div></div>}>
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/inscription" element={<PublicInscription />} />
      <Route path="/paiement/retour" element={<PaiementRetour />} />
      <Route path="/legal/:slug" element={<LegalPublic />} />
      <Route path="/inscription/suivi" element={<InscriptionSuivi />} />

      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/formateurs" element={<Formateurs />} />
          <Route path="/stages" element={<Stages />} />
          <Route path="/stages/:id" element={<StageDetail />} />
          <Route path="/inscriptions" element={<Inscriptions />} />
          <Route path="/lieux" element={<Lieux />} />
          <Route path="/f2f" element={<F2f />} />
          <Route path="/f2f-historique" element={<F2fHistory />} />
          <Route path="/classeurs" element={<Classeurs />} />
          <Route path="/questionnaires" element={<Questionnaires />} />
          <Route path="/questionnaire/:id" element={<RespondQuestionnaire />} />
          <Route path="/documents" element={<DocumentsAdmin />} />
          <Route path="/a-signer" element={<Signer />} />
          <Route path="/mes-frais/:stageId" element={<Frais />} />
          <Route path="/moyens-paiement" element={<PaymentMethods />} />
          <Route path="/pages-legales" element={<LegalPages />} />
          <Route path="/journal" element={<AuditLogPage />} />
          <Route path="/corbeille" element={<Corbeille />} />
          <Route path="/rgpd" element={<Rgpd />} />
          <Route path="/mes-donnees" element={<MesDonnees />} />
          <Route path="/comptes" element={<Accounts />} />
          <Route path="/mes-diplomes" element={<Diplomes />} />
          <Route path="/formulaire-inscription" element={<FormBuilder />} />
          <Route path="/identite" element={<Identite />} />
          <Route path="/taches" element={<Taches />} />
          <Route path="/finances" element={<Finances />} />
          <Route path="/parametres" element={<Parametres />} />
          <Route path="/github" element={<GithubSync />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/profil" element={<MyProfile />} />
        </Route>
      </Route>

      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
  );
};


function App() {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App