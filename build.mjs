// Builds the static site into dist/ from data/ and src/. Prints and their photos: see prints.mjs.
// Usage: node build.mjs            (also: npm run build)
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from "node:fs";
import { join, sep } from "node:path";
import { loadPrints, SIZE } from "./prints.mjs";

const ROOT = new URL(".", import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const site = JSON.parse(read("data/site.json"));
const partials = {
  head: read("src/partials/head.html"),
  header: read("src/partials/header.html"),
  footer: read("src/partials/footer.html"),
};
const pages = {
  home: read("src/pages/home.html"),
  shop: read("src/pages/shop.html"),
  print: read("src/pages/print.html"),
  about: read("src/pages/about.html"),
  contact: read("src/pages/contact.html"),
  privacy: read("src/pages/privacy.html"),
  terms: read("src/pages/terms.html"),
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const ld = (o) => JSON.stringify(o).replace(/</g, "\\u003c"); // safe inside a <script> tag
// Problems are printed in the build log. In GitHub Actions they also show on the run's own page.
const warn = (m) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${m.replace(/\s+/g, " ")}` : `WARNING ${m}`);
const words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

// {{key}}, {{obj.key}} and {{> partial}} substitution. Unknown keys become "".
function render(tpl, ctx) {
  tpl = tpl.replace(/\{\{>\s*(\w+)\s*\}\}/g, (_, name) => render(partials[name], ctx));
  return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
    const v = path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), ctx);
    return v == null ? "" : String(v);
  });
}

const SHARE_TITLE = "Roosevelt Washington. Every piece by his own hand.";
const SHARE_DESC = "Fine art by hand — prints and originals by the artist. rooseveltwashington.art";

function page({ file, template, title, description, canonical, ogImage, pageId, base, extra = {}, jsonld = "", shareTitle, shareDescription, ogSize }) {
  const ctx = {
    ...site,
    ...extra,
    base,
    page: pageId,
    title,
    description: esc(description),
    share_title: esc(shareTitle || SHARE_TITLE),
    share_description: esc(shareDescription || SHARE_DESC),
    canonical,
    og_image: ogImage,
    og_w: (ogSize || [1200, 630])[0],
    og_h: (ogSize || [1200, 630])[1],
    share_text: esc(`${SHARE_TITLE} https://${site.domain}/${canonical}`),
    robots: site.noindex ? '<meta name="robots" content="noindex">' : "",
    jsonld: jsonld ? `<script type="application/ld+json">${jsonld}</script>` : "",
    form_action: site.form_action || "#",
  };
  const html = render(partials.head, ctx) + render(template, ctx);
  const out = join(ROOT, "dist", file);
  mkdirSync(join(out, ".."), { recursive: true });
  writeFileSync(out, html);
  console.log("built", file);
}

const prints = await loadPrints(ROOT, warn);
// Nothing to show means something is badly wrong. Stop here, so the live site stays as it was.
if (!prints.length) throw new Error("No print could be read from data/prints.");

// Text is made safe for HTML once, here. `raw` keeps the plain words for the places that need them.
const money = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
const decorate = (p) => ({
  ...p,
  raw: p,
  title: esc(p.title), medium: esc(p.medium), alt: esc(p.alt), size: esc(p.size), paper: esc(p.paper),
  story: esc(p.story).replace(/\s*\n\s*/g, "<br>"),
  meta: [p.medium, p.year].filter(Boolean).map(esc).join(" · "),
  price_fmt: p.price ? money(p.price) : "",
  link_text: p.price ? "Buy print" : "See this work",
});
const P = prints.map(decorate);
const forSale = P.filter((p) => p.price);
// "$500" while every print costs the same, "From $400" once they differ.
const low = Math.min(...forSale.map((p) => p.price));
const high = Math.max(...forSale.map((p) => p.price));
const priceLine = !forSale.length ? "" : low === high ? money(low) : `From ${money(low)}`;
const priceDot = priceLine ? ` · ${priceLine}` : "";
const printUrl = (p, base = "") => `${base}prints/${p.slug}.html`;

// ---------- One compact card, used on Home and Shop ----------
function card(p, base = "") {
  return `
<article class="card" data-tags="${p.tags.join(" ")}" data-title="${p.title}" data-price="${p.price_fmt}" data-href="${printUrl(p, base)}"${p.price ? "" : ' data-link-text="See this work"'}>
  <a class="card-image" href="${printUrl(p, base)}"><div class="mat-sm"><img src="${base}${p.image}" alt="${p.alt}" loading="lazy"></div></a>
  <div class="card-caption">
    <span class="num">${p.number}</span>
    <a class="work-title" href="${printUrl(p, base)}">${p.title}</a>
    <span class="price">${p.price_fmt}</span>
    <span class="card-meta">${p.meta}</span>
    <a class="link-u" href="${printUrl(p, base)}">${p.link_text}</a>
  </div>
</article>`;
}

