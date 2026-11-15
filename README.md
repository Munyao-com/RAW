# rooseveltwashington.art

Static website for artist Roosevelt Washington. Four pages — Home, About, Shop, Contact — plus one page per print. Stripe handles checkout; the site itself is plain HTML, CSS and a little JavaScript, built from two JSON files.

Design rules live in the Claude Design canvas ("Roosevelt Washington — rooseveltwashington.art", Style guide and Site guide artboards). Short version: black ground, white type, Helvetica, every painting shown whole inside a white mat, no shadows, no rounded corners, Instagram is the only social link, no talk of equipment or shipping on the page.

## Layout

```
data/site.json        name, domain, email, Instagram, hero painting, Stripe checkout settings
data/products.json    one entry per print — this is the file you edit most
src/pages/*.html      page templates (home, shop, print, about, contact, privacy, terms)
src/partials/*.html   head, header, footer
src/css/site.css      the whole stylesheet
src/js/shop.js        lightbox, contact form, shop filters, cart
public/images/        artwork and photos (copied to dist/images)
build.mjs             turns the above into dist/
worker/               Cloudflare Worker that opens Stripe checkout (deployed separately)
dist/                 the built site (not committed)
```

## Build

Requires Node 18+. No dependencies to install.

```
npm run build     # writes dist/
npm run dev       # build + local preview at http://localhost:4173
```

## Adding a print (the monthly release)

1. Add the photo to `public/images/` as a JPG, at least 2400 px on the long side, named after the work (`provider.jpg`).
2. Add an entry to `data/products.json`. Copy an existing one. Fields:
   - `slug` — lowercase, hyphens; becomes the page URL `prints/<slug>.html`
   - `number` — two digits, in release order
   - `title`, `medium`, `year`, `subject`, `tags` (`family`, `landscape`, `black-and-white`)
   - `price` (number), `size`, `edition`, `paper`
   - `image`, `alt`, `story`, optional `short` (one line used on Home)
   - `details` — two detail crops: `position` (CSS object-position) and `zoom`
   - `context` — optional photos of the piece in the studio or on a wall
3. `npm run build`. The print page, the Shop card and the Home release update together.
4. Commit and push to `main`. GitHub Pages rebuilds and deploys on its own (about a minute).

`home_release_count` in `data/site.json` controls how many works the Home page shows (default 5). The first entries in `products.json` are the current release; move older ones down the list.

## Checkout (Stripe + a Cloudflare Worker)

The site stays static. The cart lives in the visitor's browser. Stripe takes the payment on its own hosted page and emails the receipt. The one server piece is `worker/index.js`, a Cloudflare Worker (free plan) that holds the Stripe key and opens the checkout page.

Stripe is the catalogue. A print can be bought online when Stripe has an active product whose **name is the print's title** ("Father's Love" matches the slug `fathers-love`) and which has a one-time default price. The price charged is the Stripe price. A print with no matching Stripe product shows "Ask about this print" and sends the visitor to the contact page.

Set up once:

1. Stripe: create a restricted API key with Products read, Prices read and Checkout Sessions write.
2. Cloudflare: deploy the Worker (`cd worker && npx wrangler deploy`, or paste `worker/index.js` into a new Worker in the dashboard). Add the key as the secret `STRIPE_SECRET_KEY`. Variables: `SITE_URL` (`https://rooseveltwashington.art`), `SHIP_TO` (`US`), and optionally `SHIPPING_RATE_ID` (a shipping rate created in Stripe; unset means no shipping charge).
3. In `data/site.json` set `stripe.enabled: true` and `stripe.api` to the Worker's address (no trailing slash). Rebuild and push.
4. Stripe: Settings > Business > Customer emails: turn on emails for successful payments and refunds.

Adding a print to the shop after that: add it to `data/products.json` as below, and create the product in Stripe with the same title, a price and a photo. No ids to copy.

Checkout collects a US shipping address and a phone number. Buyers elsewhere are pointed to the email address in the cart. Stripe does not count stock: when an edition sells out, archive the product in Stripe and the button changes to "Ask about this print" within a minute.

Until `stripe.enabled` is true, the buttons are inert and show "Checkout opens soon" when clicked.

## Contact form

`form_action` in `data/site.json` is the endpoint the form posts to. GitHub Pages serves static files only, so the form needs an outside endpoint. The form posts there by fetch with `Accept: application/json` (Formspree's format; Basin and Web3Forms accept the same), shows "Sent" inline, and carries a `_gotcha` honeypot and a `_subject`. While `form_action` is empty, submitting opens the visitor's email app addressed to `email` in `site.json`, or, while that is still the placeholder, points them to Instagram.

To connect it with Formspree:

1. Sign in at formspree.io (Consuming Carbon has an account under info@consumingcarbon.com; a separate account in Roosevelt's name is cleaner for the long run) and create a form named rooseveltwashington.art.
2. Set the form's notification email to Roosevelt's address. Formspree sends him a verification email; nothing arrives until he clicks it.
3. Copy the endpoint (`https://formspree.io/f/xxxxxxxx`) into `form_action` in `data/site.json`, put his address in `email`, rebuild, commit, push.
4. Name Formspree in the "Who else sees it" section of `src/pages/privacy.html`.
5. Send a test message from the live contact page and confirm it reaches him.

## Privacy and terms

`src/pages/privacy.html` and `src/pages/terms.html`, linked from the footer and from the contact form. They describe what the site does today: no cookies, no analytics, no tracking, so there is no consent banner, only a one-line notice (`data-notice` in the footer partial, remembered in local storage). If analytics, embedded media or any other cookie-setting service is ever added, update the privacy policy first and turn the notice into a consent prompt. Both pages carry a "Last updated" date in the template; change it when the text changes. The terms cover limited editions, colour variance, shipping, damage, returns (14 days for prints; EU and UK withdrawal rights), commissions (50% deposit), copyright, liability and Virginia law. They are plain-language drafts and should be read by a lawyer before online checkout opens.

## Deploying

The site is hosted on GitHub Pages. `.github/workflows/pages.yml` builds `dist/` and publishes it on every push to `main`; there is no separate deploy command. Progress shows under the repo's Actions tab, and the previous build stays live until the new one finishes.

Settings that live in the repo's Pages settings, not in the code: custom domain `rooseveltwashington.art` and Enforce HTTPS (on). Both domains are registered at GoDaddy. `rooseveltwashington.art` points at GitHub Pages; `rooseveltwashington.com` forwards to it with a permanent (301) redirect set under GoDaddy's DNS > Forwarding tab (set 5 Nov 2026).

## Before launch

- Replace the 800 px artwork files with full-resolution scans or photos.
- Fill `edition` (the number of prints in each set) in `data/products.json`. While it is empty the page says "Limited edition".
- Confirm the work titles with Roosevelt (his file names were used).
