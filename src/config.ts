// Google OAuth Client ID and Email Config
// Set VITE_GOOGLE_OAUTH_CLIENT_ID and VITE_GOOGLE_OAUTH_CLIENT_SECRET in .env.local (or Antigravity Remote Agents Environment Variables)
export const GOOGLE_OAUTH_CLIENT_ID = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID ?? '';

// Google OAuth Client Secret used to exchange and refresh offline tokens stored in Firestore
export const GOOGLE_OAUTH_CLIENT_SECRET = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_SECRET ?? '';

// The designated sending email account (sttnwndwcleaning@gmail.com)
export const DEFAULT_SENDER_EMAIL = 'sttnwndwcleaning@gmail.com';
