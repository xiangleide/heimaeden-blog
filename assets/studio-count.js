// No visitor IDs or storage. Only production can request a fixed counter path.
(() => {
  if (location.hostname !== "heimaeden.com" || navigator.doNotTrack === "1" ||
      navigator.globalPrivacyControl || !window.fetch) return;
  const allowed = new Set({{ . | jsonify | safeJS }});
  function count(name) {
    if (!allowed.has(name)) return;
    fetch("/signals/" + name + ".txt", {
      credentials: "omit", referrerPolicy: "no-referrer",
      cache: "no-store", keepalive: true, mode: "same-origin"
    }).catch(() => {});
  }
  window.studioCount = count;
  document.addEventListener("click", e => {
    const link = e.target.closest("a[href]");
    if (!link || e.defaultPrevented) return;
    if (link.hostname === "chromewebstore.google.com" || link.hostname === "www.creem.io") {
      const product = link.closest("[data-product]")?.dataset.product || location.pathname.split("/")[1];
      count(product + (link.hostname === "www.creem.io" ? "-pro" : "-store"));
    } else if (link.id === "primary-install-cta") {
      count(link.protocol === "mailto:" ? "early-access" : "shopify-store");
    } else if (link.pathname.startsWith("/payout-reconciler/samples/")) {
      count("export");
    } else if (link.pathname === "/games/") {
      count("games");
    }
  });
})();
