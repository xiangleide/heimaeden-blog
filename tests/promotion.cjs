// All page traffic is intercepted and served from the supplied Hugo build.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { channels, products, events } = require("../data/promotion.json");
const root = path.resolve(process.argv[2]);
const origin = "https://heimaeden.com";
const store = 'a[href^="https://chromewebstore.google.com/"]';
const pro = 'a[href^="https://www.creem.io/"]';
const utm = tags => new URLSearchParams({
  utm_source: tags[0], utm_medium: tags[1], utm_campaign: tags[2]
}).toString();

async function verify(browser) {
  const context = await browser.newContext({serviceWorkers: "block"});
  const errors = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (![origin, "http://localhost"].includes(url.origin)) return route.abort();
    const file = path.join(root, url.pathname, url.pathname.endsWith("/") ? "index.html" : "");
    if (!fs.existsSync(file)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({path: file});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    const opt = new URLSearchParams(location.search).get("opt");
    if (opt) Object.defineProperty(navigator, opt, {value: opt === "doNotTrack" ? "1" : true});
    const original = window.fetch;
    window.calls = [];
    window.fetch = (url, opts) => {
      window.calls.push({url, opts});
      return original(url, opts);
    };
    // Cancel navigation after the app's delegated click handler.
    window.addEventListener("click", e => {
      if (e.target.closest('a[target="_blank"], #primary-install-cta, a[download]')) e.preventDefault();
    });
  });
  const calls = () => page.evaluate(() => window.calls.map(c => c.url));
  for (const [product, demo] of Object.entries(products)) {
    const base = origin + "/" + product + "/";
    for (const [channel, tags] of Object.entries(channels)) {
      for (const event of events) {
        assert.equal(fs.readFileSync(path.join(root, "signals", product, channel, event + ".txt"), "utf8"), "ok");
      }
      const query = tags.length ? "?" + utm(tags) + "&extra=hidden"
        : channel === "other" ? "?utm_source=hidden" : "";
      await page.goto(base + query + (channel === "extension" ? "#pricing" : ""));
      assert.ok((await calls()).includes(`/signals/${product}/${channel}/view.txt`));
      const hrefs = await page.locator(store).evaluateAll(links => links.map(a => a.href));
      assert.equal(hrefs.length, 2);
      for (const href of hrefs) {
        assert.equal(new URL(href).search.slice(1), utm(tags.length ? tags : ["heimaeden", "referral", "product_page"]));
      }
      assert.equal(new URL(await page.locator(pro).getAttribute("href")).search, "");
      if (channel === "extension") {
        await page.waitForFunction(() => window.calls.some(c => c.url.endsWith("/pricing.txt")));
      }
    }
    await page.goto(base + "?" + utm(channels.devto) + "&utm_source=hidden");
    assert.ok((await calls()).includes(`/signals/${product}/other/view.txt`));
    assert.ok(!(await page.locator(store).first().getAttribute("href")).includes("hidden"));
    await page.goto(base + "?" + utm(channels.devto));
    const control = page.locator(product === "classsnip" ? "#mapped-code" : "#save-workspace");
    await control.click();
    await control.click();
    await page.locator(store).first().click();
    await page.locator(store).last().click();
    await page.locator(pro).click();
    await page.locator(pro).click();
    await page.evaluate(() => window.studioCount("not-allowed"));
    await page.waitForFunction(() => window.calls.some(c => c.url.endsWith("/pricing.txt")));
    const sent = await calls();
    for (const event of events) {
      assert.equal(sent.filter(url => url === `/signals/${product}/devto/${event}.txt`).length, 1, event);
    }
    assert.equal(sent.filter(url => url === "/signals/" + demo + ".txt").length, 1);
    assert.equal(sent.filter(url => url === "/signals/" + product + "-store.txt").length, 2);
    assert.equal(sent.filter(url => url === "/signals/" + product + "-pro.txt").length, 2);
    assert.equal(sent.length, events.length + 5);
    assert.ok(await page.evaluate(() => window.calls.every(({opts}) =>
      opts.referrerPolicy === "no-referrer" && opts.credentials === "omit" && opts.mode === "same-origin")));
    for (const opt of ["globalPrivacyControl", "doNotTrack", ""]) {
      await page.goto((opt ? base : base.replace(origin, "http://localhost")) + "?" + utm(channels.devto) + "&opt=" + opt);
      await control.click();
      await page.locator(store).first().click();
      assert.deepEqual(await calls(), []);
      assert.equal(new URL(await page.locator(store).first().getAttribute("href")).search, "");
    }
  }
  // Exercise the three newsletter landing links without unrelated query parameters.
  for (const channel of ["tailwindweekly", "frontendfocus", "consoledev"]) {
    const fragment = channel === "consoledev" ? "#video" : "";
    await page.goto(origin + "/classsnip/?" + utm(channels[channel]) + fragment);
    if (fragment) assert.ok(await page.locator("#video video").isVisible());
    await page.locator("#mapped-code").click();
    await page.locator(store).first().click();
    await page.locator(pro).click();
    await page.waitForFunction(() => window.calls.some(c => c.url.endsWith("/pricing.txt")));
    assert.deepEqual((await calls()).filter(u => u.startsWith("/signals/classsnip/")).sort(),
      events.map(e => `/signals/classsnip/${channel}/${e}.txt`).sort());
  }
  const shopifyUrl = "https://apps.shopify.com/payout-reconciler-1";
  await page.goto(origin + "/");
  assert.ok((await page.locator('a.studio-card[href="/payout-reconciler/"]').textContent()).includes("Live on Shopify App Store"));
  await page.goto(origin + "/?" + utm(channels.hn));
  await page.locator('a.studio-card[href*="/classsnip/"]').click();
  assert.ok((await calls()).includes("/signals/classsnip/hn/view.txt"));
  await page.goto(origin + "/products/");
  const catalogShopify = page.locator(`#shopify-apps a[href="${shopifyUrl}"]`);
  assert.equal(await catalogShopify.count(), 1);
  assert.ok((await page.locator("#shopify-apps .hm-badge-live").textContent()).includes("Live on Shopify App Store"));
  assert.equal(await page.locator('#shopify-apps a[href="/payout-reconciler/tool/"]').count(), 1);
  await page.locator('[data-product="tabdock"] ' + store).click();
  await catalogShopify.click();
  assert.equal(new URL(await catalogShopify.getAttribute("href")).search, "");
  assert.deepEqual(await calls(), ["/signals/tabdock-store.txt", "/signals/shopify-store.txt"]);
  await page.goto(origin + "/payout-reconciler/");
  assert.equal(await page.locator("#primary-install-cta").getAttribute("href"), shopifyUrl);
  await page.locator("#primary-install-cta").click();
  await page.locator("a[download]").first().click();
  assert.deepEqual(await calls(), ["/signals/shopify-store.txt", "/signals/export.txt"]);
  await page.goto(origin + "/payout-reconciler/a2x-alternative/");
  const a2xShopify = page.locator(`a[href="${shopifyUrl}"]`);
  assert.equal(await a2xShopify.count(), 1);
  await a2xShopify.click();
  assert.equal(new URL(await a2xShopify.getAttribute("href")).search, "");
  assert.deepEqual(await calls(), ["/signals/shopify-store.txt"]);
  for (const pagePath of ["/products/", "/payout-reconciler/a2x-alternative/"]) {
    for (const opt of ["globalPrivacyControl", "doNotTrack", ""]) {
      const target = (opt ? origin : "http://localhost") + pagePath + (opt ? "?opt=" + opt : "");
      await page.goto(target);
      await page.locator(`a[href="${shopifyUrl}"]`).click();
      assert.deepEqual(await calls(), []);
    }
  }
  const noJsContext = await browser.newContext({javaScriptEnabled: false, serviceWorkers: "block"});
  await noJsContext.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.join(root, url.pathname, url.pathname.endsWith("/") ? "index.html" : "");
    return fs.existsSync(file) ? route.fulfill({path: file}) : route.abort();
  });
  const noJsPage = await noJsContext.newPage();
  for (const [p, sel] of [
    ["/payout-reconciler/", "#primary-install-cta"],
    ["/products/", `#shopify-apps a[href="${shopifyUrl}"]`],
    ["/payout-reconciler/a2x-alternative/", `a[href="${shopifyUrl}"]`]
  ]) {
    await noJsPage.goto(origin + p);
    assert.equal(await noJsPage.locator(sel).getAttribute("href"), shopifyUrl);
    assert.ok(await noJsPage.locator(sel).isVisible());
  }
  await noJsContext.close();
  assert.deepEqual(errors, []);
  console.log("Both products, all channel paths, CTA links, deduplication, legacy events and privacy checks passed.");
}

(async () => {
  const browser = await chromium.launch({headless: true, channel: "chrome"});
  try { await verify(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
