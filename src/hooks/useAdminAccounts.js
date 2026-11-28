import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { isAdministrator } from '@/lib/accessRoles';
export function useAdminAccounts() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['admin-accounts', user?.id], enabled: isAdministrator(user), queryFn: async () => {
    const r = await base44.functions.invoke('manageAccounts', { action: 'list_admins' });
    if (r.data?.error) throw new Error(r.data.error);
    return r.data.users || [];
  } });
  return { items: q.data || [], reload: q.refetch, loading: q.isLoading, error: q.error };
}
