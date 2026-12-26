# rooseveltwashington.art

Static website for artist Roosevelt Washington. Four pages — Home, About, Shop, Contact — plus one page per print. Stripe handles checkout; the site itself is plain HTML, CSS and a little JavaScript, built from small JSON files.

Design rules live in the Claude Design canvas ("Roosevelt Washington — rooseveltwashington.art", Style guide and Site guide artboards). Short version: black ground, white type, Helvetica, every painting shown whole inside a white mat, no shadows, no rounded corners, Instagram is the only social link, no talk of equipment or shipping on the page.

## Layout

```
data/site.json        name, domain, email, Instagram, hero painting, Stripe checkout settings
data/prints/*.json    one file per print — Roosevelt edits these in Pages CMS
src/pages/*.html      page templates (home, shop, print, about, contact, privacy, terms)
src/partials/*.html   head, header, footer
src/css/site.css      the whole stylesheet
src/js/shop.js        lightbox, contact form, shop filters, cart
public/images/        artwork and photos (copied to dist/images)
public/images/prints/ the prints' photos at full size (the build publishes smaller web copies)
.pages.yml            the form Roosevelt sees in Pages CMS
prints.mjs            reads the prints, prepares their photos, leaves out bad entries
build.mjs             turns the above into dist/
worker/               Cloudflare Worker that opens Stripe checkout (deployed separately)
dist/                 the built site (not committed)
```

## Build

Requires Node 20.9+. One dependency, `sharp`, prepares the photos.

```
npm ci            # once
npm test          # builds a scratch copy with sample prints, good and bad
npm run build     # writes dist/
npm run dev       # build + local preview at http://localhost:4173
```

## Adding a print

Roosevelt does this himself at [app.pagescms.org](https://app.pagescms.org), a free editor that saves to this repo. He signs in with his email address and a code; he has no GitHub account and no access to the code. Each save is a commit to `main`, so the site publishes itself about two minutes later. `.pages.yml` describes the form.

By hand: copy a file in `data/prints/`, put the photo in `public/images/prints/`, push to `main`. Fields:

- `title` and `image` are required. Everything else can be missing.
- `medium`, `year`, `story`, `alt` (what the photo shows), `tags` (`family`, `landscape`, `black-and-white`)
- `price` — empty means not for sale: the page shows the work with "Ask about this work" and no cart
- `home` — shown on the Home page. If none is, Home shows the first `home_release_count` from `data/site.json`
- `photos` — more photos of the work, each with a `caption`
- Not in the form, kept when Roosevelt saves: `number` (place in the order; new prints follow the last one, oldest first), `size`, `paper`, `details` (close-ups: `position` is a CSS object-position, `zoom` a number)

The page address comes from the title (`Father's Love` is `prints/fathers-love.html`), so changing a title changes the address.

What the build does with photos: turns them the right way up, caps the long side at 2000 px, saves a JPG, and removes hidden data such as the GPS location a phone adds. JPG, PNG and WebP work.

An entry with no title, no photo or an unreadable photo is left out and named in the build log as a warning; the rest of the site still publishes. If no print can be read at all, the build fails and the live site stays as it was.

### Setting up Pages CMS (once)

1. Sign in at app.pagescms.org with a GitHub account that can write to this repo, and install the Pages CMS GitHub App on this repo only.
2. Open the repo, go to **Collaborators**, choose **Invite collaborator**, enter Roosevelt's email address.

To take his access away, remove him on the same screen.

## Checkout (Stripe + a Cloudflare Worker)

The site stays static. The cart lives in the visitor's browser. Stripe takes the payment on its own hosted page and emails the receipt. The one server piece is `worker/index.js`, a Cloudflare Worker (free plan) that holds the Stripe key and opens the checkout page.

Stripe is the catalogue. A print can be bought online when Stripe has an active product whose **name is the print's title** ("Father's Love" matches the slug `fathers-love`) and which has a one-time default price. The price charged is the Stripe price. A print with no matching Stripe product shows "Ask about this print" and sends the visitor to the contact page.

Set up once:

1. Stripe: create a restricted API key with Products read, Prices read and Checkout Sessions write.
2. Cloudflare: deploy the Worker (`cd worker && npx wrangler deploy`, or paste `worker/index.js` into a new Worker in the dashboard). Add the key as the secret `STRIPE_SECRET_KEY`. Variables: `SITE_URL` (`https://rooseveltwashington.art`), `SHIP_TO` (`US`), and `SHIPPING_CENTS` (`1500`, a flat $15 shipping charge per order; unset means no charge).
3. In `data/site.json` set `stripe.enabled: true` and `stripe.api` to the Worker's address (no trailing slash). Rebuild and push.
4. Stripe: Settings > Business > Customer emails: turn on emails for successful payments and refunds.

Adding a print to the shop after that: add it as above, and create the product in Stripe with the same title, a price and a photo. No ids to copy.

Checkout collects a US shipping address and a phone number. Buyers elsewhere are pointed to the email address in the cart. Stripe does not count stock: to stop selling a print, archive the product in Stripe and the button changes to "Ask about this print" within a minute.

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

- Replace the 800 px artwork files with full-resolution scans or photos (Roosevelt can, in Pages CMS).
- Confirm the work titles with Roosevelt (his file names were used).
