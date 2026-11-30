// A database-backed mutex: the conditional update must match exactly one Stage.
// An in-memory mutex would not coordinate separate serverless instances.
export class RegistrationError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'RegistrationError';
    this.status = status;
    // Message de validation volontaire : peut être renvoyé à l'appelant.
    this.expose = true;
  }
}

const PAGE_SIZE = 500;

export async function createStageInscription(svc, stageId, create) {
  const token = crypto.randomUUID();
  const acquired = await svc.entities.Stage.updateMany(
    { id: stageId, $or: [
      { registration_lock: { $exists: false } },
      { registration_lock: null },
      { registration_lock: '' },
    ] },
    { $set: { registration_lock: token } }
  );
  if (acquired?.success !== true || acquired.updated !== 1) {
    throw new RegistrationError(409, 'Une inscription est en cours pour cette session. Réessayez dans quelques instants.');
  }

  // No automatic expiry: a timed-out create may still commit on the server.
  // Releasing an uncertain write would let another request oversubscribe.
  let writeUncertain = false;
  try {
    const stage = await svc.entities.Stage.get(stageId);
    if (!stage) throw new RegistrationError(404, 'Session introuvable');
    const closeLimit = stage.start_date ? new Date(new Date(stage.start_date).getTime() - 60 * 1000) : null;
    if (stage.deleted_at || !stage.is_open || (closeLimit && new Date() >= closeLimit)) {
      throw new RegistrationError(400, 'Session fermée aux inscriptions');
    }

    if (stage.capacity) {
      // Query only occupied statuses, and paginate: historic rejected dossiers
      // must not hide occupied places beyond the first 500 records.
      let occupied = 0;
      for (let skip = 0; ; skip += PAGE_SIZE) {
        const page = await svc.entities.Inscription.filter(
          { stage_id: stageId, status: { $in: ['pending', 'validated'] } },
          'id', PAGE_SIZE, skip
        );
        occupied += page.length;
        if (occupied >= stage.capacity) {
          throw new RegistrationError(409, 'Session complète');
        }
        if (page.length < PAGE_SIZE) break;
      }
    }

    writeUncertain = true;
    const inscription = await create(stage);
    writeUncertain = false;
    return inscription;
  } finally {
    if (!writeUncertain) {
      try {
        const released = await svc.entities.Stage.updateMany(
          { id: stageId, registration_lock: token },
          { $set: { registration_lock: '' } }
        );
        if (released?.success !== true || released.updated !== 1) {
          console.error('Stage registration lock release not confirmed', { stageId });
        }
      } catch (error) {
        // Do not turn a committed inscription into an apparent failure/retry.
        console.error('Stage registration lock release failed', { stageId, error });
      }
    } else {
      console.error('Stage registration write uncertain; lock retained for reconciliation', { stageId });
    }
  }
}