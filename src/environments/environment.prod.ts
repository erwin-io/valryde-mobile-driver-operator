export const environment = {
  googleSignIn: { webClientId: '', iosClientId: '' },
  production: true,
  apiBaseUrl: 'https://valryde-api.vercel.app/api',
  trackingPreviewWsTrustedOrigin: 'wss://valryde-services-valryde-websocket.vercel.app',
  trackingPreviewWsEndpoint: 'wss://valryde-services-valryde-websocket.vercel.app/api/ws',
  enableFoundationPreview: false,
} as const;
