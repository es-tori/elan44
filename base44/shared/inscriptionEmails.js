// Shared email templates for inscription lifecycle emails (sent via Gmail).

export const RELANCE_SUBJECT = "Rappel : votre dossier d'inscription est incomplet";
export const VALIDATION_SUBJECT = "Votre inscription est validée";

export function buildRelanceHtml(ins, origin) {
  const link = `${origin}/inscription/suivi`;
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #b45309;">Rappel : votre dossier d'inscription est incomplet</h2>
      <p>Bonjour ${ins.first_name || ''},</p>
      <p>Votre dossier d'inscription <strong>${ins.reference || ''}</strong> est toujours en attente de finalisation. Il semble que vous n'ayez pas terminé votre inscription.</p>
      <p>Pensez à compléter votre dossier dès que possible afin de ne pas perdre votre place.</p>
      <p style="margin: 24px 0;">
        <a href="${link}" style="display: inline-block; background: #b45309; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Suivre mon dossier</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : ${link}</p>
      <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
    </div>
  `;
}

export function buildValidationHtml(ins, origin) {
  const link = `${origin}/inscription/suivi`;
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #15803d;">Votre inscription est validée</h2>
      <p>Bonjour ${ins.first_name || ''},</p>
      <p>Votre dossier d'inscription <strong>${ins.reference || ''}</strong> a été validé par notre équipe. Bienvenue !</p>
      <p>Vous pouvez suivre l'état de votre dossier et vos paiements à tout moment.</p>
      <p style="margin: 24px 0;">
        <a href="${link}" style="display: inline-block; background: #15803d; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Suivre mon dossier</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : ${link}</p>
      <p style="margin-top: 32px; font-size: 13px; color: #94a3b8;">— L'équipe OFAC</p>
    </div>
  `;
}