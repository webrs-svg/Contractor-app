import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET,
  DEFAULT_SENDER_EMAIL,
} from '../config';

/**
 * Custom error thrown when a user signs in with an account
 * other than the expected designated sender account.
 */
export class WrongAccountError extends Error {
  public readonly actualEmail: string;
  public readonly expectedEmail: string;

  constructor(actualEmail: string, expectedEmail: string) {
    super(
      `Signed in as ${actualEmail}, but expected ${expectedEmail}. Please switch or sign in with ${expectedEmail}.`
    );
    this.name = 'WrongAccountError';
    this.actualEmail = actualEmail;
    this.expectedEmail = expectedEmail;
  }
}

export interface StoredGmailAuth {
  refreshToken?: string;
  accessToken?: string;
  expiresAt?: number; // Unix timestamp in ms
  email?: string;
  updatedAt?: number;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number; // Unix timestamp in ms
}

let memoryTokenCache: CachedToken | null = null;

/**
 * Retrieves the currently cached unexpired access token, if any.
 */
export function getCachedToken(): string | null {
  if (memoryTokenCache && Date.now() < memoryTokenCache.expiresAt) {
    return memoryTokenCache.accessToken;
  }
  memoryTokenCache = null;
  return null;
}

/**
 * Clears the in-memory token cache.
 */
export function clearTokenCache(): void {
  memoryTokenCache = null;
}

/**
 * Sets the token in memory cache with an expiry timestamp.
 */
export function setCachedToken(accessToken: string, expiresInSeconds: number): number {
  // Subtract a 60-second safety margin
  const safeDurationMs = Math.max((expiresInSeconds - 60) * 1000, 10000);
  const expiresAt = Date.now() + safeDurationMs;
  memoryTokenCache = {
    accessToken,
    expiresAt,
  };
  return expiresAt;
}

/**
 * Reads the shared Gmail OAuth credentials stored in Firestore (`config/gmailAuth`).
 */
export async function getStoredGmailAuth(): Promise<StoredGmailAuth | null> {
  try {
    const ref = doc(db, 'config', 'gmailAuth');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return snap.data() as StoredGmailAuth;
  } catch (err) {
    console.warn('Could not read stored Gmail auth from Firestore:', err);
    return null;
  }
}

/**
 * Saves shared Gmail OAuth credentials to Firestore (`config/gmailAuth`) so all approved
 * devices can send emails silently without requiring a login popup.
 */
export async function saveStoredGmailAuth(authData: Partial<StoredGmailAuth>): Promise<void> {
  try {
    const ref = doc(db, 'config', 'gmailAuth');
    const cleanData: Record<string, any> = { updatedAt: Date.now() };
    for (const [k, v] of Object.entries(authData)) {
      if (v !== undefined) {
        cleanData[k] = v;
      }
    }
    await setDoc(ref, cleanData, { merge: true });
  } catch (err) {
    console.warn('Could not save Gmail auth to Firestore:', err);
  }
}

/**
 * Exchanges a stored OAuth refresh_token for a fresh access_token via Google's token endpoint.
 */
