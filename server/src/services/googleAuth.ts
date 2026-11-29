import { OAuth2Client } from 'google-auth-library';

/**
 * "Sign in with Google" for parents.
 *
 * Env:
 *   GOOGLE_WEB_CLIENT_ID     OAuth client of type "Web application". The web app (Google Identity
 *                            Services) and Android (`webClientId`) both get ID tokens for it, and
 *                            GET /app/config hands it to the app. Unset = Google sign-in is off.
 *   GOOGLE_EXTRA_CLIENT_IDS  Optional, comma separated: more accepted audiences (e.g. an iOS client).
 */
export function googleWebClientId(): string | undefined {
  return process.env.GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
}

function audiences(): string[] {
  const extra = (process.env.GOOGLE_EXTRA_CLIENT_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const web = googleWebClientId();
  return web ? [web, ...extra] : extra;
}

export function isGoogleAuthConfigured(): boolean {
  return audiences().length > 0;
}

let client: OAuth2Client | null = null;

export interface GoogleIdentity {
  googleId: string;
  email: string;
  name: string;
}

/**
 * Verifies a Google ID token (signature, issuer, audience, expiry) and returns the account.
 * Returns null for anything that isn't a valid token for one of our clients with a verified email.
 */
export async function verifyGoogleIdToken(idToken: unknown): Promise<GoogleIdentity | null> {
  const aud = audiences();
  if (!aud.length || typeof idToken !== 'string' || idToken.length < 20 || idToken.length > 8192) {
    return null;
  }
  client ??= new OAuth2Client();
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: aud });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email || p.email_verified !== true) return null;
    const email = p.email.trim().toLowerCase();
    const name = (p.name || p.given_name || email.split('@')[0]).trim().slice(0, 40);
    return { googleId: p.sub, email, name };
  } catch {
    return null;
  }
}
