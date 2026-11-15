import { useMemo } from 'react';
import { useCollection } from '@/lib/useCollection';
import { buildLedger } from '@/lib/paymentLedger';

// Charge les mêmes données avec les mêmes limites pour tous les écrans,
// afin que listes et totaux coïncident partout.
export function usePaymentLedger(mode = 'live') {
  const { items: attempts, loading: loadingAttempts, reload: reloadAttempts } = useCollection(
    'PaymentAttempt',
    {},
    '-created_date',
    1000
  );
  const { items: inscriptions, loading: loadingInscriptions, reload: reloadInscriptions } = useCollection(
    'Inscription',
    {},
    '-created_date',
    1000
  );
  const { items: stages } = useCollection('Stage', {}, '-start_date', 300);

  const ledger = useMemo(
    () => buildLedger({ attempts, inscriptions, stages, mode }),
    [attempts, inscriptions, stages, mode]
  );

  return {
    ...ledger,
    loading: loadingAttempts || loadingInscriptions,
    reload: () => {
      reloadAttempts();
      reloadInscriptions();
    },
  };
}