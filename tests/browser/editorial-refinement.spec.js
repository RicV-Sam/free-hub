const { test, expect } = require("@playwright/test");
const { homePicks, referenceDate } = require('./editorial-source-fixture.js');
const hasReviewed = homePicks.length > 0;
const routes = ["/", "/competitions/", "/competition/cadbury-made-to-share-2026/", "/best-competitions-south-africa-this-month/", "/free-stuff-south-africa/"];

test.beforeEach(async ({ page }) => {
  await page.route("**/scripts.scriptwrapper.com/**", route => route.abort());
  await page.route("**/firebase-config.json", route => route.fulfill({ status: 404, body: "Local layout test" }));
  await page.clock.install({ time: new Date(`${referenceDate}T10:00:00Z`) });
});

for (const width of [320, 390, 768, 1024, 1440]) test(`five editorial surfaces reflow at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  for (const route of routes) {
    await page.goto(route);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('a[href="#main-content"]')).toHaveCount(1);
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(node => {
      const box = node.getBoundingClientRect();
      return box.width && box.right > innerWidth + 1 && !node.closest('.table-scroll');
    }).map(node => `${node.tagName}.${node.className}`));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: ${overflow.join(', ')}`).toBe(true);
    if (width <= 900) {
      await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeHidden();
    }
    if (route === "/" && width === 390) {
      const recommendation = page.locator(hasReviewed ? ".editorial-pick" : "[data-editorial-fallback]").first();
      expect((await recommendation.boundingBox()).y).toBeLessThan(844);
      if (await page.locator(".airtime-dash-promo").count()) {
        expect((await recommendation.boundingBox()).y).toBeLessThan((await page.locator(".airtime-dash-promo").boundingBox()).y);
      }
    }
    if (route === "/competitions/" && width === 390) {
      const search = await page.getByRole("searchbox").boundingBox();
      expect(search.y + search.height).toBeLessThan(844);
      expect((await page.locator("#competitionsGrid article").first().boundingBox()).y).toBeLessThan(844);
    }
    if (route.includes("/competition/")) {
      await expect(page.locator(".competition-detail__media > img")).toHaveCount(1);
      const decision = await page.locator(".detail-decision").boundingBox();
      const image = await page.locator(".competition-detail__media").boundingBox();
      expect(decision.y + decision.height).toBeLessThan(image.y);
    }
  }
});

test("mobile competition browsing retains separate discovery and lower game promotions", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/competitions/", "/free-competitions/", "/win-airtime-competitions-south-africa/"]) {
    await page.goto(route);
    await expect(page.locator("#loadingState")).toBeHidden();
    const grid = await page.locator("#competitionsGrid").boundingBox();
    if (await page.locator(".airtime-dash-promo").count()) {
      await expect(page.locator(".airtime-dash-promo")).toHaveCount(1);
      expect((await page.locator(".airtime-dash-promo").boundingBox()).y).toBeGreaterThanOrEqual(grid.y + grid.height);
      await expect(page.locator(".airtime-dash-promo a")).toHaveAttribute("href", "/play/airtime-dash/");
    }
    if (route === "/competitions/") {
      const pending = page.getByRole("complementary", { name: "Unverified competition discovery" });
      await expect(pending).toContainText("Unconfirmed leads, separate from verified listings.");
      const link = pending.getByRole("link");
      await expect(link).toHaveAttribute("href", "/unverified-competitions/");
      await link.focus();
      await expect(link).toBeFocused();
      await expect(page.locator(".under-review-callout")).toHaveCount(1);
      expect((await page.locator(".under-review-callout").boundingBox()).y).toBeGreaterThanOrEqual(grid.y + grid.height);
    }
  }
});

