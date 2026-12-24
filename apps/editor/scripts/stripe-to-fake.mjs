// Chargé avant le serveur généré, pendant les essais : Stripe devient fake-stripe.mjs.
const real = globalThis.fetch;
globalThis.fetch = (url, options) => real(String(url).replace(/^https:\/\/api\.stripe\.com/, process.env.FAKE_STRIPE), options);