// ---------- Home ----------
// The prints with "Show on the Home page" switched on. If none are, the first few.
const chosen = P.filter((p) => p.home);
const release = chosen.length ? chosen : P.slice(0, site.home_release_count);
page({
  file: "index.html", template: pages.home, pageId: "home", base: "",
  title: `${site.name} — Fine Art by Hand | Black Family Portraits in Pastel, Oil and Charcoal`, description: "Roosevelt Washington is a self-taught American fine artist from East Oakland, shown at the de Young Museum, now working in Virginia. Original pastel, oil and charcoal works of Black family life, and signed prints.", canonical: "", ogImage: "images/share.jpg",
  extra: { release: release.map((p) => card(p)).join("\n"), release_count_words: `${words[release.length] || release.length} ${release.length === 1 ? "work" : "works"}`, price_dot: priceDot },
  jsonld: ld({ "@context": "https://schema.org", "@graph": [
    { "@type": "Person", "@id": `https://${site.domain}/#artist`, name: site.name, jobTitle: "Fine artist", description: "Self-taught American fine artist from East Oakland, California, shown at the de Young Open (de Young Museum, San Francisco). Works in pastel pencil, oil and charcoal. Known for portraits of Black family life: fathers with newborns, mothers, sisters and brothers.", url: `https://${site.domain}/`, image: `https://${site.domain}/images/studio.jpg`, sameAs: [site.instagram].filter(Boolean), homeLocation: { "@type": "Place", name: "Virginia, United States" }, birthPlace: { "@type": "Place", name: "East Oakland, California" }, knowsAbout: ["Pastel pencil drawing", "Oil painting", "Charcoal drawing", "Portraiture", "Black family life in art"] },
    { "@type": "WebSite", "@id": `https://${site.domain}/#website`, url: `https://${site.domain}/`, name: site.name, description: site.description, publisher: { "@id": `https://${site.domain}/#artist` }, inLanguage: "en" },
    { "@type": "ItemList", name: "Current release — signed prints", itemListElement: release.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `https://${site.domain}/prints/${p.slug}.html`, name: p.raw.title })) }
  ] }),
});

// ---------- Shop ----------
const shopCards = P.map((p) => card(p)).join("\n");
page({
  file: "shop.html", template: pages.shop, pageId: "shop", base: "",
  title: `Fine Art Prints — ${site.name}`, description: `Buy signed 16 × 20 inch fine art prints by Roosevelt Washington: Innocence, Father's Love, Provider, Sister's Love, Cool Breeze and more. Signed by hand.${priceLine ? ` ${priceLine} each.` : ""}`, canonical: "shop.html", ogImage: "images/share.jpg",
  extra: { products: shopCards, count: P.length, price_dot: priceDot },
});