test("menu and category disclosure work with keyboard and preserve destinations", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/competitions/");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await menu.focus(); await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const nav = page.getByRole("navigation", { name: "Primary navigation", exact: true });
  await expect(nav.getByRole("link")).toHaveCount(require("../../shared/offer-data.js").isOfferFeatureEnabled(process.env.FREEHUB_ENABLE_OFFERS) ? 9 : 8);
  await expect(nav.getByRole("link", { name: "Competitions", exact: true })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape"); await expect(menu).toBeFocused();
  await expect(nav).toBeHidden();
  await page.locator(".more-categories summary").focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("navigation", { name: "More competition categories" })).toBeVisible();
  await page.locator('#categoryFilters > a[href="/category/cash/"]').click();
  await expect(page).toHaveURL(/\/category\/cash\/$/);
  await expect(page.locator('#categoryFilters a[aria-current="page"]')).toHaveText("Cash");
});

test("search handles empty results and a failed feed leaves useful static listings", async ({ page }) => {
  await page.goto("/competitions/");
  await page.getByRole("searchbox").fill("not-a-real-competition");
  await expect(page.locator("#resultsSummary")).toHaveText("Showing 0 competitions");
  await expect(page.locator("#emptyState")).toBeVisible();
  await page.route("**/app-data/browser-competitions.json", route => route.abort());
  await page.reload();
  await expect(page.locator("#errorState")).toBeVisible();
  expect(await page.locator("#competitionsGrid article").count()).toBeGreaterThan(0);
});

test("delayed regeneration removes overdue picks at South African midnight", async ({ page }) => {
  const finalReviewDate = homePicks.map(pick => pick.validThrough).sort().at(-1) || "2026-10-21";
  await page.clock.setFixedTime(new Date(`${finalReviewDate}T21:59:30Z`));
  await page.goto("/");
  const survivingPicks = homePicks.filter(pick => pick.validThrough >= finalReviewDate);
  await expect(page.locator("[data-editorial-pick]")).toHaveCount(survivingPicks.length);
  const expectedCompetitions = survivingPicks.filter(pick => pick.kind === "competition");
  const itemList = page.locator("#structured-data-itemlist");
  await expect(itemList).toHaveCount(expectedCompetitions.length ? 1 : 0);
  if (expectedCompetitions.length) {
    const schema = JSON.parse(await itemList.textContent());
    expect(schema.itemListElement.map(({ url, position }) => ({ url, position }))).toEqual(
      expectedCompetitions.map((pick, index) => ({
        url: getCompetitionAbsoluteUrl(pick.record), position: index + 1,
      }))
    );
  }
  await page.clock.setFixedTime(new Date(`${finalReviewDate}T22:00:01Z`));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(page.locator("[data-editorial-pick]")).toHaveCount(0);
  await expect(page.locator("[data-editorial-fallback]")).toBeVisible();
  await expect(itemList).toHaveCount(0);
  await page.goto("/best-competitions-south-africa-this-month/");
  await expect(page.locator("[data-editorial-pick]")).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-10-31T10:00:00Z"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator('tr[data-closing-date="2026-10-30"]')).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2027-01-01T10:00:00Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(page.locator("[data-current-comparison]")).toBeHidden();
  await expect(page.locator("[data-comparison-empty]")).toBeVisible();
});

// Exercise a date-only record rendered as active in this build, including dated CI builds.
const dateOnlyDetail = require("../../app-data/browser-competitions.json").find(row =>
  row.closingDate && !row.closingAt && !row.closingTimeLabel && row.image?.includes("/assets/")
);
const { formatDate, getCompetitionAbsoluteUrl } = require("../../shared/page-data.js");

