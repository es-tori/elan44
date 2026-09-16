import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export function useCollection(name, filter, sort, limit) {
  const key = JSON.stringify(filter || {});
  const queryKey = ['coll', name, key, sort, limit];
  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => base44.entities[name].filter(filter || {}, sort, limit),
    staleTime: 30000,
  });
  const qc = useQueryClient();
  const reload = useCallback(() => { refetch(); }, [refetch]);
  const setItems = useCallback((updater) => qc.setQueryData(queryKey, updater), [qc, name, key, sort, limit]);
  return { items: data ?? [], loading: isLoading, error, reload, setItems };
}