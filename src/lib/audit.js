import { base44 } from '@/api/base44Client';

export const logAction = async (action, resource, result = 'ok', context = '') => {
  try {
    await base44.functions.invoke('writeAuditLog', { action, resource, result, context });
  } catch (e) {
    /* audit is best-effort */
  }
};