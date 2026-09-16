import { useEffect, useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';

export function useCollection(name, filter, sort, limit) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await base44.entities[name].filter(filter || {}, sort, limit);
      setItems(data);
    } catch (e) {
      setError(e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [name, JSON.stringify(filter), sort, limit]);

  useEffect(() => { load(); }, [load]);

  return { items, loading, error, reload: load, setItems };
}