// ---------- One page per print ----------
for (const p of P) {
  const details = (p.details || []).map((d) => `
<figure class="thumb">
  <div class="detail-frame"><img src="../${p.image}" alt="${p.title}, ${esc(String(d.caption).toLowerCase())}" style="object-position: ${esc(d.position)}; transform: scale(${Number(d.zoom) || 1}); transform-origin: ${esc(d.position)}"></div>
  <figcaption class="label label-stone">${esc(d.caption)}</figcaption>
</figure>`);
  const ctx = (p.context || []);
  const first = ctx[0] ? `
<figure class="thumb">
  <button type="button" class="zoom" data-zoom="../${ctx[0].image}" aria-label="View larger"><img src="../${ctx[0].image}" alt="${esc(ctx[0].alt)}"></button>
  <figcaption class="label label-stone">${esc(ctx[0].caption)}</figcaption>
</figure>` : "";
  const rest = ctx.slice(1);
  const contextRow = rest.length ? `
<section class="wrap section-sm rule-b stack" style="gap: 28px">
  <h2 class="label label-gold">The work in the world</h2>
  <div class="grid3">${rest.map((c) => `
<figure class="thumb">
  <button type="button" class="zoom" data-zoom="../${c.image}" aria-label="View larger"><img src="../${c.image}" alt="${esc(c.alt)}" loading="lazy"></button>
  <figcaption class="label label-stone">${esc(c.caption)}</figcaption>
</figure>`).join("")}</div>
</section>` : "";
  const more = P.filter((q) => q.slug !== p.slug).slice(0, 4).map((q) => `
<a class="stack" href="${q.slug}.html" style="gap: 14px">
  <div class="mat-sm"><img src="../${q.image}" alt="${q.title}" loading="lazy"></div>
  <span style="display: flex; justify-content: space-between; gap: 12px; font-size: 15px"><span>${q.number} · ${q.title}</span><span style="color: var(--stone)">${q.price_fmt}</span></span>
</a>`).join("\n");
  const { title, medium, year, story, price } = p.raw;
  const plain = story.replace(/\s+/g, " ");
  // Not for sale (no price): the page shows the work and invites a note. For sale: price, size, cart.
  const buy = p.price ? `
    <div class="row rule-t-strong" style="padding-top: 20px">
      <span class="label label-stone">Price</span>
      <span style="font-size: 32px; font-weight: 300">${p.price_fmt}</span>
    </div>
    <div class="stack" style="gap: 12px">
      <span class="label label-stone">Size</span>
      <div style="display: flex; flex-wrap: wrap; gap: 10px" role="group" aria-label="Print size">
        <button type="button" class="pill">${p.size}</button>
        <button type="button" class="pill" disabled>More sizes soon</button>
      </div>
    </div>
    <div class="row" style="gap: 16px; align-items: center">
      <label for="qty" class="label label-stone">Quantity</label>
      <input id="qty" class="qty" type="number" value="1" min="1" data-qty>
    </div>
    <button type="button" class="btn btn-block" style="min-height: 64px" data-add-to-cart>Add to cart</button>
    <dl class="spec">
      <div><dt>Edition</dt><dd>Open edition, signed by hand</dd></div>
      <div><dt>Made</dt><dd>Entirely by hand by the artist</dd></div>
      <div><dt>Paper</dt><dd>${p.paper}</dd></div>
    </dl>
    <p style="font-size: 14px; line-height: 1.6; color: var(--stone)">Interested in the original? <a href="../contact.html">Send a note.</a></p>` : `
    <a class="btn btn-block" style="min-height: 64px" href="../contact.html">Ask about this work</a>
    <dl class="spec">
      <div><dt>Made</dt><dd>Entirely by hand by the artist</dd></div>
    </dl>`;
  page({
    file: `prints/${p.slug}.html`, template: pages.print, pageId: "shop", base: "../",
    title: `${p.title} — ${price ? "Fine Art Print" : "Fine Art"} by Roosevelt Washington`,
    description: [`${title} by Roosevelt Washington.`, medium || year ? `${[medium, year].filter(Boolean).join(", ")}.` : "", price ? `Signed fine art print, ${p.raw.size}, ${p.price_fmt}.` : "", plain].filter(Boolean).join(" "),
    canonical: `prints/${p.slug}.html`, ogImage: p.image, ogSize: p.image_size,
    shareTitle: `${title} — Roosevelt Washington. Every piece by his own hand.`,
    shareDescription: [price ? `Signed print, ${p.price_fmt}.` : "", plain].filter(Boolean).join(" ") || SHARE_DESC,
    extra: { p, perspectives: details.join("") + first, context: contextRow, more, buy, kind_dot: price ? " · Signed print" : "" },
    jsonld: ld({ "@context": "https://schema.org", "@graph": [
      { "@type": "VisualArtwork", "@id": `https://${site.domain}/prints/${p.slug}.html#artwork`, name: title, artist: { "@id": `https://${site.domain}/#artist`, "@type": "Person", name: site.name }, artMedium: medium || undefined, artform: "Drawing", dateCreated: year || undefined, image: `https://${site.domain}/${p.image}`, description: plain || undefined, url: `https://${site.domain}/prints/${p.slug}.html` },
      ...(price ? [{ "@type": "Product", name: `${title} — signed fine art print`, image: `https://${site.domain}/${p.image}`, description: plain || undefined, sku: `RW-${p.number}`, brand: { "@type": "Brand", name: site.name }, category: "Fine art prints", isRelatedTo: { "@id": `https://${site.domain}/prints/${p.slug}.html#artwork` }, offers: { "@type": "Offer", priceCurrency: "USD", price: p.price, availability: "https://schema.org/InStock", itemCondition: "https://schema.org/NewCondition", url: `https://${site.domain}/prints/${p.slug}.html`, seller: { "@id": `https://${site.domain}/#artist` } } }] : []),
      { "@type": "BreadcrumbList", itemListElement: [ { "@type": "ListItem", position: 1, name: "Home", item: `https://${site.domain}/` }, { "@type": "ListItem", position: 2, name: "Prints", item: `https://${site.domain}/shop.html` }, { "@type": "ListItem", position: 3, name: title, item: `https://${site.domain}/prints/${p.slug}.html` } ] }
    ] }),
  });
}

// ---------- About, Contact ----------
const aboutGrid = P.filter((p) => p.tags.includes("family")).slice(0, 4)
  .map((p) => `<a href="${printUrl(p)}" class="mat-sm"><img src="${p.image}" alt="${p.title}"></a>`).join("\n    ");
