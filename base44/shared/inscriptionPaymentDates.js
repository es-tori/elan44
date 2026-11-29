import { firstRegistrationPatch } from './inscriptionDates.js';

// La date et le règlement qui la déclenche sont enregistrés dans la même
// écriture atomique : un échec peut être réessayé sans perdre la transition.
export async function updatePaymentWithRegistration(svc, before, paymentPatch, now) {
  if (['registered_at', 'created_date'].some(k => Object.prototype.hasOwnProperty.call(paymentPatch, k))) {
    throw new Error('Les dates du dossier ne sont pas modifiables');
  }
  const stamp = firstRegistrationPatch(before, paymentPatch, now);
  if (stamp.registered_at) {
    const result = await svc.entities.Inscription.updateMany({
      id: before.id,
      $or: [
        { registered_at: { $exists: false } },
        { registered_at: null },
        { registered_at: '' },
      ],
    }, { $set: { ...paymentPatch, ...stamp } });
    if (!result?.success || !Number.isInteger(result.updated)) throw new Error("Confirmation d'inscription non enregistrée");
    if (result.updated > 0) return;
    // Un autre événement a déjà daté la confirmation : sa date reste intacte.
  }
  await svc.entities.Inscription.update(before.id, paymentPatch);
}
