export interface MimeAttachment {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface MimeMessageOptions {
  from: string;
  fromName?: string;
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MimeAttachment[];
}

/**
 * Encodes a UTF-8 string into standard base64.
 * Works reliably in both Node.js and browser environments.
 */
export function utf8ToBase64(str: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf-8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * Splits base64 string into lines of maxLen characters separated by CRLF (\r\n).
 */
export function wrapLines(str: string, maxLen = 76): string {
  const clean = str.replace(/[\r\n\s]+/g, '');
  if (!clean) return '';
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += maxLen) {
    lines.push(clean.substring(i, i + maxLen));
  }
  return lines.join('\r\n');
}

/**
 * Converts standard base64/binary to base64url format for Gmail API (+ -> -, / -> _, trim =).
 * Properly supports UTF-8 encoding.
 */
export function toBase64Url(str: string): string {
  const stripped = str.replace(/[\r\n\s]+/g, '');
  // If the input is already a valid standard base64 string with +, /, or =
  if (
    /^[A-Za-z0-9+/]+={1,2}$/.test(stripped) ||
    (stripped.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+$/.test(stripped) &&
      (stripped.includes('+') || stripped.includes('/')))
  ) {
    return stripped.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // Otherwise treat as raw UTF-8 string and encode to base64url
  const base64 = utf8ToBase64(str);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * RFC 2047 encoded-word format for headers: =?UTF-8?B?...?=
 */
function encodeHeaderValue(value: string): string {
  if (/[^\x00-\x7F]/.test(value)) {
    return `=?UTF-8?B?${utf8ToBase64(value)}?=`;
  }
  return value;
}

/**
 * Constructs a valid RFC 2822 multipart email message.
 */
export function buildMimeMessage(options: MimeMessageOptions): string {
  const headers: string[] = [];

  // From header
  if (options.fromName && options.fromName.trim()) {
    const encodedName = encodeHeaderValue(options.fromName.trim());
    headers.push(`From: ${encodedName} <${options.from.trim()}>`);
  } else {
    headers.push(`From: ${options.from.trim()}`);
  }

  // To header
  headers.push(`To: ${options.to.map((addr) => addr.trim()).join(', ')}`);

  // Reply-To header
  if (options.replyTo && options.replyTo.trim()) {
    headers.push(`Reply-To: ${options.replyTo.trim()}`);
  }

  // Subject header (RFC 2047 if non-ASCII)
  const cleanSubject = (options.subject || '').replace(/[\r\n]+/g, ' ');
  headers.push(`Subject: ${encodeHeaderValue(cleanSubject)}`);

  // Date header (RFC 2822 formatted)
  headers.push(`Date: ${new Date().toUTCString()}`);

  // Message-ID header
  const rand = Math.random().toString(36).substring(2, 10);
  const uniqueId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}.${rand}`;
  headers.push(`Message-ID: <${uniqueId}@gmail.com>`);

  // MIME-Version header
  headers.push('MIME-Version: 1.0');

  const hasAttachments = Boolean(options.attachments && options.attachments.length > 0);
  const altBoundary = `----=_Part_alt_${Date.now()}_${Math.random().toString(36).substring(2)}`;

  // Build multipart/alternative section (text & html)
  const plainBase64 = wrapLines(utf8ToBase64(options.text || ''));
  const htmlBase64 = wrapLines(utf8ToBase64(options.html || ''));

  const altBodyLines = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    plainBase64,
    `--${altBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    htmlBase64,
    `--${altBoundary}--`,
  ];
  const altBody = altBodyLines.join('\r\n');

  if (hasAttachments) {
    const mixedBoundary = `----=_Part_mixed_${Date.now()}_${Math.random().toString(36).substring(2)}`;
    headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);

    const mixedBodyLines: string[] = [
      `--${mixedBoundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      altBody,
    ];

    for (const att of options.attachments || []) {
      const attBase64 = wrapLines(att.base64);
      mixedBodyLines.push(`--${mixedBoundary}`);
      mixedBodyLines.push(`Content-Type: ${att.mimeType}; name="${att.filename.replace(/"/g, '')}"`);
      mixedBodyLines.push(
        `Content-Disposition: attachment; filename="${att.filename.replace(/"/g, '')}"`
      );
      mixedBodyLines.push('Content-Transfer-Encoding: base64');
      mixedBodyLines.push('');
      mixedBodyLines.push(attBase64);
    }

    mixedBodyLines.push(`--${mixedBoundary}--`);
    mixedBodyLines.push('');

    return `${headers.join('\r\n')}\r\n\r\n${mixedBodyLines.join('\r\n')}`;
  } else {
    headers.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`);
    return `${headers.join('\r\n')}\r\n\r\n${altBody}\r\n`;
  }
}
