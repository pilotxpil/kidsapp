/**
 * OAuth access tokens for a Google service account (JWT bearer grant), cached per account and scope.
 * Used by Play Billing verification (services/playBilling.ts) and the off-site backup upload
 * (services/offsiteBackup.ts). Keys arrive as base64 of the service account JSON in an env var.
 */
import crypto from 'crypto';

export type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };

const cache = new Map<string, { token: string; exp: number }>();

/** Parses base64 service account JSON; logs and returns null when it is missing or malformed. */
export function parseServiceAccountB64(b64: string | undefined, envName: string): ServiceAccount | null {
  if (!b64) return null;
  try {
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8')) as ServiceAccount;
  } catch {
    console.error(`${envName} is not valid base64 JSON`);
    return null;
  }
}

export async function serviceAccountToken(acct: ServiceAccount, scope: string): Promise<string> {
  const key = `${acct.client_email} ${scope}`;
  const now = Math.floor(Date.now() / 1000);
  const hit = cache.get(key);
  if (hit && hit.exp - 60 > now) return hit.token;
  const tokenUri = acct.token_uri || 'https://oauth2.googleapis.com/token';
  const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: acct.client_email, scope, aud: tokenUri, iat: now, exp: now + 3600 }));
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(acct.private_key);
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cache.set(key, { token: json.access_token, exp: now + json.expires_in });
  return json.access_token;
}