test("date-only detail stays open on closing day and becomes an archive on return", async ({ page }) => {
  expect(dateOnlyDetail, "The build must contain a date-only active detail").toBeTruthy();
  const { id, closingDate } = dateOnlyDetail;
  await page.clock.setFixedTime(new Date(closingDate + "T21:59:30Z"));
  await page.goto("/competition/" + id + "/");
  await expect(page.locator("[data-active-entry]")).toBeVisible();
  await page.clock.setFixedTime(new Date(closingDate + "T22:00:01Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(page.locator("[data-active-entry]")).toBeHidden();
  await expect(page.locator("[data-runtime-closed]")).toBeVisible();
  await expect(page.locator(".hero__closing")).toContainText("Closed " + formatDate(closingDate));
  await expect(page.locator("[data-runtime-closed]").getByRole("link", { name: /Browse/ }).first()).toBeVisible();
});

test("missing artwork retains readable decision facts and an official action", async ({ page }) => {
  expect(dateOnlyDetail).toBeTruthy();
  const imagePath = new URL(dateOnlyDetail.image, "https://freehub.co.za").pathname;
  const failedImage = page.waitForEvent("requestfailed", request => new URL(request.url()).pathname === imagePath);
  await page.route(url => url.pathname === imagePath, route => route.abort());
  await page.goto("/competition/" + dateOnlyDetail.id + "/");
  await page.locator(".competition-detail__media").scrollIntoViewIfNeeded();
  await failedImage;
  await expect(page.locator(".detail-decision")).toContainText("Eligibility");
  await expect(page.locator("[data-active-entry]")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("JavaScript-disabled pages retain navigation, absolute dates, source checks and resources", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route("**/scripts.scriptwrapper.com/**", route => route.abort());
  for (const route of routes) {
    await page.goto(route);
    await expect(page.getByRole("navigation", { name: "Primary navigation", exact: true })).toBeVisible();
    await expect(page.locator(".hero__updated")).toContainText(/compiled/i);
    await expect(page.locator("body")).not.toContainText("Ends today");
  }
  await context.close();
});

test("200 percent text enlargement reflows without page-wide overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of routes) {
    await page.goto(route);
    await page.evaluate(() => {
      const sizes = [...document.querySelectorAll('body *')].map(node => [node, parseFloat(getComputedStyle(node).fontSize)]);
      sizes.forEach(([node, size]) => { if (Number.isFinite(size)) node.style.fontSize = `${size * 2}px`; });
    });
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(node => {
      const box = node.getBoundingClientRect();
      return box.width && box.right > innerWidth + 1 && !node.closest('.table-scroll');
    }).map(node => `${node.tagName}.${node.className}`));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: ${overflow.join(', ')}`).toBe(true);
  }
});

test("reduced motion and secondary button contrast remain readable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/free-stuff-south-africa/");
  const link = page.getByRole("link", { name: "Free-entry Competitions", exact: true });
  await expect(link).toHaveCSS("color", "rgb(15, 118, 110)");
  await expect(link).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await link.evaluate(node => parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThan(0.001);
  await page.goto("/competition/cadbury-made-to-share-2026/");
  await expect(page.locator(".competition-image-disclosure")).toHaveCSS("color", "rgb(71, 85, 105)");
  await expect(page.locator(".competition-image-disclosure a")).toHaveCSS("color", "rgb(15, 118, 110)");
});

test("revised navigation and resource links retain existing analytics events", async ({ page }) => {
  await page.goto("/free-stuff-south-africa/");
  await page.evaluate(() => { window.__refinementEvents = []; window.gtag = (...args) => window.__refinementEvents.push(args); });
  const source = page.locator('a.free-resource-card__link[data-content-id="resource-childrens-books-book-dash"]');
  await source.evaluate(link => link.addEventListener("click", event => event.preventDefault(), { once: true }));
  await source.click();
  expect(await page.evaluate(() => window.__refinementEvents)).toEqual([
    ["event", "official_source_click", expect.objectContaining({ entity_kind: "resource", page_type: "free_stuff_parent", content_id: "resource-childrens-books-book-dash" })],
  ]);
  await page.goto("/competitions/");
  await page.evaluate(() => { window.__refinementEvents = []; window.gtag = (...args) => window.__refinementEvents.push(args); });
  const category = page.locator('#categoryFilters > a[href="/category/cash/"]');
  await category.evaluate(link => link.addEventListener("click", event => event.preventDefault(), { once: true }));
  await category.click();
  expect(await page.evaluate(() => window.__refinementEvents)).toEqual([
    ["event", "category_filter_click", expect.objectContaining({ filter_label: "Cash", destination_path: "/category/cash/" })],
  ]);
});
