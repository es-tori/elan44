// Catalogue des emails envoyés automatiquement par Élan, éditables depuis
// Paramètres > Emails automatiques. Les modèles sont stockés dans l'entité
// EmailTemplate (clé technique = `key`). Les valeurs par défaut ci-dessous
// reprennent le contenu réellement envoyé par l'application lorsqu'aucun
// modèle personnalisé n'est enregistré.

export const SAMPLE_VARS = {
  first_name: 'Camille',
  last_name: 'Durand',
  reference: 'INS-2026-0042',
  email: 'camille.durand@example.com',
  link: 'https://elan-ofac.org/inscription/suivi?ref=INS-2026-0042',
  stage_code: 'BAFA-FG-26-01',
  stage_label: 'Formation générale BAFA',
  start_date: '12/01/2026',
  end_date: '19/01/2026',
  invoice_number: 'FA-2026-0007',
  paid_at: '21/11/2026',
  amount_total: '450,00 €',
  amount_paid: '450,00 €',
  payment_method: 'Carte bancaire',
  issuer_name: 'OFAC',
  issuer_contact: 'contact@elan-ofac.org',
  amount: '38,50 €',
  category: 'Transport',
  designation: 'Billets de train',
  ticket_date: '18/11/2026',
  file_name: 'justificatif-transport.pdf',
  comment: 'Le justificatif est illisible, merci de le redéposer.',
};

const DOSSIER_VARS = [
  'first_name', 'last_name', 'reference', 'email', 'link',
  'stage_code', 'stage_label', 'start_date', 'end_date',
];

const WRAP = (inner) => `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
${inner}
</div>`;

