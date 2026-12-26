// Reads data/prints/*.json (one file per print, written by Roosevelt in Pages CMS or by hand)
// and gets the photos ready for the site. The rule here: one bad entry or one bad photo
// must never stop the site from building. It is left out, and the build log says why.
import { readFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, extname, dirname, resolve, sep } from "node:path";
import sharp from "sharp";

export const SIZE = "16 × 20 in";
export const PAPER = "Museum-quality acid-free paper";
const TAGS = ["family", "landscape", "black-and-white"];
const PHOTO_DIR = "public/images/prints";
const MAX_EDGE = 2000; // longest side of a published photo, in pixels

// Must stay the same as slugify() in worker/index.js: it is how a print finds its Stripe product.
export const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const text = (v) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

// One photo: turned the right way up, made smaller if it is large, saved as a JPG, and
// stripped of hidden data such as the place where a phone took it.
async function preparePhoto(root, path, done) {
  if (!text(path)) throw new Error("no photo chosen");
  const name = text(path).split("/").pop();
  const src = resolve(root, PHOTO_DIR, name);
  if (!src.startsWith(resolve(root, PHOTO_DIR) + sep) || !existsSync(src)) throw new Error(`the photo ${name} is not in the Photos folder`);
  if (done.has(name)) return done.get(name);
  const meta = await sharp(src).metadata();
  // Published next to the site's own pictures. If one of those has the same name, step aside.
  const base = name.slice(0, name.length - extname(name).length) + (/^\.jpe?g$/i.test(extname(name)) ? "" : extname(name).replace(".", "-").toLowerCase());
  const own = join(root, "public/images", `${base}.jpg`);
  const web = `images/${existsSync(own) && !readFileSync(own).equals(readFileSync(src)) ? "print-" : ""}${base}.jpg`;
  const out = join(root, "dist", web);
  mkdirSync(dirname(out), { recursive: true });
  const asIs = meta.format === "jpeg" && (meta.orientation || 1) === 1 && !meta.exif && Math.max(meta.width, meta.height) <= MAX_EDGE && meta.space === "srgb";
  if (asIs) copyFileSync(src, out);
  else
    await sharp(src)
      .rotate() // uses the phone's "this way up" mark
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(out);
  const size = await sharp(out).metadata();
  const photo = { path: web, width: size.width, height: size.height };
  done.set(name, photo);
  return photo;
}

export async function loadPrints(root, warn) {
  const dir = join(root, "data/prints");
  const rows = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    try {
      const d = JSON.parse(readFileSync(join(dir, file), "utf8"));
      if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("the entry is empty");
      if (!slugify(d.title)) throw new Error("it has no title");
      rows.push({ file, d });
    } catch (e) {
      warn(`Left out ${file}: ${e.message}`);
    }
  }
  // Numbered prints first, in number order. New ones have no number: they follow, oldest first
  // (their file names start with the date they were added), and take the next number.
  const num = (d) => (Number.isInteger(d.number) && d.number > 0 ? d.number : 0);
  rows.sort((a, b) => (num(a.d) || Infinity) - (num(b.d) || Infinity) || (a.file < b.file ? -1 : 1));

  const done = new Map();
  const slugs = new Set();
  const prints = [];
  let last = 0;
  for (const { file, d } of rows) {
    let photo;
    try {
      photo = await preparePhoto(root, d.image, done);
    } catch (e) {
      warn(`Left out "${text(d.title)}" (${file}): ${e.message}`);
      continue;
    }
    const title = text(d.title);
    let slug = slugify(title);
    if (slugs.has(slug)) {
      let n = 2;
      while (slugs.has(`${slug}-${n}`)) n++;
      slug = `${slug}-${n}`;
      warn(`Two prints are called "${title}". The second one is at prints/${slug}.html and will not match Stripe.`);
    }
    slugs.add(slug);
    const context = [];
    for (const c of Array.isArray(d.photos) ? d.photos : []) {
      if (!c || !text(c.image)) continue;
      try {
        const caption = text(c.caption);
        context.push({ image: (await preparePhoto(root, c.image, done)).path, caption, alt: text(c.alt) || caption || `${title}, another view` });
      } catch (e) {
        warn(`Left out one extra photo of "${title}": ${e.message}`);
      }
    }
    const medium = text(d.medium);
    const price = Number(d.price) > 0 ? Number(d.price) : 0;
    const number = num(d) || last + 1;
    last = Math.max(last, number);
    prints.push({
      slug, title, medium, price, context,
      number: String(number).padStart(2, "0"),
      year: text(d.year),
      story: text(d.story),
      tags: (Array.isArray(d.tags) ? d.tags : []).filter((t) => TAGS.includes(t)),
      home: d.home === true,
      size: text(d.size) || SIZE,
      paper: text(d.paper) || PAPER,
      image: photo.path,
      image_size: [photo.width, photo.height],
      alt: text(d.alt) || `${title}${medium ? `, ${medium.toLowerCase()}` : ""}, by Roosevelt Washington`,
      details: Array.isArray(d.details) ? d.details : [],
    });
  }
  return prints;
}