async function refreshAccessTokenWithRefreshToken(
  refreshToken: string
): Promise<{ accessToken: string; expiresIn: number }> {
  const body = new URLSearchParams({
    client_id: GOOGLE_OAUTH_CLIENT_ID,
    client_secret: GOOGLE_OAUTH_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    let errDetail = '';
    try {
      const errJson = await response.json();
      errDetail = errJson.error_description || errJson.error || '';
    } catch {
      // ignore
    }
    throw new Error(
      `Failed to refresh Gmail token (${response.status})${errDetail ? `: ${errDetail}` : ''}`
    );
  }

  const data = (await response.json()) as {
    access_token: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error('Token refresh response did not include an access_token.');
  }

  return {
    accessToken: data.access_token,
    expiresIn: Number(data.expires_in) || 3600,
  };
}

let gisScriptPromise: Promise<void> | null = null;

/**
 * Dynamically injects <script src="https://accounts.google.com/gsi/client" async defer></script>
 * if window.google?.accounts?.oauth2 is not yet loaded.
 */
export function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (gisScriptPromise) {
    return gisScriptPromise;
  }

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existingScript.addEventListener('load', () => resolve());
      existingScript.addEventListener('error', () => {
        gisScriptPromise = null;
        reject(new Error('Failed to load Google Identity Services script'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Failed to load Google Identity Services script'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

export interface RequestGmailTokenOptions {
  /**
   * When true, opens a Google OAuth popup if no valid token or refresh token is available in Firestore.
   * When false (e.g. background auto-send on a field device), never opens a popup and throws if not configured.
   */
  interactive?: boolean;
  /**
   * When true (used in Settings "Authorize / Connect Gmail"), forces the offline authorization code
   * flow so a permanent refresh_token is saved in Firestore.
   */
  forceConsent?: boolean;
}

/**
 * Requests an OAuth access token with Gmail send and userinfo scopes.
 * 1. Checks in-memory cache first.
 * 2. Checks Firestore `config/gmailAuth` for an unexpired accessToken, or uses the saved `refreshToken`
 *    to silently mint a new accessToken without any user interaction or popup.
 * 3. If no refresh token exists (or `forceConsent` is true) and `interactive` is not false,
 *    launches Google's offline Code Client popup to obtain and persist a permanent `refreshToken` in Firestore.
 */
export async function requestGmailToken(
  hintEmail: string = DEFAULT_SENDER_EMAIL,
  options: RequestGmailTokenOptions = {}
): Promise<string> {
  const { interactive = true, forceConsent = false } = options;

  // 1. Check in-memory cached token first (unless forcing new consent)
  if (!forceConsent) {
    const cached = getCachedToken();
    if (cached) {
      return cached;
    }

    // 2. Check shared Firestore auth (`config/gmailAuth`)
    const stored = await getStoredGmailAuth();
    if (stored) {
      // Use stored access token if still valid (with 60s buffer)
      if (
        stored.accessToken &&
        stored.expiresAt &&
        Date.now() < stored.expiresAt - 60000
      ) {
        memoryTokenCache = {
          accessToken: stored.accessToken,
          expiresAt: stored.expiresAt,
        };
        return stored.accessToken;
      }

      // Otherwise, if we have a stored refresh token, silently mint a fresh access token
      if (stored.refreshToken && GOOGLE_OAUTH_CLIENT_SECRET) {
        try {
          const refreshed = await refreshAccessTokenWithRefreshToken(stored.refreshToken);
          const expiresAt = setCachedToken(refreshed.accessToken, refreshed.expiresIn);
          await saveStoredGmailAuth({
            accessToken: refreshed.accessToken,
            expiresAt,
          });
          return refreshed.accessToken;
        } catch (refreshErr) {
          console.warn('Silent refresh token exchange failed:', refreshErr);
        }
      }
    }
  }

  // If non-interactive (e.g., field worker marking a shop done), do NOT pop up a Google login window
  if (!interactive) {
    throw new Error(
      `Gmail account (${hintEmail}) is not connected for background sending yet. Please have Lori click "Authorize / Connect Gmail" once under Settings.`
    );
  }

  // 3. Interactive authorization via Google Identity Services
  await loadGisScript();

  if (!window.google?.accounts?.oauth2) {
    throw new Error(
      'Google Identity Services client library is not available. Please check your internet connection.'
    );
  }

  const clientId: string = GOOGLE_OAUTH_CLIENT_ID;
  if (!clientId || clientId.trim() === '') {
    throw new Error(
      'Google OAuth Client ID is not configured. Please set GOOGLE_OAUTH_CLIENT_ID in src/config.ts.'
    );
  }

  // Use offline Code Client flow when Client Secret is configured so we get a permanent refresh_token
  if (GOOGLE_OAUTH_CLIENT_SECRET && window.google.accounts.oauth2.initCodeClient) {
    return new Promise<string>((resolve, reject) => {
      try {
        const codeClient = window.google.accounts.oauth2.initCodeClient({
          client_id: GOOGLE_OAUTH_CLIENT_ID,
          scope: 'openid email https://www.googleapis.com/auth/gmail.send',
          ux_mode: 'popup',
          login_hint: hintEmail,
          prompt: 'consent',
          select_account: true,
          callback: async (response: google.accounts.oauth2.CodeResponse) => {
            if (response.error) {
              reject(
                new Error(
                  `Google OAuth authorization error: ${response.error_description || response.error}`
                )
              );
              return;
            }
            if (!response.code) {
              reject(new Error('No authorization code received from Google OAuth.'));
              return;
            }

            try {
              const tokenBody = new URLSearchParams({
                code: response.code,
                client_id: GOOGLE_OAUTH_CLIENT_ID,
                client_secret: GOOGLE_OAUTH_CLIENT_SECRET,
                redirect_uri: 'postmessage',
                grant_type: 'authorization_code',
              });

              const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: tokenBody.toString(),
              });

              if (!tokenRes.ok) {
                let errMsg = '';
                try {
                  const errData = await tokenRes.json();
                  errMsg = errData.error_description || errData.error || '';
                } catch {
                  // ignore
                }
                throw new Error(
                  `Failed to exchange authorization code (${tokenRes.status})${errMsg ? `: ${errMsg}` : ''}`
                );
              }

              const tokenData = (await tokenRes.json()) as {
                access_token: string;
                expires_in?: number;
                refresh_token?: string;
              };

              if (!tokenData.access_token) {
                throw new Error('No access_token returned from Google token exchange.');
              }

              // Verify that the authorized account matches the designated sender email before saving
              const verified = await verifySenderAccount(tokenData.access_token, hintEmail);
              const expiresIn = Number(tokenData.expires_in) || 3600;
              const expiresAt = setCachedToken(tokenData.access_token, expiresIn);

              await saveStoredGmailAuth({
                accessToken: tokenData.access_token,
                expiresAt,
                email: verified.email,
                ...(tokenData.refresh_token ? { refreshToken: tokenData.refresh_token } : {}),
              });

              resolve(tokenData.access_token);
            } catch (exchangeErr) {
              reject(exchangeErr);
            }
          },
          error_callback: (nonOAuthError: unknown) => {
            const msg =
              (nonOAuthError as { message?: string })?.message ||
              'OAuth popup was closed or encountered an error.';
            reject(new Error(msg));
          },
        });

        codeClient.requestCode();
      } catch (err) {
        reject(err);
      }
    });
  }

  // Fallback to TokenClient if CodeClient is unavailable
  return new Promise<string>((resolve, reject) => {
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        scope: 'openid email https://www.googleapis.com/auth/gmail.send',
        login_hint: hintEmail,
        callback: async (response: google.accounts.oauth2.TokenResponse) => {
          if (response.error) {
            reject(
              new Error(
                `Google OAuth authorization error: ${response.error_description || response.error}`
              )
            );
            return;
          }
          if (!response.access_token) {
            reject(new Error('No access token received from Google OAuth.'));
            return;
          }

          const expiresIn = Number(response.expires_in) || 3600;
          const expiresAt = setCachedToken(response.access_token, expiresIn);
          await saveStoredGmailAuth({
            accessToken: response.access_token,
            expiresAt,
          });
          resolve(response.access_token);
        },
        error_callback: (nonOAuthError: unknown) => {
          const msg =
            (nonOAuthError as { message?: string })?.message ||
            'OAuth popup was closed or encountered an error.';
          reject(new Error(msg));
        },
      });

      tokenClient.requestAccessToken({
        prompt: '',
        login_hint: hintEmail,
      });
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Verifies that the signed-in account matches the expected sender email.
 * Calls https://www.googleapis.com/oauth2/v3/userinfo with Bearer token.
 * Throws WrongAccountError if emails do not match.
 */
export async function verifySenderAccount(
  token: string,
  expectedEmail: string = DEFAULT_SENDER_EMAIL
): Promise<{ email: string }> {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearTokenCache();
      throw new Error('Authentication session expired or token is invalid. Please sign in again.');
    }
    throw new Error(
      `Failed to verify user profile (${response.status}: ${response.statusText})`
    );
  }

  const data = (await response.json()) as { email?: string };
  if (!data.email) {
    throw new Error('User profile response did not contain an email address.');
  }

  if (data.email.toLowerCase() !== expectedEmail.toLowerCase()) {
    throw new WrongAccountError(data.email, expectedEmail);
  }

  return { email: data.email };
}

/**
 * Sends a raw MIME base64url email using the Gmail REST API:
 * POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send
 */
export async function sendRawEmail(
  token: string,
  rawMimeBase64Url: string
): Promise<{ id: string; threadId?: string }> {
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: rawMimeBase64Url }),
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearTokenCache();
      throw new Error(
        'Gmail authorization expired or invalid (401). Please re-authenticate and try again.'
      );
    }

    let detailMessage = '';
    try {
      const errJson = await response.json();
      if (errJson.error?.message) {
        detailMessage = `: ${errJson.error.message}`;
      }
    } catch {
      // Ignore JSON parse failure
    }

    if (response.status === 403) {
      throw new Error(
        `Gmail sending permission or quota error (403)${detailMessage}. Please ensure the Gmail send scope is granted and API quota is available.`
      );
    }

    throw new Error(`Gmail API error (${response.status} ${response.statusText})${detailMessage}`);
  }

  const data = (await response.json()) as { id: string; threadId?: string };
  return {
    id: data.id,
    threadId: data.threadId,
  };
}
