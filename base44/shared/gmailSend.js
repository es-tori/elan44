// Shared helper to send an email via the Gmail connector (SHARED mode).
// Builds a proper RFC 2822 MIME message (RFC 2047 encoded headers, base64 body),
// with optional base64 attachments (multipart/mixed).
//
// Every message goes out with the organisation's contact address as sender and
// reply-to, and is wrapped in the shared layout (logo + footer), so the reply
// lands in the same mailbox the email was sent from.

import { loadOrg, renderEmailLayout, contactEmailOf } from './emailLayout.js';

export async function sendGmail(base44, { to, subject, html, attachments = [], from, replyTo, layout = true, messageId }) {
  const svc = base44.asServiceRole;
  const { accessToken } = await svc.connectors.getConnection('gmail');

  const utf8ToBase64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  };
  const toBase64Url = (str) =>
    utf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const wrap = (b64) => b64.replace(/(.{76})/g, '$1\r\n');
  const encodeWord = (str) => `=?UTF-8?B?${utf8ToBase64(str)}?=`;

  const org = layout ? await loadOrg(svc) : null;
  const fromAddress = String(from || contactEmailOf(org)).trim();
  const replyAddress = String(replyTo || fromAddress).trim();
  const displayName = (org && org.display_name) || 'OFAC';
  const body = layout ? renderEmailLayout({ html, org }) : String(html || '');

  const subjectEncoded = encodeWord(subject);
  const bodyB64 = wrap(utf8ToBase64(body));

  const buildRaw = (withFrom) => {
    const headers = [];
    // L'en-tête From n'est accepté par Gmail que si l'adresse est une adresse
    // d'envoi autorisée sur la boîte connectée ; sinon on l'omet (voir plus bas).
    if (withFrom) headers.push(`From: ${encodeWord(displayName)} <${fromAddress}>`);
    headers.push(`Reply-To: ${encodeWord(displayName)} <${replyAddress}>`);
    headers.push(`To: ${to}`);
    if (messageId) headers.push(`Message-ID: ${messageId}`);
    headers.push(`Subject: ${subjectEncoded}`);
    headers.push(`MIME-Version: 1.0`);

    if (!attachments.length) {
      return [
        ...headers,
        `Content-Type: text/html; charset=UTF-8`,
        `Content-Transfer-Encoding: base64`,
        ``,
        bodyB64,
      ].join('\r\n');
    }

    const boundary = `elan_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const parts = [
      `--${boundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      bodyB64,
    ];
    for (const att of attachments) {
      parts.push(`--${boundary}`);
      parts.push(`Content-Type: ${att.contentType || 'application/octet-stream'}; name="${att.filename}"`);
      parts.push(`Content-Transfer-Encoding: base64`);
      parts.push(`Content-Disposition: attachment; filename="${att.filename}"`);
      parts.push(``);
      parts.push(wrap(att.base64));
    }
    parts.push(`--${boundary}--`);
    return [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      ``,
      parts.join('\r\n'),
    ].join('\r\n');
  };

  const post = (raw) => fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: toBase64Url(raw) }),
    ...(messageId ? { signal: AbortSignal.timeout(15000) } : {}),
  });

  // Convocations: one provider attempt only. No blind resend after an
  // uncertain response. Other existing email flows retain their behavior.
  if (messageId) {
    const invalid = typeof to !== 'string' || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to) || !/^<[-a-zA-Z0-9_.@]+>$/.test(messageId);
    if (invalid) { const e = new Error('Destinataire ou identifiant de message invalide'); e.safeToRetry = true; throw e; }
    let response;
    try { response = await post(buildRaw(false)); }
    catch { const e = new Error('Réponse Gmail incertaine : vérifier les messages envoyés avant toute reprise'); e.safeToRetry = false; throw e; }
    if (!response.ok) {
      const e = new Error('Gmail a refusé ou interrompu l’envoi (HTTP ' + response.status + ')');
      e.safeToRetry = [400,401,403,404,413,422,429].includes(response.status);
      e.providerStatus = response.status;
      throw e;
    }
    const data = await response.json().catch(() => null);
    if (!data?.id || typeof data.id !== 'string') { const e = new Error('Gmail n’a pas confirmé l’identifiant de l’envoi'); e.safeToRetry = false; throw e; }
    return data;
  }

  let res = await post(buildRaw(true));
  let errorText = '';
  if (!res.ok) {
    errorText = await res.text();
    // Adresse d'expédition non autorisée sur la boîte Gmail : le message part
    // quand même, avec le compte connecté comme expéditeur (réponse identique).
    console.warn(`[gmailSend] envoi depuis ${fromAddress} refusé (${res.status}), nouvel essai sans From: ${errorText}`);
    res = await post(buildRaw(false));
    if (!res.ok) errorText = await res.text();
  }

  if (!res.ok) {
    throw new Error(`Gmail send failed (${res.status}): ${errorText}`);
  }
  return res.json();
}