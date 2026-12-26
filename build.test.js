// Builds the site in a scratch copy with sample entries, the way Pages CMS saves them.
// Run: npm test
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync, symlinkSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { slugify } from "./prints.mjs";
import { slugify as workerSlugify } from "./worker/index.js";

const REPO = new URL(".", import.meta.url).pathname;
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), "raw-"));
  for (const f of ["build.mjs", "prints.mjs", "package.json", "data", "src", "public"]) cpSync(join(REPO, f), join(dir, f), { recursive: true });
  symlinkSync(join(REPO, "node_modules"), join(dir, "node_modules"));
  return dir;
}
const build = (dir) => execFileSync("node", ["build.mjs"], { cwd: dir, encoding: "utf8" });
const put = (dir, file, entry) => writeFileSync(join(dir, "data/prints", file), typeof entry === "string" ? entry : JSON.stringify(entry, null, 2));
const photo = (dir, name) => join(dir, "public/images/prints", name);
const html = (dir, page) => readFileSync(join(dir, "dist", page), "utf8");

let dir, log;
before(async () => {
  dir = scratch();
  // A phone photo: 12 megapixels, held sideways (the file is wide, the picture is tall), with a location inside.
  // Stored left half red, right half blue. Turned the right way up, red is on top.
  const half = (r, g, b) => sharp({ create: { width: 2016, height: 3024, channels: 3, background: { r, g, b } } }).png().toBuffer();
  await sharp({ create: { width: 4032, height: 3024, channels: 3, background: "#fff" } })
    .composite([{ input: await half(200, 30, 30), left: 0, top: 0 }, { input: await half(30, 30, 200), left: 2016, top: 0 }])
    .withExif({ IFD0: { Make: "Phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "38/1 1/1 0/1" } })
    .withMetadata({ orientation: 6 }).jpeg().toFile(photo(dir, "phone.jpg"));
  await sharp({ create: { width: 900, height: 700, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toFile(photo(dir, "clear.png"));
  await sharp({ create: { width: 600, height: 600, channels: 3, background: "#0a0" } }).webp().toFile(photo(dir, "small.webp"));
  writeFileSync(photo(dir, "broken.jpg"), "this is not a photo");
  writeFileSync(photo(dir, "unused.jpg"), readFileSync(photo(dir, "phone.jpg")));

  put(dir, "2027-01-02-morning-light.json", { title: "Morning Light", image: "/images/prints/phone.jpg", medium: "Oil", year: "2027", story: "First line.\nSecond \"line\" & more.", price: 450, tags: ["family"], home: true, alt: "", photos: [{ image: "/images/prints/clear.png", caption: "In the studio" }, { image: "/images/prints/broken.jpg", caption: "Bad" }] });
  put(dir, "2027-01-03-quiet-river.json", { title: "Quiet River", image: "/images/prints/small.webp", home: false });
  put(dir, "2027-01-04-odd.json", { title: "Black & <b>White</b> </script>", image: "/images/prints/clear.png", price: null, tags: null, photos: null, story: "</script><script>alert(1)</script>" });
  put(dir, "2027-01-05-provider.json", { title: "Provider", image: "/images/prints/small.webp", price: 500 });
  put(dir, "2027-01-06-broken-photo.json", { title: "Broken Photo", image: "/images/prints/broken.jpg", price: 500 });
  put(dir, "2027-01-07-no-photo.json", { title: "No Photo", price: 500 });
  put(dir, "2027-01-08-lost.json", { title: "Lost Photo", image: "/images/prints/deleted.jpg" });
  put(dir, "2027-01-09-outside.json", { title: "Outside", image: "/images/prints/../../../package.json" });
  put(dir, "2027-01-10-no-title.json", { image: "/images/prints/small.webp" });
  put(dir, "2027-01-11-cut-off.json", '{ "title": "Cut');
  log = build(dir);
});

test("a new print gets its page, its place in the shop and on Home", () => {
  assert.match(html(dir, "shop.html"), /data-title="Morning Light" data-price="\$450"/);
  assert.match(html(dir, "index.html"), /data-title="Morning Light"/);
  assert.match(html(dir, "index.html"), /Six works/);
  const page = html(dir, "prints/morning-light.html");
  assert.match(page, /07 · Signed print/);
  assert.match(page, /data-product="morning-light"/);
  assert.match(page, /First line\.<br>Second/);
  assert.match(page, /Add to cart/);
  assert.match(page, /In the studio/);
  assert.match(html(dir, "sitemap.xml"), /prints\/morning-light\.html/);
});

test("a big sideways phone photo comes out upright, smaller, and without its location", async () => {
  const file = join(dir, "dist/images/phone.jpg");
  const m = await sharp(file).metadata();
  assert.deepEqual([m.width, m.height], [1500, 2000]);
  assert.equal(m.exif, undefined);
  const { data } = await sharp(file).extract({ left: 700, top: 100, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 150 && data[2] < 90, "the red half is on top");
});

test("PNG and WebP photos are turned into JPGs", () => {
  assert.ok(existsSync(join(dir, "dist/images/clear-png.jpg")));
  assert.ok(existsSync(join(dir, "dist/images/small-webp.jpg")));
});

test("originals are not published: neither used ones nor leftovers", () => {
  assert.ok(!existsSync(join(dir, "dist/images/prints")));
  assert.ok(!existsSync(join(dir, "dist/images/unused.jpg")));
});

test("a work with no price is shown, with no cart button", () => {
  const page = html(dir, "prints/quiet-river.html");
  assert.match(page, /Ask about this work/);
  assert.doesNotMatch(page, /data-add-to-cart|"@type":"Product"|>Quantity<|Signed print/);
  assert.match(html(dir, "shop.html"), /See this work/);
  assert.doesNotMatch(html(dir, "index.html"), /Quiet River/);
});

test("words typed into the form cannot break the page", () => {
  const page = html(dir, "prints/black-b-white-b-script.html");
  assert.doesNotMatch(page, /<b>White|<script>alert/);
  for (const [, body] of page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(body);
});

test("bad entries are left out and named in the log, and everything else still builds", () => {
  const shop = html(dir, "shop.html");
  for (const t of ["Broken Photo", "No Photo", "Lost Photo", "Outside"]) {
    assert.doesNotMatch(shop, new RegExp(t));
    assert.match(log, new RegExp(`Left out "${t}"`));
  }
  assert.match(log, /2027-01-10-no-title\.json: it has no title/);
  assert.match(log, /Left out 2027-01-11-cut-off\.json/);
  assert.match(log, /Two prints are called "Provider"/);
  for (const s of ["innocence", "fathers-love", "provider", "provider-2", "sisters-love", "cool-breeze", "young-man-overcoming-obstacle"]) assert.ok(existsSync(join(dir, `dist/prints/${s}.html`)), s);
});

test("prices: one price, then different prices", () => {
  assert.match(html(dir, "shop.html"), /16 × 20 in · From \$450/);
  const plain = scratch();
  build(plain);
  assert.match(html(plain, "shop.html"), /16 × 20 in · \$500</);
});

test("with no readable print at all the build stops, so the live site stays as it was", () => {
  const empty = scratch();
  for (const f of ["innocence", "fathers-love", "provider", "sisters-love", "cool-breeze", "young-man-overcoming-obstacle"]) put(empty, `${f}.json`, "{");
  assert.notEqual(spawnSync("node", ["build.mjs"], { cwd: empty }).status, 0);
});

test("print addresses match Stripe product names the same way the checkout does", () => {
  for (const t of ["Father's Love", "Father’s Love", "Café Night", "  A -- B  ", "Young Man Overcoming Obstacle"]) assert.equal(slugify(t), workerSlugify(t));
  assert.equal(slugify("Father’s Love"), "fathers-love");
});