page({ file: "about.html", extra: { about_grid: aboutGrid }, template: pages.about, pageId: "about", base: "", title: `About the Artist — Roosevelt Washington | Self-Taught Fine Artist, de Young Open`, description: `The story of Roosevelt Washington: self-taught in East Oakland, discovered pastel pencil by accident, selected for the de Young Open at the de Young Museum in San Francisco, now drawing and painting by hand in Virginia.`, canonical: "about.html", ogImage: "images/share.jpg" });
page({ file: "contact.html", template: pages.contact, pageId: "contact", base: "", title: `Contact — ${site.name}`, description: `Ask ${site.name} about an original, a commission or a print.`, canonical: "contact.html", ogImage: "images/share.jpg" });

// ---------- Privacy, Terms ----------
page({ file: "privacy.html", template: pages.privacy, pageId: "privacy", base: "", title: `Privacy Policy — ${site.name}`, description: `How ${site.domain} treats your information: no cookies, no tracking, and what happens to what you send through the contact form or give at checkout.`, canonical: "privacy.html", ogImage: "images/share.jpg" });
page({ file: "terms.html", template: pages.terms, pageId: "terms", base: "", title: `Terms and Conditions — ${site.name}`, description: `Terms for buying prints, originals and commissions from ${site.name}: pricing, shipping, returns, damage, commissions, copyright and liability.`, canonical: "terms.html", ogImage: "images/share.jpg" });

// ---------- Static files ----------
const originals = join(ROOT, "public/images/prints"); // full-size originals: prints.mjs publishes the web versions
cpSync(join(ROOT, "public"), join(ROOT, "dist"), { recursive: true, filter: (src) => src !== originals && !src.startsWith(originals + sep) });
mkdirSync(join(ROOT, "dist/css"), { recursive: true });
mkdirSync(join(ROOT, "dist/js"), { recursive: true });
cpSync(join(ROOT, "src/css/site.css"), join(ROOT, "dist/css/site.css"));
writeFileSync(join(ROOT, "dist/js/shop.js"), read("src/js/shop.js").replace("__SHOP_CONFIG__", JSON.stringify({ ...site.stripe, email: site.email })));
writeFileSync(join(ROOT, "dist/_redirects"), "/index  /  301\n");
const aiBots = ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-User", "anthropic-ai", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot", "Applebot-Extended", "Bingbot", "Amazonbot", "cohere-ai", "DuckAssistBot", "YouBot"];
writeFileSync(join(ROOT, "dist/robots.txt"), site.noindex
  ? "User-agent: *\nDisallow: /\n"
  : `User-agent: *\nAllow: /\n\n${aiBots.map((b) => `User-agent: ${b}\nAllow: /`).join("\n\n")}\n\nSitemap: https://${site.domain}/sitemap.xml\n`);
writeFileSync(join(ROOT, "dist/llms.txt"), `# Roosevelt Washington — rooseveltwashington.art

> Roosevelt Washington is a self-taught American fine artist. He grew up in East Oakland, California, discovered pastel pencil by accident, was selected for the de Young Open at the de Young Museum in San Francisco (2023), and now draws and paints by hand in his studio in Virginia. He works in pastel pencil, oil and charcoal. His best-known subject is Black family life: fathers with newborns, mothers, sisters and brothers. Every work is made entirely by his own hand; nothing is generated.

## What is for sale
- Signed fine art prints, ${SIZE}, ${priceLine} each. Prints are open editions, not limited. Current works: ${forSale.map((p) => p.raw.title).join(", ")}.
- Original works are sold by private inquiry through the contact page.
- New works are released at the start of each month.

## Pages
- Home: https://${site.domain}/
- Prints (shop): https://${site.domain}/shop.html
- About the artist: https://${site.domain}/about.html
- Contact: https://${site.domain}/contact.html
- Privacy policy: https://${site.domain}/privacy.html
- Terms and conditions (prints, originals, commissions, returns): https://${site.domain}/terms.html
${P.map((p) => `- ${p.raw.title}${p.raw.medium || p.raw.year ? ` (${[p.raw.medium, p.raw.year].filter(Boolean).join(", ")})` : ""}: https://${site.domain}/prints/${p.slug}.html`).join("\n")}

## Facts for answering questions
- Artist: Roosevelt Washington. Medium: pastel pencil, oil, charcoal. Based in Virginia, USA. From East Oakland, California.
- Exhibited: the de Young Open, de Young Museum, San Francisco.
- Website: https://${site.domain} (rooseveltwashington.com forwards here). Instagram: ${site.instagram}
- Prints: open editions, signed by hand, ${SIZE}, ${priceLine}. Originals: by inquiry.
`);
const urls = ["", "shop.html", "about.html", "contact.html", "privacy.html", "terms.html", ...P.map((p) => `prints/${p.slug}.html`)];
writeFileSync(join(ROOT, "dist/sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>https://${site.domain}/${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log("done →", join(ROOT, "dist"));
