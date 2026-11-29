import React, { useState } from 'react';
import { Platform } from 'react-native';
import { ToyButton } from '../ui';
import { usePremium } from '../../lib/premium';
import { c } from '../../lib/i18n';
import { GoogleLogo, type GoogleButtonProps } from './GoogleBits';

export type { GoogleButtonProps } from './GoogleBits';

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');

let nativeModule: GoogleSignInModule | null | undefined;

/** The native module is missing in Expo Go, where importing the package throws. */
function loadNativeModule(): GoogleSignInModule | null {
  if (nativeModule === undefined) {
    try {
      nativeModule = require('@react-native-google-signin/google-signin') as GoogleSignInModule;
    } catch {
      nativeModule = null;
    }
  }
  return nativeModule;
}

/**
 * Whether the Google button shows: Android only (iOS needs its own OAuth client and URL scheme),
 * and only once the API advertises a client id in GET /app/config.
 */
export function useGoogleAvailable(): boolean {
  const { config } = usePremium();
  return Platform.OS === 'android' && !!config.googleClientId && loadNativeModule() !== null;
}

let configuredFor = '';

/** Opens Google's account picker. Resolves to an ID token, or null when the user backs out. */
async function pickGoogleAccount(webClientId: string): Promise<string | null> {
  const mod = loadNativeModule();
  if (!mod) throw new Error(c.google.failed);
  const { GoogleSignin, isErrorWithCode, statusCodes } = mod;
  if (configuredFor !== webClientId) {
    // The ID token's audience is the web client, which is what the API verifies against.
    GoogleSignin.configure({ webClientId });
    configuredFor = webClientId;
  }
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Show the account picker every time instead of silently reusing the last account.
    await GoogleSignin.signOut().catch(() => null);
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return null;
    if (!res.data.idToken) throw new Error('Google returned no ID token');
    return res.data.idToken;
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) return null;
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new Error(c.google.noPlayServices);
    }
    // DEVELOPER_ERROR (10) = this build's signing SHA-1 isn't on the Android OAuth client.
    console.warn('[google-signin]', e);
    throw new Error(c.google.failed);
  }
}

/** "Continue with Google" for Android. Renders nothing where Google sign-in isn't available. */
export function GoogleButton({ kind = 'continue', onCredential, onError, loading, disabled }: GoogleButtonProps) {
  const available = useGoogleAvailable();
  const { config } = usePremium();
  const [busy, setBusy] = useState(false);
  const clientId = config.googleClientId;
  if (!available || !clientId) return null;

  const press = async () => {
    setBusy(true);
    try {
      const credential = await pickGoogleAccount(clientId);
      if (credential) await onCredential(credential);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : c.google.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToyButton
      title={c.google[kind]}
      variant="secondary"
      lead={<GoogleLogo size={20} />}
      onPress={press}
      loading={busy || loading}
      disabled={disabled}
      full
    />
  );
}
