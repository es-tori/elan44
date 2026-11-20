import { useCollection } from '@/lib/useCollection';
import { useAuth } from '@/lib/AuthContext';

// Une seule requête partagée pour le profil du membre connecté :
// tous les écrans qui en ont besoin réutilisent le même cache.
// Seul owner_user_id fait foi : created_by_id n'est que l'auteur de la fiche et
// ne doit jamais faire endosser à un compte l'identité d'un membre qu'il a créé.
export function useMyProfile() {
  const { user } = useAuth();
  const { items, loading, reload } = useCollection(
    'Profile',
    { owner_user_id: user?.id || '__none__' },
    '-created_date',
    1,
  );
  return { profile: items[0] || null, loading, reload };
}