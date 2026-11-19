// Shared helper to send an email via the Gmail connector (SHARED mode).
// Sends from the builder's connected Gmail account. Requires the gmail.send scope.
// Builds a proper RFC 2822 MIME message (RFC 2047 encoded subject, base64 body),
// with optional base64 attachments (multipart/mixed).

export async function sendGmail(base44, { to, subject, html, attachments = [] }) {
  const { accessToken } = await base44.asServiceRole.connectors.getConnection('gmail');

  const utf8ToBase64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  };
  const toBase64Url = (str) =>
    utf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const wrap = (b64) => b64.replace(/(.{76})/g, '$1\r\n');

  const subjectEncoded = `=?UTF-8?B?${utf8ToBase64(subject)}?=`;
  const bodyB64 = wrap(utf8ToBase64(html));

  const headers = [
    `To: ${to}`,
    `Subject: ${subjectEncoded}`,
    `MIME-Version: 1.0`,
  ];

  let mime;
  if (!attachments.length) {
    mime = [
      ...headers,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      bodyB64,
    ].join('\r\n');
  } else {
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
    mime = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      ``,
      parts.join('\r\n'),
    ].join('\r\n');
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: toBase64Url(mime) }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${err}`);
  }
  return res.json();
}