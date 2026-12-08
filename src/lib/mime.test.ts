import { describe, it, expect } from 'vitest';
import {
  buildMimeMessage,
  toBase64Url,
  utf8ToBase64,
  wrapLines,
  MimeMessageOptions,
} from './mime';

describe('utf8ToBase64 & wrapLines', () => {
  it('encodes UTF-8 strings correctly', () => {
    const raw = 'Hello World! 🚀 Привет';
    const b64 = utf8ToBase64(raw);
    const decoded = Buffer.from(b64, 'base64').toString('utf-8');
    expect(decoded).toBe(raw);
  });

  it('wraps lines at 76 characters separated by CRLF', () => {
    const longString = 'A'.repeat(200);
    const wrapped = wrapLines(longString, 76);
    const lines = wrapped.split('\r\n');
    expect(lines.length).toBe(3);
    expect(lines[0].length).toBe(76);
    expect(lines[1].length).toBe(76);
    expect(lines[2].length).toBe(48);
  });
});

describe('toBase64Url', () => {
  it('converts ASCII strings to base64url', () => {
    const input = 'Hello World';
    const result = toBase64Url(input);
    expect(result).toBe(Buffer.from(input).toString('base64url'));
    expect(result).not.toContain('+');
    expect(result).not.toContain('/');
    expect(result).not.toContain('=');
  });

  it('converts UTF-8 Unicode strings to base64url properly', () => {
    const unicodeInput = 'Window Cleaning 🧼 & Suttons ⭐ 2026';
    const result = toBase64Url(unicodeInput);
    expect(result).toBe(Buffer.from(unicodeInput, 'utf-8').toString('base64url'));
    const decoded = Buffer.from(result, 'base64url').toString('utf-8');
    expect(decoded).toBe(unicodeInput);
  });

  it('converts existing standard base64 strings (+, /, =) to base64url', () => {
    const standardB64 = 'abc+def/ghi==';
    const result = toBase64Url(standardB64);
    expect(result).toBe('abc-def_ghi');
  });

  it('handles empty string', () => {
    expect(toBase64Url('')).toBe('');
  });
});

