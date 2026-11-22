import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

const TITLES = {
  '/dashboard': 'Tableau de bord',
  '/inscriptions': 'Inscriptions',
  '/stages': 'Stages',
  '/formateurs': 'Formateurs',
  '/f2f-historique': 'Historique F2F',
  '/finances': 'Finances',
  '/questionnaires': 'Questionnaires',
  '/documents': 'Documents',
  '/a-signer': 'À signer',
  '/mes-diplomes': 'Diplômes',
  '/notifications': 'Notifications',
  '/profil': 'Mon profil',
  '/mes-donnees': 'Mes données',
  '/parametres': 'Paramètres',
  '/comptes': 'Comptes',
  '/corbeille': 'Corbeille',
  '/rgpd': 'RGPD',
  '/journal': 'Journal',
  '/moyens-paiement': 'Moyens de paiement',
  '/pages-legales': 'Pages légales',
  '/formulaire-inscription': 'Formulaires',
  '/identite': 'Organisme',
  '/emails-automatiques': 'Emails automatiques',
  '/taches': 'Tâches',
};

const SUB_ROUTES = [
  { pattern: /^\/stages\/.+/, title: 'Détail du stage', back: '/stages' },
  { pattern: /^\/mes-frais\/.+/, title: 'Mes frais', back: '/dashboard' },
  { pattern: /^\/questionnaire\/.+/, title: 'Questionnaire', back: '/questionnaires' },
  { pattern: /^\/moyens-paiement$/, title: 'Moyens de paiement', back: '/parametres' },
  { pattern: /^\/pages-legales$/, title: 'Pages légales', back: '/parametres' },
  { pattern: /^\/rgpd$/, title: 'RGPD', back: '/parametres' },
  { pattern: /^\/comptes$/, title: 'Comptes', back: '/parametres' },
  { pattern: /^\/journal$/, title: 'Journal', back: '/parametres' },
  { pattern: /^\/corbeille$/, title: 'Corbeille', back: '/parametres' },
  { pattern: /^\/identite$/, title: 'Organisme', back: '/parametres' },
  { pattern: /^\/emails-automatiques$/, title: 'Emails automatiques', back: '/parametres' },
  { pattern: /^\/taches$/, title: 'Tâches', back: '/parametres' },
  { pattern: /^\/mes-diplomes$/, title: 'Mes diplômes', back: '/profil' },
  { pattern: /^\/mes-donnees$/, title: 'Mes données', back: '/profil' },
];

export default function MobileHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;

  const subRoute = SUB_ROUTES.find((r) => r.pattern.test(path));
  const title = subRoute?.title || TITLES[path];

  if (!title) return null;

  return (
    <div className="md:hidden sticky top-[calc(4rem+env(safe-area-inset-top))] z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="h-12 flex items-center gap-1 px-2">
        {subRoute && (
          <button
            onClick={() => navigate(subRoute.back)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-base font-semibold text-slate-900 truncate flex-1 px-2">{title}</h1>
      </div>
    </div>
  );
}