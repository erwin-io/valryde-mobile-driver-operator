import { Capacitor } from '@capacitor/core';

const hostedNative = Capacitor.isNativePlatform();

export const environment = {
  googleSignIn: { webClientId: '', iosClientId: '' },
  production: true,
  apiBaseUrl: hostedNative ? 'https://valryde-api.vercel.app/api' : '/api',
  trackingPreviewWsTrustedOrigin: hostedNative ? 'wss://valryde-services-valryde-websocket.vercel.app' : undefined,
  trackingPreviewWsEndpoint: hostedNative ? 'wss://valryde-services-valryde-websocket.vercel.app/api/ws' : undefined,
  enableFoundationPreview: false,
} as const;
