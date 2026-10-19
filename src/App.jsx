import { useEffect } from 'react';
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
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import AppLayout from '@/components/AppLayout';
import PublicHome from '@/pages/PublicHome';
import PublicInscription from '@/pages/PublicInscription';
import Dashboard from '@/pages/Dashboard';
import Formateurs from '@/pages/Formateurs';
import Stages from '@/pages/Stages';
import StageDetail from '@/pages/StageDetail';
import Inscriptions from '@/pages/Inscriptions';
import Lieux from '@/pages/Lieux';
import Notifications from '@/pages/Notifications';
import MyProfile from '@/pages/MyProfile';
import Frais from '@/pages/Frais';
import DocumentsAdmin from '@/pages/DocumentsAdmin';
import Signer from '@/pages/Signer';
import Questionnaires from '@/pages/Questionnaires';
import RespondQuestionnaire from '@/pages/RespondQuestionnaire';
import F2f from '@/pages/F2f';
import F2fHistory from '@/pages/F2fHistory';
import Classeurs from '@/pages/Classeurs';
import LegalPages from '@/pages/LegalPages';
import LegalPublic from '@/pages/LegalPublic';
import PaymentMethods from '@/pages/PaymentMethods';
import AuditLogPage from '@/pages/AuditLogPage';
import Corbeille from '@/pages/Corbeille';
import Rgpd from '@/pages/Rgpd';
import MesDonnees from '@/pages/MesDonnees';
import Accounts from '@/pages/Accounts';
import PaiementRetour from '@/pages/PaiementRetour';
import InscriptionSuivi from '@/pages/InscriptionSuivi';
import Diplomes from '@/pages/Diplomes';
import FormBuilder from '@/pages/FormBuilder';
import Identite from '@/pages/Identite';
import Taches from '@/pages/Taches';
import Finances from '@/pages/Finances';
import Parametres from '@/pages/Parametres';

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
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/profil" element={<MyProfile />} />
        </Route>
      </Route>

      <Route path="*" element={<PageNotFound />} />
    </Routes>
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