import { useCollection } from '@/lib/useCollection';
import { useAuth } from '@/lib/AuthContext';

// Une seule requête partagée pour le profil du membre connecté :
// tous les écrans qui en ont besoin réutilisent le même cache.
export function useMyProfile() {
  const { user } = useAuth();
  const { items, loading, reload } = useCollection(
    'Profile',
    { $or: [{ owner_user_id: user?.id || '__none__' }, { created_by_id: user?.id || '__none__' }] },
    '-created_date',
    1,
  );
  return { profile: items[0] || null, loading, reload };
}