import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { usePremium } from '../../lib/premium';
import type { GoogleButtonProps } from './GoogleBits';

export type { GoogleButtonProps } from './GoogleBits';

/**
 * Web: Google Identity Services renders Google's own button (an iframe) and hands back an ID
 * token. GIS can't be started from a custom button, so this one looks like Google's, not a toy.
 */

interface GisApi {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
        ux_mode?: 'popup' | 'redirect';
        auto_select?: boolean;
        itp_support?: boolean;
      }): void;
      renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
    };
  };
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const TEXT = { continue: 'continue_with', signup: 'signup_with', confirm: 'continue_with' } as const;

function gis(): GisApi | undefined {
  return (window as unknown as { google?: GisApi }).google;
}

let gisLoading: Promise<GisApi> | null = null;

function loadGis(): Promise<GisApi> {
  const ready = gis();
  if (ready?.accounts?.id) return Promise.resolve(ready);
  gisLoading ??= new Promise<GisApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const api = gis();
      if (api?.accounts?.id) resolve(api);
      else reject(new Error('GIS missing'));
    };
    script.onerror = () => {
      gisLoading = null;
      reject(new Error('GIS failed to load'));
    };
    document.head.appendChild(script);
  });
  return gisLoading;
}

// GIS keeps one callback per page, so it's initialised once and forwards the token to the
// button mounted last (the one on the screen in front).
const receivers: ((credential: string) => void)[] = [];
let initialisedFor = '';

function initialise(api: GisApi, clientId: string) {
  if (initialisedFor === clientId) return;
  api.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) receivers[receivers.length - 1]?.(response.credential);
    },
    ux_mode: 'popup',
    auto_select: false,
    itp_support: true,
  });
  initialisedFor = clientId;
}

export function useGoogleAvailable(): boolean {
  const { config } = usePremium();
  return !!config.googleClientId;
}

export function GoogleButton({ kind = 'continue', onCredential, loading, disabled }: GoogleButtonProps) {
  const { config } = usePremium();
  const clientId = config.googleClientId;
  const host = useRef<View>(null);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  const handler = useRef(onCredential);
  handler.current = onCredential;

  useEffect(() => {
    if (!clientId) return;
    const receive = (credential: string) => void handler.current(credential);
    receivers.push(receive);
    return () => {
      const i = receivers.lastIndexOf(receive);
      if (i >= 0) receivers.splice(i, 1);
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId || width < 1) return;
    let cancelled = false;
    loadGis()
      .then((api) => {
        const el = host.current as unknown as HTMLElement | null;
        if (cancelled || !el) return;
        initialise(api, clientId);
        el.innerHTML = '';
        api.accounts.id.renderButton(el, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: TEXT[kind],
          logo_alignment: 'left',
          // GIS accepts 200–400 px.
          width: Math.max(200, Math.min(400, width)),
          // GIS knows Hebrew only by its legacy code; 'he' falls back to English.
          locale: 'iw',
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, width, kind]);

  if (!clientId || failed) return null;
  const off = !!(disabled || loading);
  return (
    <View
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={{ alignSelf: 'stretch', alignItems: 'center', minHeight: 44, opacity: off ? 0.5 : 1, pointerEvents: off ? 'none' : 'auto' }}
    >
      <View ref={host} />
    </View>
  );
}
