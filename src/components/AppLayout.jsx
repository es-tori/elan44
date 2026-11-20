import { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { useMyProfile } from '@/hooks/useMyProfile';
import { Bell, LogOut, User as UserIcon, ChevronDown, FileText, Database, Lock, ShieldOff, LayoutDashboard, CalendarDays } from 'lucide-react';
import OrgLogo from '@/components/OrgLogo';
import MobilePageTransition from '@/components/MobilePageTransition';
import MobileHeader from '@/components/MobileHeader';
import { isAdmin } from '@/lib/roles';

// Navigation principale (le module GitHub a été retiré)
const formulairesSub = [
  { to: '/formulaire-inscription', label: "Formulaires d'inscription" },
  { to: '/questionnaires', label: 'Questionnaires' },
  { to: '/documents', label: 'Documents' },
];
const adminNav = [
  { to: '/dashboard', label: 'Tableau de bord' },
  { to: '/inscriptions', label: 'Inscriptions' },
  { to: '/stages', label: 'Stages' },
  { to: '/formateurs', label: 'Formateurs' },
  { to: '/finances', label: 'Finances' },
  { dropdown: true, label: 'Formulaires', items: formulairesSub },
  { to: '/parametres', label: 'Paramètres' },
];
const memberNav = [
  { to: '/dashboard', label: 'Mon espace' },
  { to: '/stages', label: 'Mes stages' },
  { to: '/a-signer', label: 'À signer' },
  { to: '/questionnaires', label: 'Questionnaires' },
  { to: '/mes-diplomes', label: 'Diplômes' },
  { to: '/f2f-historique', label: 'Historique F2F' },
];
const commonNav = [
  { to: '/notifications', label: 'Notifications' },
  { to: '/profil', label: 'Mon profil' },
];

const navClass = (isActive) =>
  `px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
  }`;

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const admin = isAdmin(user);
  const nav = admin ? adminNav : memberNav;
  const mobileNav = [...nav.flatMap((i) => (i.dropdown ? i.items : i)), ...commonNav];
  const { profile: myProfile, loading: profileLoading, reload: reloadProfile } = useMyProfile();

  // Tout compte doit posséder sa propre fiche (membre : demande en attente,
  // bureau : fiche permanente). Elle est créée si elle manque, puis rechargée.
  const requestEnsured = useRef(false);
  useEffect(() => {
    if (profileLoading || myProfile || requestEnsured.current) return;
    requestEnsured.current = true;
    base44.functions.invoke('ensureMyProfile', {})
      .then(() => reloadProfile?.())
      .catch(() => {});
  }, [profileLoading, myProfile, reloadProfile]);
  const { items: unreadNotifs } = useCollection('Notification', { recipient_id: user?.id || '__none__', is_read: false }, '-created_date', 50);
  const unreadCount = unreadNotifs.length;
  const displayName = (myProfile && (myProfile.first_name || myProfile.last_name))
    ? `${myProfile.first_name || ''} ${myProfile.last_name || ''}`.trim()
    : (user?.full_name || user?.email || '');
  const initial = (displayName || '?').charAt(0).toUpperCase();

  const location = useLocation();
  const path = location.pathname;
  const ADMIN_PATHS = ['/inscriptions','/formateurs','/finances','/documents','/moyens-paiement','/pages-legales','/journal','/corbeille','/rgpd','/comptes','/formulaire-inscription','/identite','/taches','/parametres'];
  const adminOnly = !admin && ADMIN_PATHS.some((p) => path === p || path.startsWith(p + '/'));
  const memberStatus = myProfile?.status;
  const blocked = !admin && (memberStatus === 'suspended' || memberStatus === 'rejected');

  const TAB_ROOTS = ['/dashboard', '/stages', '/profil', '/notifications'];
  const currentTab = TAB_ROOTS.find((t) => path === t || path.startsWith(t + '/'));
  const [tabPaths, setTabPaths] = useState({});
  useEffect(() => {
    if (currentTab) setTabPaths((prev) => ({ ...prev, [currentTab]: path }));
  }, [path, currentTab]);
  const handleTabClick = (tabRoot) => {
    if (currentTab === tabRoot) navigate(tabRoot);
    else navigate(tabPaths[tabRoot] || tabRoot);
  };

  if (adminOnly) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md text-center">
          <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto"><Lock className="w-7 h-7" /></div>
          <h1 className="text-xl font-semibold text-slate-900 mt-4">Accès réservé</h1>
          <p className="text-slate-500 mt-2">Cette section est réservée aux administrateurs du bureau.</p>
          <button onClick={() => navigate('/dashboard')} className="mt-4 text-sm text-amber-600 font-medium hover:underline">Retour au tableau de bord</button>
        </div>
      </div>
    );
  }

  if (blocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md text-center">
          <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto"><ShieldOff className="w-7 h-7" /></div>
          <h1 className="text-xl font-semibold text-slate-900 mt-4">Compte {memberStatus === 'suspended' ? 'suspendu' : 'refusé'}</h1>
          <p className="text-slate-500 mt-2">Votre accès à l'espace est actuellement bloqué. Contactez le bureau de l'organisme.</p>
          <button onClick={() => logout()} className="mt-4 text-sm text-amber-600 font-medium hover:underline">Se déconnecter</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="fixed top-0 inset-x-0 z-40 bg-white border-b border-slate-200 pt-[calc(env(safe-area-inset-top))]">
        <div className="h-16 px-4 sm:px-6 flex items-center gap-4">
          <NavLink to="/dashboard" className="flex items-center gap-2.5 shrink-0">
            <OrgLogo className="w-9 h-9" />
            <span className="font-semibold text-slate-900 text-lg tracking-tight">OFAC</span>
          </NavLink>
          <nav className="hidden md:flex items-center gap-0.5 ml-4">
            {nav.map((item) => (
              item.dropdown ? (
                <div key={item.label} className="relative group">
                  <button className={navClass(false)}>
                    {item.label} <ChevronDown className="w-3 h-3 inline ml-0.5" />
                  </button>
                  <div className="absolute left-0 top-full pt-1 hidden group-hover:block z-50">
                    <div className="bg-white border border-slate-200 rounded-xl shadow-lg py-1 min-w-[220px]">
                      {item.items.map((sub) => (
                        <NavLink key={sub.to} to={sub.to} className={({ isActive }) =>
                          `flex items-center gap-2 px-3 py-2 text-sm ${isActive ? 'text-amber-700 bg-amber-50' : 'text-slate-700 hover:bg-slate-50'}`
                        }>
                          <FileText className="w-3.5 h-3.5 text-slate-400" />{sub.label}
                        </NavLink>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => navClass(isActive)}>
                  {item.label}
                </NavLink>
              )
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <NavLink to="/notifications" className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hidden md:inline-flex" aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} non lues` : 'Notifications'}>
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
            <div className="relative">
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 p-1.5 pr-2 rounded-lg hover:bg-slate-100"
              >
                <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-sm font-semibold">
                  {initial}
                </div>
                <span className="hidden sm:block text-sm font-medium text-slate-700 max-w-[140px] truncate">
                  {displayName}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-20">
                    <div className="px-3 py-2 border-b border-slate-100">
                      <div className="text-sm font-medium text-slate-900 truncate">{displayName || 'Membre'}</div>
                      <div className="text-xs text-slate-500 truncate">{user?.email}</div>
                      <div className="text-xs text-amber-600 font-medium mt-0.5">{admin ? 'Administrateur' : 'Membre'}</div>
                    </div>
                    <button
                      onClick={() => { setMenuOpen(false); navigate('/profil'); }}
                      className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <UserIcon className="w-4 h-4" /> Mon profil
                    </button>
                    <button
                      onClick={() => { setMenuOpen(false); navigate('/mes-donnees'); }}
                      className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Database className="w-4 h-4" /> Mes données
                    </button>
                    <button
                      onClick={() => logout()}
                      className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" /> Se déconnecter
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
      {!admin && myProfile?.status === 'pending' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-800 text-sm text-center py-2">
          Votre compte est en attente de validation par le bureau. L'accès est limité.
        </div>
      )}
      <main className="pt-[calc(4rem+env(safe-area-inset-top))] px-4 sm:px-6 max-w-7xl mx-auto pb-28 md:pb-20">
        <MobileHeader />
        <MobilePageTransition>
          <Outlet />
        </MobilePageTransition>
      </main>
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 safe-bottom">
        <div className="grid grid-cols-4">
          {[
            { to: '/dashboard', label: 'Accueil', icon: LayoutDashboard },
            { to: '/stages', label: 'Stages', icon: CalendarDays },
            { to: '/profil', label: 'Profil', icon: UserIcon },
            { to: '/notifications', label: 'Alertes', icon: Bell },
          ].map((t) => {
            const isActive = currentTab === t.to;
            return (
              <button
                key={t.to}
                onClick={() => handleTabClick(t.to)}
                className={`flex flex-col items-center gap-0.5 py-2 min-h-[44px] text-[11px] font-medium ${isActive ? 'text-amber-600' : 'text-slate-500'}`}
              >
                <span className="relative">
                  <t.icon className="w-5 h-5" />
                  {t.to === '/notifications' && unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </span>
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}