export const AUTO_EMAILS = [
  {
    key: 'relance',
    label: 'Relance de dossier incomplet',
    when: 'Automatique — 48 h après une inscription non finalisée, une seule fois par dossier.',
    variables: DOSSIER_VARS,
    defaultSubject: "Rappel : votre dossier d'inscription est incomplet",
    defaultHtml: WRAP(`  <h2 style="color:#b45309;">Rappel : votre dossier d'inscription est incomplet</h2>
  <p>Bonjour {{first_name}},</p>
  <p>Votre dossier d'inscription <strong>{{reference}}</strong> est toujours en attente de finalisation. Il semble que vous n'ayez pas terminé votre inscription.</p>
  <p>Pensez à compléter votre dossier dès que possible afin de ne pas perdre votre place.</p>
  <p style="margin:24px 0;"><a href="{{link}}" style="display:inline-block;background:#b45309;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Suivre mon dossier</a></p>
  <p style="font-size:13px;color:#64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
  <p style="margin-top:32px;font-size:13px;color:#94a3b8;">— L'équipe OFAC</p>`),
  },
  {
    key: 'validation',
    label: "Validation d'inscription",
    when: 'À la validation d\'un dossier par le bureau.',
    variables: DOSSIER_VARS,
    defaultSubject: 'Votre inscription est validée ✅',
    defaultHtml: WRAP(`  <h2 style="color:#15803d;">Votre inscription est validée</h2>
  <p>Bonjour {{first_name}},</p>
  <p>Votre dossier d'inscription <strong>{{reference}}</strong> a été validé par notre équipe. Bienvenue !</p>
  <p>Vous pouvez suivre l'état de votre dossier et vos paiements à tout moment.</p>
  <p style="margin:24px 0;"><a href="{{link}}" style="display:inline-block;background:#15803d;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Suivre mon dossier</a></p>
  <p style="font-size:13px;color:#64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
  <p style="margin-top:32px;font-size:13px;color:#94a3b8;">— L'équipe OFAC</p>`),
  },
  {
    key: 'convocation',
    label: 'Convocation au stage',
    when: 'À la convocation d\'un stagiaire depuis un dossier.',
    variables: DOSSIER_VARS,
    defaultSubject: 'Convocation au stage {{stage_code}}',
    defaultHtml: WRAP(`  <h2 style="color:#1e3a8a;">Convocation au stage {{stage_code}}</h2>
  <p>Bonjour {{first_name}},</p>
  <p>Vous êtes convoqué(e) au stage <strong>{{stage_label}}</strong> ({{stage_code}}).</p>
  <p><strong>Du :</strong> {{start_date}}<br /><strong>Au :</strong> {{end_date}}</p>
  <p>Merci de vous présenter à l'heure indiquée. Pensez à apporter vos documents et votre matériel.</p>
  <p style="margin:24px 0;"><a href="{{link}}" style="display:inline-block;background:#1e3a8a;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:600;">Voir mon dossier</a></p>
  <p style="font-size:13px;color:#64748b;">Si le bouton ne fonctionne pas, copiez-collez ce lien : {{link}}</p>
  <p style="margin-top:32px;font-size:13px;color:#94a3b8;">— L'équipe OFAC</p>`),
  },
  {
    key: 'facture',
    label: 'Facture acquittée',
    when: 'Automatique — dès qu\'un dossier est entièrement réglé (paiement en ligne ou encaissement au bureau). Le PDF reste joint automatiquement.',
    variables: [
      'first_name', 'last_name', 'reference', 'invoice_number', 'paid_at',
      'stage_code', 'stage_label', 'start_date', 'end_date',
      'amount_total', 'amount_paid', 'payment_method', 'issuer_name', 'issuer_contact',
    ],
    defaultSubject: 'Votre facture acquittée n° {{invoice_number}} — {{issuer_name}}',
    defaultHtml: `<div style="max-width:600px;margin:0 auto;font-family:'Inter',Arial,sans-serif;color:#0f172a;">
  <div style="background:#0f172a;color:#ffffff;padding:24px 32px;">
    <div style="font-size:18px;font-weight:700;letter-spacing:0.02em;">{{issuer_name}}</div>
    <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">{{issuer_contact}}</div>
  </div>
  <div style="padding:32px;">
    <h1 style="margin:0 0 6px;font-size:22px;line-height:1.25;">Votre facture acquittée</h1>
    <p style="margin:0 0 24px;color:#64748b;font-size:14px;">Bonjour {{first_name}}, votre paiement est enregistré. Vous trouverez votre facture en pièce jointe de cet e-mail.</p>
    <div style="border:1px solid #e5e7eb;border-radius:6px;background:#f8fafc;padding:16px 20px;margin-bottom:20px;">
      <div style="font-size:13px;color:#64748b;">Facture n° <strong style="color:#0f172a;">{{invoice_number}}</strong></div>
      <div style="font-size:13px;color:#64748b;margin-top:4px;">Acquittée le {{paid_at}}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;">
      <tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Stage</td><td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;">{{stage_code}} — {{stage_label}}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Dates</td><td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;">Du {{start_date}} au {{end_date}}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Moyen de paiement</td><td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;">{{payment_method}}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Montant total</td><td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;">{{amount_total}}</td></tr>
      <tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Montant réglé</td><td style="padding:8px 0;text-align:right;color:#0f172a;font-size:14px;font-weight:700;">{{amount_paid}}</td></tr>
    </table>
    <div style="margin-top:24px;padding:12px 16px;border-left:3px solid #15803d;background:#f8fafc;color:#15803d;font-size:14px;font-weight:600;">Facture acquittée — aucun montant restant dû.</div>
    <p style="margin:24px 0 0;font-size:13px;color:#64748b;">Une question sur ce document ? Répondez simplement à cet e-mail.</p>
  </div>
  <div style="padding:20px 32px;border-top:1px solid #e5e7eb;color:#64748b;font-size:12px;">{{issuer_name}} — dossier {{reference}}</div>
</div>`,
  },
  {
    key: 'frais_attribue',
    label: 'Frais attribué à un formateur',
    when: 'Automatique — quand un permanent enregistre un frais au nom d\'un membre de l\'équipe du stage.',
    variables: ['first_name', 'last_name', 'stage_code', 'stage_label', 'amount', 'category', 'designation', 'file_name', 'link'],
    defaultSubject: 'Frais attribué — {{stage_code}}',
    defaultHtml: WRAP(`  <h2 style="color:#b45309;">Un frais vous a été attribué</h2>
  <p>Bonjour {{first_name}},</p>
  <p>Un frais a été enregistré en votre nom sur le stage <strong>{{stage_label}}</strong> ({{stage_code}}).</p>
  <p style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;">{{category}} · {{designation}} · <strong>{{amount}}</strong><br />Justificatif joint : {{file_name}}</p>
  <p style="margin:24px 0;"><a href="{{link}}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Consulter le frais</a></p>
  <p style="font-size:13px;color:#64748b;">— L'équipe OFAC</p>`),
  },
  {
    key: 'frais_refuse',
    label: 'Frais refusé',
    when: 'Automatique — quand un permanent refuse un frais ou demande un nouveau justificatif.',
    variables: ['first_name', 'last_name', 'stage_code', 'stage_label', 'amount', 'category', 'designation', 'ticket_date', 'comment', 'link'],
    defaultSubject: 'Frais refusé — {{stage_code}}',
    defaultHtml: WRAP(`  <h2 style="color:#b91c1c;">Frais refusé</h2>
  <p>Bonjour {{first_name}},</p>
  <p>Un frais de votre espace a été refusé sur le stage <strong>{{stage_label}}</strong> ({{stage_code}}).</p>
  <p style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:6px;padding:12px;">{{category}} · {{designation}} · {{amount}} · {{ticket_date}}<br /><strong>Motif du refus :</strong> {{comment}}</p>
  <p>Vous pouvez déposer un nouveau justificatif depuis votre espace : le frais repassera alors en vérification, sans perdre l'ancien fichier ni l'historique.</p>
  <p style="margin:24px 0;"><a href="{{link}}" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Ouvrir mon espace frais</a></p>
  <p style="font-size:13px;color:#64748b;">— L'équipe OFAC</p>`),
  },
];

export const AUTO_EMAIL_KEYS = AUTO_EMAILS.map((e) => e.key);

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);

// Rendu d'aperçu : variables remplacées par des valeurs d'exemple.
export function renderPreview(html) {
  return (html || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (SAMPLE_VARS[k] == null ? '' : esc(SAMPLE_VARS[k])));
}