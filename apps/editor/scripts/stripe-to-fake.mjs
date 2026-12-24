// Chargé avant le serveur généré, pendant les essais : Stripe, Brevo et Resend deviennent fake-stripe.mjs.
const real = globalThis.fetch;
const FAKES = [["https://api.stripe.com", ""], ["https://api.brevo.com/v3/smtp/email", "/mail?by=brevo"], ["https://api.resend.com/emails", "/mail?by=resend"]];
globalThis.fetch = (url, options) => {
  const fake = FAKES.find(([from]) => String(url).startsWith(from));
  return real(fake ? process.env.FAKE_STRIPE + fake[1] + String(url).slice(fake[0].length) : url, options);
};
