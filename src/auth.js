import { PublicClientApplication, InteractionRequiredAuthError } from '@azure/msal-browser';

// Only the app's own OneDrive folder. The app can't see any of your other files.
export const SCOPES = ['Files.ReadWrite.AppFolder'];

export async function createAuth(cfg) {
  const pca = new PublicClientApplication({
    auth: {
      clientId: cfg.clientId,
      authority: cfg.authority || 'https://login.microsoftonline.com/consumers',
      redirectUri: location.origin + location.pathname,
    },
    // Only sign-in tokens are kept in the browser, never financial data.
    cache: { cacheLocation: 'localStorage' },
  });
  await pca.initialize();
  const result = await pca.handleRedirectPromise();
  if (result?.account) pca.setActiveAccount(result.account);
  if (!pca.getActiveAccount()) {
    const all = pca.getAllAccounts();
    if (all.length) pca.setActiveAccount(all[0]);
  }

  return {
    account: () => pca.getActiveAccount(),
    signIn: () => pca.loginRedirect({ scopes: SCOPES, prompt: 'select_account' }),
    accounts: () => pca.getAllAccounts(),
    useAccount: (homeAccountId) => { const a = pca.getAllAccounts().find((x) => x.homeAccountId === homeAccountId); if (a) pca.setActiveAccount(a); return !!a; },
    signOut: () => pca.logoutRedirect({ account: pca.getActiveAccount() }),
    async getToken() {
      const account = pca.getActiveAccount();
      if (!account) { await pca.loginRedirect({ scopes: SCOPES }); throw new Error('Signing in…'); }
      try {
        return (await pca.acquireTokenSilent({ scopes: SCOPES, account })).accessToken;
      } catch (e) {
        if (e instanceof InteractionRequiredAuthError) {
          await pca.acquireTokenRedirect({ scopes: SCOPES, account });
          throw new Error('Signing in again…');
        }
        throw e;
      }
    },
  };
}
