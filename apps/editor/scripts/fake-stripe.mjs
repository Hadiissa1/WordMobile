// Un faux Stripe pour les essais : les pages de paiement, leur état et les avis
// signés. Et un faux service d'e-mails : ce qu'il reçoit se lit dans `mails`, ou à l'adresse /mails. Le serveur généré garde le vrai SDK ; stripe-to-fake.mjs détourne ses appels.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

export const KEYS = { STRIPE_SECRET_KEY: "sk_test_faux", STRIPE_WEBHOOK_SECRET: "whsec_faux", EMAIL_SERVICE: "brevo", EMAIL_KEY: "cle_faux", EMAIL_FROM: "Ma boutique <bonjour@exemple.com>" };

export async function fakeStripe() {
  const sessions = new Map();
  const byKey = new Map();
  const mails = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const { pathname, searchParams } = new URL(req.url, "http://x");
    const json = (status, data) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    const page = /^\/pay\/(\w+)$/.exec(pathname);
    if (page) {
      const s = sessions.get(page[1]);
      const next = searchParams.get("do");
      if (next === "pay") Object.assign(s, { status: "complete", payment_status: "paid" });
      if (next) return res.writeHead(303, { Location: next === "pay" ? s.success_url : s.cancel_url }).end();
      return res.writeHead(200, { "Content-Type": "text/html" }).end(`<p>${s.amount_total} ${s.currency}</p><a href="?do=pay">Payer</a> <a href="?do=cancel">Annuler</a>`);
    }
    if (pathname === "/mails") return json(200, mails);
    if (pathname === "/mail") {
      const service = searchParams.get("by");
      if ((service === "brevo" ? req.headers["api-key"] : req.headers.authorization) !== (service === "brevo" ? KEYS.EMAIL_KEY : `Bearer ${KEYS.EMAIL_KEY}`)) return json(401, { message: "clé refusée" });
      mails.push(JSON.parse(body));
      return json(201, { messageId: String(mails.length) });
    }
    if (req.headers.authorization !== `Bearer ${KEYS.STRIPE_SECRET_KEY}`) return json(401, { error: { message: "clé refusée", type: "invalid_request_error" } });
    if (req.method === "GET") {
      const s = sessions.get(pathname.split("/").at(-1));
      return s ? json(200, s) : json(404, { error: { message: "inconnu", type: "invalid_request_error" } });
    }
    const key = req.headers["idempotency-key"];
    if (byKey.has(key)) return json(200, sessions.get(byKey.get(key)));
    const form = new URLSearchParams(body);
    let amount = 0;
    for (let i = 0; form.has(`line_items[${i}][quantity]`); i++) amount += Number(form.get(`line_items[${i}][quantity]`)) * Number(form.get(`line_items[${i}][price_data][unit_amount]`));
    const id = `cs_${sessions.size + 1}`;
    const session = {
      id, object: "checkout.session", status: "open", payment_status: "unpaid", amount_total: amount, currency: form.get("line_items[0][price_data][currency]"),
      metadata: { order_id: form.get("metadata[order_id]") }, success_url: form.get("success_url"), cancel_url: form.get("cancel_url"), url: `http://127.0.0.1:${server.address().port}/pay/${id}`,
    };
    sessions.set(id, session);
    byKey.set(key, id);
    json(200, session);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    sessions,
    mails,
    env: { FAKE_STRIPE: `http://127.0.0.1:${server.address().port}`, NODE_OPTIONS: `--import=${new URL("./stripe-to-fake.mjs", import.meta.url).href}` },
    /** La page de paiement d'une commande. */
    at: (url) => sessions.get(url.split("/").at(-1)),
    /** Un avis, comme Stripe l'envoie. */
    notify: (api, type, session, secret = KEYS.STRIPE_WEBHOOK_SECRET) => {
      const body = JSON.stringify({ id: "evt_1", object: "event", type, data: { object: session } });
      const t = Math.floor(Date.now() / 1000);
      const signature = `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
      return fetch(`${api}/payments/webhook`, { method: "POST", headers: { "Stripe-Signature": signature }, body }).then((r) => r.status);
    },
    close: () => server.close(),
  };
}
