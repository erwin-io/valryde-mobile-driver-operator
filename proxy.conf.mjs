// Local Ionic/Angular development uses the hosted VALRYDE API by default.
// Set VALRYDE_API_URL explicitly for a local or isolated full-stack API.
export default {
  '/api': {
    target: process.env.VALRYDE_API_URL?.trim() || 'https://valryde-api.vercel.app',
    secure: true,
    changeOrigin: true,
    logLevel: 'warn',
  },
};
