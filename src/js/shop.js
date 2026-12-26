/* rooseveltwashington.art — lightbox, contact form, share, shop filters, cart.
 *
 * The site is static. The cart lives in the visitor's browser; Stripe takes the
 * payment on its own hosted checkout page and emails the receipt. The only server
 * piece is the small Cloudflare Worker in worker/index.js, which holds the Stripe
 * key. Until data/site.json has stripe.enabled = true and stripe.api (the Worker's
 * address), "Add to cart" stays inert.
 */
(function () {
  var config = __SHOP_CONFIG__;
  var cartCount = document.querySelector("[data-cart-count]");
  var product = document.querySelector("[data-product]");
  var addBtn = document.querySelector("[data-add-to-cart]");

  // Lightbox: any .zoom button or card image opens the full-size work.
  var box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Full-size view");
  box.innerHTML =
    '<button type="button" class="lightbox-close" aria-label="Close">Close</button>' +
    '<figure class="lightbox-figure"><img alt=""><figcaption class="lightbox-caption"><span class="lightbox-title"></span><span class="lightbox-price"></span><a class="btn lightbox-buy" href="#">Buy this print</a></figcaption></figure>';
  document.body.appendChild(box);
  var boxImg = box.querySelector("img");
  var boxTitle = box.querySelector(".lightbox-title");
  var boxPrice = box.querySelector(".lightbox-price");
  var boxBuy = box.querySelector(".lightbox-buy");
  function openBox(src, alt, meta) {
    boxImg.src = src; boxImg.alt = alt || "";
    meta = meta || {};
    boxTitle.textContent = meta.title || "";
    boxPrice.textContent = meta.price || "";
    if (meta.href) { boxBuy.href = meta.href; boxBuy.textContent = meta.linkText || "Buy this print"; boxBuy.style.display = ""; } else { boxBuy.style.display = "none"; }
    box.classList.add("is-open"); document.body.style.overflow = "hidden";
  }
  function closeBox() { box.classList.remove("is-open"); boxImg.src = ""; document.body.style.overflow = ""; }
  box.addEventListener("click", function (e) { if (!e.target.closest(".lightbox-buy")) closeBox(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && box.classList.contains("is-open")) closeBox(); });
  document.querySelectorAll("[data-zoom]").forEach(function (el) {
    el.addEventListener("click", function () { openBox(el.getAttribute("data-zoom"), (el.querySelector("img") || {}).alt); });
  });
  document.querySelectorAll(".card-image").forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      var img = a.querySelector("img");
      var card = a.closest(".card");
      openBox(img.src, img.alt, { title: card.getAttribute("data-title"), price: card.getAttribute("data-price"), href: card.getAttribute("data-href"), linkText: card.getAttribute("data-link-text") });
    });
  });

  // Contact form. Posts to data/site.json form_action (Formspree or any endpoint
  // that accepts a form POST and answers JSON). Without one, falls back to the
  // visitor's email app if the site has an address, otherwise points to Instagram.
  var form = document.querySelector("[data-contact-form]");
  if (form) {
    var action = form.getAttribute("action") || "";
    var endpoint = /^https?:\/\//.test(action) ? action : "";
    var fallbackEmail = form.getAttribute("data-fallback-email") || "";
    var hasEmail = fallbackEmail.indexOf("@") !== -1;
    var instagram = form.getAttribute("data-instagram") || "";
    var sendBtn = form.querySelector('button[type="submit"]');
    var status = form.querySelector("[data-form-status]");
    var fields = function () {
      var get = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value.trim() : ""; };
      return { name: (get("first_name") + " " + get("last_name")).trim(), email: get("email"), topic: get("topic"), message: get("message"), newsletter: form.querySelector('[name="newsletter"]').checked };
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var gotcha = form.querySelector('[name="_gotcha"]');
      if (gotcha && gotcha.value) return;
      var f = fields();
      if (!endpoint) {
        if (hasEmail) {
          var body = f.message + "\n\n" + f.name + "\n" + f.email + (f.newsletter ? "\nPlease email me about new prints." : "");
          location.href = "mailto:" + fallbackEmail + "?subject=" + encodeURIComponent(f.topic + " — from rooseveltwashington.art") + "&body=" + encodeURIComponent(body);
          status.textContent = "Your email app should open with the message ready to send.";
        } else {
          status.innerHTML = 'The message form is not connected yet. For now, reach Roosevelt on <a href="' + instagram + '" rel="noopener" target="_blank">Instagram</a>.';
        }
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = "Sending";
      status.textContent = "";
      fetch(endpoint, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json().catch(function () { return {}; }); })
        .then(function () {
          form.reset();
          sendBtn.textContent = "Sent";
          status.textContent = "Sent. Roosevelt reads every message himself and will reply by email.";
        })
        .catch(function () {
          sendBtn.disabled = false;
          sendBtn.textContent = "Send message";
          status.innerHTML = "Something went wrong and the message was not sent. Please try again" + (hasEmail ? ' or email <a href="mailto:' + fallbackEmail + '">' + fallbackEmail + "</a>." : ".");
        });
    });
  }

  // Privacy notice: shown until closed once. Nothing is sent anywhere; the choice stays in this browser.
  var notice = document.querySelector("[data-notice]");
  if (notice) {
    var seen = false;
    try { seen = localStorage.getItem("rw_notice_v1") === "1"; } catch (e) {}
    if (!seen) notice.classList.add("is-open");
    notice.querySelector("[data-notice-close]").addEventListener("click", function () {
      notice.classList.remove("is-open");
      try { localStorage.setItem("rw_notice_v1", "1"); } catch (e) {}
    });
  }

  // Share: phone share sheet when available, otherwise a small menu.
  var shareMenu = document.createElement("div");
  shareMenu.className = "share-menu";
  shareMenu.setAttribute("role", "dialog");
  shareMenu.setAttribute("aria-label", "Share");
  shareMenu.innerHTML =
    '<div class="share-card">' +
    '<p class="share-heading">Share</p>' +
    '<a class="share-opt" data-net="whatsapp" href="#" target="_blank" rel="noopener">WhatsApp</a>' +
    '<a class="share-opt" data-net="sms" href="#">Text message</a>' +
    '<a class="share-opt" data-net="email" href="#">Email</a>' +
    '<button type="button" class="share-opt" data-net="copy">Copy link</button>' +
    '<button type="button" class="share-close">Close</button>' +
    "</div>";
  document.body.appendChild(shareMenu);
  function closeShare() { shareMenu.classList.remove("is-open"); }
  shareMenu.addEventListener("click", function (e) { if (e.target === shareMenu || e.target.closest(".share-close")) closeShare(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeShare(); });
  function openShareMenu(text, url) {
    var enc = encodeURIComponent;
    shareMenu.querySelector('[data-net="whatsapp"]').href = "https://wa.me/?text=" + enc(text);
    shareMenu.querySelector('[data-net="sms"]').href = "sms:?&body=" + enc(text);
    shareMenu.querySelector('[data-net="email"]').href = "mailto:?subject=" + enc("Roosevelt Washington — fine art by hand") + "&body=" + enc(text);
    var copy = shareMenu.querySelector('[data-net="copy"]');
    copy.textContent = "Copy link";
    copy.onclick = function () {
      var done = function () { copy.textContent = "Copied"; setTimeout(closeShare, 900); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, done);
      else { window.prompt("Copy this link", url); done(); }
    };
    shareMenu.classList.add("is-open");
  }
  document.querySelectorAll("[data-share]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var text = btn.getAttribute("data-share-text") || document.title;
      var url = btn.getAttribute("data-share-url") || location.href;
      if (navigator.share) {
        navigator.share({ title: "Roosevelt Washington", text: text.replace(url, "").trim(), url: url }).catch(function () {});
      } else {
        openShareMenu(text, url);
      }
    });
  });

  // Shop page filters (pure client-side).
  var filter = document.querySelector("[data-filter]");
  var grid = document.querySelector("[data-shop-grid]");
  if (filter && grid) {
    filter.addEventListener("click", function (e) {
      var a = e.target.closest("a[data-tag]");
      if (!a) return;
      e.preventDefault();
      var tag = a.getAttribute("data-tag");
      filter.querySelectorAll("a").forEach(function (x) {
        var on = x === a;
        x.style.color = on ? "" : "var(--stone)";
        x.style.borderBottom = on ? "1px solid #fff" : "";
        x.style.paddingBottom = on ? "6px" : "";
      });
      grid.querySelectorAll("[data-tags]").forEach(function (card) {
        var tags = card.getAttribute("data-tags").split(" ");
        card.style.display = tag === "all" || tags.indexOf(tag) !== -1 ? "" : "none";
      });
    });
  }

  // ---------- Cart and checkout ----------
  // The cart lives in this browser (local storage). "Check out" hands it to the
  // checkout Worker (worker/index.js), which opens Stripe's hosted payment page.
  if (!config || !config.enabled || !config.api) {
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        addBtn.textContent = "Checkout opens soon";
        setTimeout(function () { addBtn.textContent = "Add to cart"; }, 1800);
      });
    }
    return;
  }

  var api = String(config.api).replace(/\/+$/, "");
  var scriptEl = document.querySelector('script[src$="js/shop.js"]');
  var base = scriptEl ? scriptEl.getAttribute("src").replace(/js\/shop\.js$/, "") : "";
  var KEY = "rw_cart_v1";
  var MAX_QTY = 10;
  var catalog = null; // { slug: { name, amount, currency } } once loaded
  var notice2 = ""; // one line shown at the top of the cart (thanks, errors)
  // Test mode: open any page with ?test=1 to pay with Stripe test cards (?test=0 turns it off).
  var testMode = false;
  try {
    var t = /[?&]test=([01])/.exec(location.search);
    if (t) { if (t[1] === "1") sessionStorage.setItem("rw_test", "1"); else sessionStorage.removeItem("rw_test"); }
    testMode = sessionStorage.getItem("rw_test") === "1";
  } catch (e) {}

  function load() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(v) ? v.filter(function (l) { return l && l.slug && l.qty >= 1; }) : [];
    } catch (e) { return []; }
  }
  var cart = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function money(n) { return "$" + (Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : n.toFixed(2)); }
  function unit(line) { return catalog && catalog[line.slug] ? catalog[line.slug].amount / 100 : Number(line.price) || 0; }
  function count() { return cart.reduce(function (n, l) { return n + l.qty; }, 0); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  var drawer = el("div", "cart-drawer");
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "Your cart");
  var panel = el("div", "cart-panel");
  drawer.appendChild(panel);
  document.body.appendChild(drawer);
  function openCart() { render(); drawer.classList.add("is-open"); document.body.style.overflow = "hidden"; }
  function closeCart() { drawer.classList.remove("is-open"); document.body.style.overflow = ""; notice2 = ""; }
  drawer.addEventListener("click", function (e) { if (e.target === drawer) closeCart(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer.classList.contains("is-open")) closeCart(); });

  function render() {
    if (cartCount) cartCount.textContent = count();
    panel.textContent = "";
    var head = el("div", "cart-head");
    head.appendChild(el("p", "label label-gold", "Your prints"));
    var x = el("button", "cart-close", "Close");
    x.type = "button";
    x.addEventListener("click", closeCart);
    head.appendChild(x);
    panel.appendChild(head);
    if (testMode) panel.appendChild(el("p", "cart-note", "Test mode. Checkout uses Stripe test cards and no real payment is taken."));
    if (notice2) { var n = el("p", "cart-note", notice2); n.setAttribute("role", "status"); panel.appendChild(n); }

    if (!cart.length) {
      panel.appendChild(el("p", "cart-empty", "Your cart is empty."));
      var browse = el("a", "btn btn-ghost btn-block", "See the prints");
      browse.href = base + "shop.html";
      panel.appendChild(browse);
      return;
    }

    var list = el("div", "cart-lines");
    cart.forEach(function (line) {
      var row = el("div", "cart-line");
      var img = el("img");
      img.src = base + line.image; img.alt = "";
      var thumb = el("a", "cart-thumb"); thumb.href = base + "prints/" + line.slug + ".html"; thumb.appendChild(img);
      row.appendChild(thumb);
      var info = el("div", "cart-info");
      info.appendChild(el("span", "cart-title", line.title));
      info.appendChild(el("span", "cart-meta", "Signed print · " + money(unit(line))));
      var qty = el("div", "cart-qty");
      var minus = el("button", null, "−"); minus.type = "button"; minus.setAttribute("aria-label", "One fewer of " + line.title);
      var plus = el("button", null, "+"); plus.type = "button"; plus.setAttribute("aria-label", "One more of " + line.title);
      minus.addEventListener("click", function () { setQty(line.slug, line.qty - 1); });
      plus.addEventListener("click", function () { setQty(line.slug, line.qty + 1); });
      qty.appendChild(minus); qty.appendChild(el("span", null, String(line.qty))); qty.appendChild(plus);
      var rm = el("button", "cart-remove", "Remove"); rm.type = "button";
      rm.addEventListener("click", function () { setQty(line.slug, 0); });
      qty.appendChild(rm);
      info.appendChild(qty);
      row.appendChild(info);
      row.appendChild(el("span", "cart-price", money(unit(line) * line.qty)));
      list.appendChild(row);
    });
    panel.appendChild(list);

    var total = el("div", "cart-total");
    total.appendChild(el("span", "label label-stone", "Subtotal"));
    total.appendChild(el("span", "cart-sum", money(cart.reduce(function (s, l) { return s + unit(l) * l.qty; }, 0))));
    panel.appendChild(total);

    var go = el("button", "btn btn-block cart-go", "Check out");
    go.type = "button";
    go.addEventListener("click", function () { checkout(go); });
    panel.appendChild(go);

    var ship = el("p", "cart-ship");
    ship.appendChild(document.createTextNode("Ships within the United States. Payment is taken securely by Stripe. Buying from another country? "));
    var write = el("a", null, config.email && config.email.indexOf("@") !== -1 ? "Write to " + config.email : "Send a note");
    write.href = config.email && config.email.indexOf("@") !== -1 ? "mailto:" + config.email + "?subject=" + encodeURIComponent("Shipping outside the United States") : base + "contact.html";
    ship.appendChild(write);
    ship.appendChild(document.createTextNode(" and Roosevelt will arrange it with you."));
    panel.appendChild(ship);
  }

  function setQty(slug, qty) {
    cart = cart.map(function (l) { return l.slug === slug ? Object.assign({}, l, { qty: Math.min(MAX_QTY, qty) }) : l; })
      .filter(function (l) { return l.qty >= 1; });
    save(); render();
  }

  function add(item, qty) {
    var found = cart.filter(function (l) { return l.slug === item.slug; })[0];
    if (found) found.qty = Math.min(MAX_QTY, found.qty + qty);
    else cart.push({ slug: item.slug, title: item.title, image: item.image, price: item.price, qty: Math.min(MAX_QTY, qty) });
    save();
  }

  function checkout(btn) {
    btn.disabled = true;
    btn.textContent = "Opening checkout";
    fetch(api + "/checkout" + (testMode ? "?mode=test" : ""), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: cart.map(function (l) { return { slug: l.slug, quantity: l.qty }; }) }),
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (res.ok && res.data.url) { location.href = res.data.url; return; }
        if (res.data.unavailable && res.data.unavailable.length) {
          cart = cart.filter(function (l) { return res.data.unavailable.indexOf(l.slug) === -1; });
          save();
        }
        notice2 = res.data.error || "Checkout is not available right now. Please try again.";
        render();
      })
      .catch(function () {
        notice2 = "Checkout could not be reached. Please check your connection and try again.";
        render();
      });
  }

  var cartLink = document.querySelector("[data-cart]");
  if (cartLink) cartLink.addEventListener("click", function (e) { e.preventDefault(); openCart(); });

  if (product && addBtn) {
    var item = {
      slug: product.getAttribute("data-product"),
      title: product.getAttribute("data-title"),
      image: product.getAttribute("data-image"),
      price: Number(product.getAttribute("data-price")) || 0,
    };
    var available = true;
    addBtn.addEventListener("click", function () {
      if (!available) { location.href = base + "contact.html"; return; }
      var q = parseInt((document.querySelector("[data-qty]") || {}).value || "1", 10);
      add(item, q >= 1 ? q : 1);
      openCart();
    });
  }

  // Stripe decides what is for sale and at what price.
  fetch(api + "/catalog")
    .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(function (d) {
      catalog = d.items || {};
      if (product && addBtn && !catalog[item.slug]) {
        available = false;
        addBtn.textContent = "Ask about this print";
      }
      if (drawer.classList.contains("is-open")) render();
    })
    .catch(function () {});

  // Back from Stripe.
  var order = /[?&]order=(thanks|cancelled)/.exec(location.search);
  if (order) {
    if (order[1] === "thanks") {
      cart = []; save();
      notice2 = "Thank you. Your order is in, and a receipt is on its way to your email.";
      openCart();
    }
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
  }
  render();
})();
