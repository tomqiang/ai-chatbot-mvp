# Google login for the app center

The launcher, every app and the changelog share a NextAuth session. Google verifies the email and the server checks it against `WEBSITE_LAB_ALLOWED_EMAILS` on sign-in and subsequent requests. Login uses the existing seven-day JWT session and needs no database. Only local development without a configured Google login permits previews without signing in.

## Local setup

1. Open https://console.cloud.google.com/auth/overview and select or create a project.
2. Configure the app branding and audience. For a personal Gmail account choose External; while in Testing, add each invited account as a test user. Request only basic OpenID, email and profile information.
3. Create an OAuth client with application type **Web application**. Add this exact authorized redirect URI:
   `http://localhost:3000/api/auth/callback/google`
4. Add the client ID and secret to the ignored `.env.local` file using the variable names in `.env.example`. Never commit credentials or paste secrets into chat.
5. Set `WEBSITE_LAB_ALLOWED_EMAILS` to the invited Google email addresses, separated by commas. Set `NEXTAUTH_URL=http://localhost:3000`. Generate `NEXTAUTH_SECRET` with `openssl rand -base64 32` if one is not already configured.
6. Restart the dev server and visit `/`. Sign in with an invited account and open several apps. Sign out in the launcher and visit `/apps/workout/history` directly. After signing in you should return to the history page. An uninvited account should see the invitation message.

## Vercel setup

Add the same environment variables in Vercel project settings, with a separate production session secret and `NEXTAUTH_URL` set to the actual HTTPS website origin. Add `https://YOUR_DOMAIN/api/auth/callback/google` to Google's authorized redirect URIs, replacing YOUR_DOMAIN with your actual domain. Redeploy for the variables and code to take effect. Each preview domain used for OAuth also needs its own matching configuration; localhost settings alone do not enable production login.

Removing an email from the allowlist and restarting/redeploying revokes access even for existing sessions. Never prefix these settings with NEXT_PUBLIC_. There is no built-in default allowed account.

## Scope

Middleware checks new routes by default. Anonymous page requests go to `/login` and app APIs return 401 JSON. Sign-in pages, NextAuth, framework files and install metadata must remain reachable. The nightly adventure job checks its own `CRON_SECRET`. The workout service worker caches only a blank offline form after login. Keep per-user authorization checks on data operations and server actions. Login does not clear local browser storage.

Google credentials are required to verify the complete live OAuth flow. Automated tests cover the allowlist and verified identity checks; local HTTP checks cover unauthenticated redirects.

## References

- User-provided guide (deprecated browser library): https://developers.google.com/identity/sign-in/web/sign-in
- Google OAuth provider: https://next-auth.js.org/providers/google
- Server session checks: https://next-auth.js.org/configuration/nextjs
