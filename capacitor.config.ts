import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.valryde.operator',
  appName: 'Valryde Operator',
  webDir: 'dist/valryde-operator/browser',
  // Authentication and secure-storage bridge payloads may include sensitive tokens.
  loggingBehavior: 'none',
  plugins: { SystemBars: { style: "DEFAULT", initialViewportFitValueHint: "cover" }, SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false }, logLevel: 0 } },
  server: {
    hostname: 'localhost',
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
};

export default config;
