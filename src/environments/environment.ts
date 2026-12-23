export const environment = {
  googleSignIn: { webClientId: '', iosClientId: '' },
  production: false,
  apiBaseUrl: '/api',
  trackingPreviewWsTrustedOrigin: undefined as string | undefined,
  trackingPreviewWsEndpoint: undefined as string | undefined,
  enableFoundationPreview: true,
} as const;
