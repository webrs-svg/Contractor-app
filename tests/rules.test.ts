import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Firestore Rules', () => {
  const rulesPath = path.resolve(__dirname, '../firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');

  it('rules file exists and is non-empty', () => {
    expect(rulesContent.length).toBeGreaterThan(0);
  });

  it('allows access for suttonswindowcleaning@gmail.com', () => {
    expect(rulesContent).toContain('request.auth.token.email == "suttonswindowcleaning@gmail.com"');
  });

  it('allows access for sttnwndwcleaning@gmail.com', () => {
    expect(rulesContent).toContain('request.auth.token.email == "sttnwndwcleaning@gmail.com"');
  });

  it('allows access for webertyrodrigues@outlook.com', () => {
    expect(rulesContent).toContain('request.auth.token.email == "webertyrodrigues@outlook.com"');
  });

  it('allows access for emails in config/settings allowedEmails', () => {
    expect(rulesContent).toContain('exists(/databases/$(database)/documents/config/settings)');
    expect(rulesContent).toContain('request.auth.token.email in get(/databases/$(database)/documents/config/settings).data.allowedEmails');
  });

  it('protects documents behind authentication check', () => {
    expect(rulesContent).toContain('request.auth != null');
    expect(rulesContent).toContain('allow read, write: if isApproved();');
  });

  it('does not contain an always-true bypass in isApproved', () => {
    expect(rulesContent).not.toMatch(/\btrue\s*\|\|/);
  });
});
