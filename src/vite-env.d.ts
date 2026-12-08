/// <reference types="vite/client" />
declare module '*.css';

declare namespace google {
  namespace accounts {
    namespace oauth2 {
      interface TokenResponse {
        access_token: string;
        expires_in: number;
        scope: string;
        token_type: string;
        error?: string;
        error_description?: string;
        error_uri?: string;
      }

      interface TokenClientConfig {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (nonOAuthError: any) => void;
        prompt?: string;
        login_hint?: string;
      }

      interface TokenClient {
        requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string }) => void;
      }

      interface CodeResponse {
        code: string;
        scope: string;
        state?: string;
        error?: string;
        error_description?: string;
        error_uri?: string;
      }

      interface CodeClientConfig {
        client_id: string;
        scope: string;
        ux_mode?: 'popup' | 'redirect';
        redirect_uri?: string;
        login_hint?: string;
        prompt?: string;
        select_account?: boolean;
        callback: (response: CodeResponse) => void;
        error_callback?: (nonOAuthError: any) => void;
      }

      interface CodeClient {
        requestCode: () => void;
      }

      function initTokenClient(config: TokenClientConfig): TokenClient;
      function initCodeClient(config: CodeClientConfig): CodeClient;
    }
  }
}