describe('buildMimeMessage', () => {
  it('builds a valid multipart/alternative email without attachments', () => {
    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      to: ['client@example.com'],
      subject: 'Invoice & Schedule',
      text: 'Hello, your window cleaning schedule is ready.',
      html: '<h1>Schedule Ready</h1><p>Your window cleaning schedule is ready.</p>',
    };

    const mime = buildMimeMessage(options);

    // Verify CRLF line endings
    expect(mime).toContain('\r\n');
    expect(mime.replace(/\r\n/g, '')).not.toContain('\n');

    // Headers
    expect(mime).toContain('From: sttnwndwcleaning@gmail.com\r\n');
    expect(mime).toContain('To: client@example.com\r\n');
    expect(mime).toContain('Subject: Invoice & Schedule\r\n');
    expect(mime).toContain('MIME-Version: 1.0\r\n');
    expect(mime).toMatch(/Date: [A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT/);
    expect(mime).toMatch(/Message-ID: <.+@gmail.com>/);
    expect(mime).toMatch(/Content-Type: multipart\/alternative; boundary="----=_Part_alt_[^"]+"/);

    // Body parts
    expect(mime).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(mime).toContain('Content-Type: text/html; charset=UTF-8');
    expect(mime).toContain('Content-Transfer-Encoding: base64');

    // Extract boundaries
    const boundaryMatch = mime.match(/boundary="([^"]+)"/);
    expect(boundaryMatch).not.toBeNull();
    const boundary = boundaryMatch![1];

    expect(mime).toContain(`--${boundary}\r\n`);
    expect(mime).toContain(`--${boundary}--\r\n`);

    // Verify decoded content
    const textBase64 = wrapLines(Buffer.from(options.text, 'utf-8').toString('base64'), 76);
    const htmlBase64 = wrapLines(Buffer.from(options.html, 'utf-8').toString('base64'), 76);
    expect(mime).toContain(textBase64);
    expect(mime).toContain(htmlBase64);
  });

  it('formats fromName, multiple recipients, and replyTo correctly', () => {
    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      fromName: 'Suttons Cleaning Team',
      to: ['client1@example.com', 'client2@example.com'],
      replyTo: 'support@suttonscleaning.com',
      subject: 'Monthly Update',
      text: 'Text body',
      html: '<p>HTML body</p>',
    };

    const mime = buildMimeMessage(options);

    expect(mime).toContain('From: Suttons Cleaning Team <sttnwndwcleaning@gmail.com>\r\n');
    expect(mime).toContain('To: client1@example.com, client2@example.com\r\n');
    expect(mime).toContain('Reply-To: support@suttonscleaning.com\r\n');
  });

  it('encodes non-ASCII subject with RFC 2047 (=?UTF-8?B?...?=)', () => {
    const unicodeSubject = 'Window Cleaning 🧼 Sutton’s — £45.00';
    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      to: ['client@example.com'],
      subject: unicodeSubject,
      text: 'Invoice attached',
      html: '<p>Invoice attached</p>',
    };

    const mime = buildMimeMessage(options);

    const encodedWordMatch = mime.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/);
    expect(encodedWordMatch).not.toBeNull();
    const base64Subject = encodedWordMatch![1];
    const decodedSubject = Buffer.from(base64Subject, 'base64').toString('utf-8');
    expect(decodedSubject).toBe(unicodeSubject);
  });

  it('encodes non-ASCII fromName with RFC 2047', () => {
    const unicodeName = 'Sutton’s Window Cleaning 🌟';
    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      fromName: unicodeName,
      to: ['client@example.com'],
      subject: 'Hello',
      text: 'Text',
      html: '<p>Text</p>',
    };

    const mime = buildMimeMessage(options);

    expect(mime).toMatch(/From: =\?UTF-8\?B\?[^?]+\?= <sttnwndwcleaning@gmail.com>/);
    const match = mime.match(/From: =\?UTF-8\?B\?([^?]+)\?=/);
    expect(match).not.toBeNull();
    const decodedName = Buffer.from(match![1], 'base64').toString('utf-8');
    expect(decodedName).toBe(unicodeName);
  });

  it('builds a valid multipart/mixed email with attachments', () => {
    const attachmentContent = 'Sample binary/text content in base64: ' + 'B'.repeat(150);
    const attachmentBase64 = Buffer.from(attachmentContent, 'utf-8').toString('base64');

    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      fromName: 'Suttons Window Cleaning',
      to: ['client@example.com'],
      subject: 'Schedule with Spreadsheet Attachment',
      text: 'Please find attached your schedule file.',
      html: '<p>Please find attached your schedule file.</p>',
      attachments: [
        {
          filename: 'Suttons_Rounds_2026.xlsx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          base64: attachmentBase64,
        },
      ],
    };

    const mime = buildMimeMessage(options);

    // Root Content-Type must be multipart/mixed
    expect(mime).toMatch(/Content-Type: multipart\/mixed; boundary="----=_Part_mixed_[^"]+"/);

    // First part must be multipart/alternative
    expect(mime).toMatch(/Content-Type: multipart\/alternative; boundary="----=_Part_alt_[^"]+"/);

    // Attachment headers
    expect(mime).toContain(
      'Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; name="Suttons_Rounds_2026.xlsx"'
    );
    expect(mime).toContain(
      'Content-Disposition: attachment; filename="Suttons_Rounds_2026.xlsx"'
    );
    expect(mime).toContain('Content-Transfer-Encoding: base64');

    // Attachment payload wrapped at 76 chars
    const wrappedAtt = wrapLines(attachmentBase64, 76);
    expect(mime).toContain(wrappedAtt);

    // Full conversion to base64url for Gmail API
    const base64UrlEmail = toBase64Url(mime);
    expect(base64UrlEmail).not.toContain('+');
    expect(base64UrlEmail).not.toContain('/');
    expect(base64UrlEmail).not.toContain('=');

    // Verify it decodes back to the exact MIME message
    const decodedMime = Buffer.from(base64UrlEmail, 'base64url').toString('utf-8');
    expect(decodedMime).toBe(mime);
  });

  it('handles multiple attachments', () => {
    const options: MimeMessageOptions = {
      from: 'sttnwndwcleaning@gmail.com',
      to: ['client@example.com'],
      subject: 'Multiple Attachments',
      text: 'Two files attached',
      html: '<p>Two files attached</p>',
      attachments: [
        {
          filename: 'file1.txt',
          mimeType: 'text/plain',
          base64: Buffer.from('file1 content').toString('base64'),
        },
        {
          filename: 'file2.pdf',
          mimeType: 'application/pdf',
          base64: Buffer.from('file2 PDF simulated content').toString('base64'),
        },
      ],
    };

    const mime = buildMimeMessage(options);
    expect(mime).toContain('filename="file1.txt"');
    expect(mime).toContain('filename="file2.pdf"');
    expect(mime).toContain('Content-Type: text/plain; name="file1.txt"');
    expect(mime).toContain('Content-Type: application/pdf; name="file2.pdf"');
  });
});
