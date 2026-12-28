// Only production requests fixed paths. No IDs, cookies or cross-page storage.
(() => {
  if (location.hostname !== "heimaeden.com" || navigator.doNotTrack === "1" ||
      navigator.globalPrivacyControl || !window.fetch) return;
  const { signals, promo } = {{ . | jsonify | safeJS }};
  const allowed = new Set(signals);
  const products = Object.keys(promo.products);
  const page = products.find(p => ["/" + p, "/" + p + "/"].includes(location.pathname));
  const keys = ["utm_source", "utm_medium", "utm_campaign"];
  const params = new URLSearchParams(location.search);
  // Accept an entire known tuple. Never forward incoming strings or extra fields.
  const match = Object.entries(promo.channels).find(([, tags]) =>
    tags.length === keys.length && keys.every((key, i) =>
      params.getAll(key).length === 1 && params.get(key) === tags[i]));
  const channel = match?.[0] || (keys.some(k => params.has(k)) ? "other" : "untagged");

  function send(name) {
    fetch("/signals/" + name + ".txt", {
      credentials: "omit", referrerPolicy: "no-referrer",
      cache: "no-store", keepalive: true, mode: "same-origin"
    }).catch(() => {});
  }

  // One event of each kind per product page load. Legacy counters keep raw clicks.
  const recorded = new Set();
  function mark(event) {
    if (!page || !promo.events.includes(event) || recorded.has(event)) return;
    recorded.add(event);
    send([page, channel, event].join("/"));
  }
  function count(name) {
    if (!allowed.has(name)) return;
    send(name);
    if (page && name === promo.products[page]) mark("demo");
  }
  window.studioCount = count;

  function productOf(link) {
    return link.closest("[data-product]")?.dataset.product || page;
  }
  const entries = ["/products/", ...products.map(p => "/" + p + "/")];
  for (const link of document.links) {
    const store = link.hostname === "chromewebstore.google.com" && products.includes(productOf(link));
    const internal = match && !page && link.origin === location.origin && !link.search &&
      entries.includes(link.pathname) && link.pathname !== location.pathname;
    if (!store && !internal) continue;
    const url = new URL(link.href);
    const tags = match?.[1] || ["heimaeden", "referral", page ? "product_page" : "catalog"];
    keys.forEach((key, i) => url.searchParams.set(key, tags[i]));
    link.href = url.href;
  }

  if (page) {
    mark("view");
    const pricing = document.querySelector(".pricing-grid");
    if (pricing && window.IntersectionObserver) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          mark("pricing");
          observer.disconnect();
        }
      });
      observer.observe(pricing);
    }
  }

  function onClick(e) {
    if (e.defaultPrevented || (e.type === "auxclick" && e.button !== 1)) return;
    const link = e.target.closest("a[href]");
    if (!link) return;
    if (link.hostname === "chromewebstore.google.com" || link.hostname === "www.creem.io") {
      const product = productOf(link);
      const event = link.hostname === "www.creem.io" ? "pro" : "store";
      count(product + "-" + event);
      if (product === page) mark(event);
    } else if (link.id === "primary-install-cta" ||
        (link.origin === "https://apps.shopify.com" && link.pathname.replace(/\/$/, "") === "/payout-reconciler-1")) {
      count(link.protocol === "mailto:" ? "early-access" : "shopify-store");
    } else if (link.pathname.startsWith("/payout-reconciler/samples/")) {
      count("export");
    } else if (link.pathname === "/games/") {
      count("games");
    }
  }
  document.addEventListener("click", onClick);
  document.addEventListener("auxclick", onClick);
})();
