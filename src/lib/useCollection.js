import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// Retry once on a network/server hiccup, but never retry a rate-limit (429):
// retrying only makes the burst worse.
const retryPolicy = (failureCount, error) => (error?.status === 429 ? false : failureCount < 1);

export function useCollection(name, filter, sort, limit) {
  const key = JSON.stringify(filter || {});
  const queryKey = ['coll', name, key, sort, limit];
  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => base44.entities[name].filter(JSON.parse(key), sort, limit),
    staleTime: 60000,
    gcTime: 600000,
    retry: retryPolicy,
  });
  const qc = useQueryClient();
  const reload = useCallback(() => { refetch(); }, [refetch]);
  const setItems = useCallback((updater) => qc.setQueryData(queryKey, updater), [qc, name, key, sort, limit]);
  return { items: data ?? [], loading: isLoading, error, reload, setItems };
}