/* Checkout for rooseveltwashington.art — a Cloudflare Worker (free plan).
 *
 * The site is static. This Worker is the one small server piece: it holds the
 * Stripe key and opens Stripe's hosted checkout page for whatever is in the cart.
 * Stripe is the catalogue: a print is for sale online when an active Stripe
 * product exists whose name matches the print's title (or whose metadata "slug"
 * matches the print's slug in data/products.json). The price charged is the
 * product's default price in Stripe.
 *
 *   GET  /catalog   -> { items: { "<slug>": { name, amount, currency } } }
 *   POST /checkout  <- { items: [{ slug, quantity }] }   -> { url }
 *
 * Settings (Cloudflare dashboard > the Worker > Settings > Variables and Secrets):
 *   STRIPE_SECRET_KEY  secret. A restricted key with: Products read, Prices read,
 *                      Checkout Sessions write. Never put it in the repo.
 *   SITE_URL           https://rooseveltwashington.art
 *   SHIPPING_CENTS     flat shipping charge per order, in cents (1500 = $15).
 *                      Unset or 0 means no shipping charge.
 *   SHIPPING_RATE_ID   optional. A Stripe shipping rate id (shr_...) to use
 *                      instead of SHIPPING_CENTS.
 *   SHIP_TO            optional. Comma-separated country codes. Default "US".
 *   STRIPE_TEST_KEY    optional secret. A Stripe test-mode key. With it, opening the
 *                      site with ?test=1 sends checkout to Stripe test mode.
 */

const STRIPE = "https://api.stripe.com/v1";
const MAX_QTY = 10;
const MAX_LINES = 25;

export const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function siteOrigin(env) {
  return String(env.SITE_URL || "https://rooseveltwashington.art").replace(/\/+$/, "");
}

function allowedOrigins(env) {
  const site = siteOrigin(env);
  const list = [site, site.replace("://", "://www.")];
  if (env.EXTRA_ORIGINS) list.push(...String(env.EXTRA_ORIGINS).split(",").map((s) => s.trim()).filter(Boolean));
  return list;
}

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = { Vary: "Origin" };
  if (allowedOrigins(env).includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

async function stripe(env, method, path, params) {
  const init = { method, headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } };
  let url = STRIPE + path;
  if (params && method === "GET") url += "?" + params.toString();
  else if (params) {
    init.body = params.toString();
    init.headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data.error && data.error.message) || `Stripe answered ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Every active Stripe product that has a one-time default price, keyed by slug.
async function loadCatalog(env) {
  const items = {};
  let startingAfter = "";
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({ active: "true", limit: "100" });
    q.append("expand[]", "data.default_price");
    if (startingAfter) q.set("starting_after", startingAfter);
    const list = await stripe(env, "GET", "/products", q);
    for (const p of list.data || []) {
      const price = p.default_price;
      if (!price || typeof price !== "object" || !price.active) continue;
      if (price.type !== "one_time" || price.unit_amount == null) continue;
      const slug = slugify((p.metadata && p.metadata.slug) || p.name);
      if (!slug || items[slug]) continue;
      items[slug] = { name: p.name, amount: price.unit_amount, currency: price.currency, price_id: price.id };
    }
    if (!list.has_more || !list.data.length) break;
    startingAfter = list.data[list.data.length - 1].id;
  }
  return items;
}

async function catalog(env, headers) {
  const items = await loadCatalog(env);
  const pub = {};
  for (const [slug, it] of Object.entries(items)) pub[slug] = { name: it.name, amount: it.amount, currency: it.currency };
  return json({ items: pub }, 200, { ...headers, "Cache-Control": "public, max-age=60" });
}

async function checkout(request, env, headers, test) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "The cart could not be read." }, 400, headers); }
  const wanted = Array.isArray(body && body.items) ? body.items.slice(0, MAX_LINES) : [];
  const lines = new Map();
  for (const it of wanted) {
    const slug = slugify(it && it.slug);
    const qty = Math.floor(Number(it && it.quantity));
    if (!slug || !(qty >= 1)) continue;
    lines.set(slug, Math.min(MAX_QTY, (lines.get(slug) || 0) + qty));
  }
  if (!lines.size) return json({ error: "Your cart is empty." }, 400, headers);

  const items = await loadCatalog(env);
  const missing = [...lines.keys()].filter((slug) => !items[slug]);
  if (missing.length) return json({ error: "A print in your cart is no longer available.", unavailable: missing }, 409, headers);

  const site = siteOrigin(env);
  const p = new URLSearchParams();
  p.set("mode", "payment");
  p.set("success_url", `${site}/shop.html?order=thanks`);
  p.set("cancel_url", `${site}/shop.html?order=cancelled`);
  let i = 0;
  for (const [slug, qty] of lines) {
    if (test) {
      // Test mode has no products of its own: describe each line from the live catalogue.
      p.set(`line_items[${i}][price_data][currency]`, items[slug].currency);
      p.set(`line_items[${i}][price_data][unit_amount]`, String(items[slug].amount));
      p.set(`line_items[${i}][price_data][product_data][name]`, `${items[slug].name} (test)`);
    } else {
      p.set(`line_items[${i}][price]`, items[slug].price_id);
    }
    p.set(`line_items[${i}][quantity]`, String(qty));
    i++;
  }
  String(env.SHIP_TO || "US").split(",").map((c) => c.trim().toUpperCase()).filter(Boolean)
    .forEach((c, n) => p.set(`shipping_address_collection[allowed_countries][${n}]`, c));
  const shipCents = Math.round(Number(env.SHIPPING_CENTS));
  if (env.SHIPPING_RATE_ID) p.set("shipping_options[0][shipping_rate]", env.SHIPPING_RATE_ID);
  else if (shipCents > 0) {
    p.set("shipping_options[0][shipping_rate_data][type]", "fixed_amount");
    p.set("shipping_options[0][shipping_rate_data][display_name]", "Shipping within the United States");
    p.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]", String(shipCents));
    p.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]", "usd");
  }
  p.set("phone_number_collection[enabled]", "true");
  p.set("metadata[source]", "rooseveltwashington.art");

  const session = await stripe(test ? { STRIPE_SECRET_KEY: env.STRIPE_TEST_KEY } : env, "POST", "/checkout/sessions", p);
  return json({ url: session.url }, 200, headers);
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (!env.STRIPE_SECRET_KEY) return json({ error: "Checkout is not set up yet." }, 503, headers);
    try {
      if (request.method === "GET" && path.endsWith("/catalog")) return await catalog(env, headers);
      if (request.method === "POST" && path.endsWith("/checkout")) {
        // Browsers always send Origin on a cross-site POST; refuse anything that is not the site.
        if (!allowedOrigins(env).includes(request.headers.get("Origin") || "")) return json({ error: "Not allowed." }, 403, headers);
        // ?mode=test pays with Stripe's test cards through STRIPE_TEST_KEY. No real money moves.
        const test = new URL(request.url).searchParams.get("mode") === "test";
        if (test && !env.STRIPE_TEST_KEY) return json({ error: "Test mode is not set up." }, 503, headers);
        return await checkout(request, env, headers, test);
      }
      return json({ error: "Not found." }, 404, headers);
    } catch (err) {
      console.error("checkout worker:", err && err.message);
      return json({ error: "Checkout is not available right now. Please try again, or write to hello@rooseveltwashington.art." }, 502, headers);
    }
  },
};
