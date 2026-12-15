const { test, expect } = require("@playwright/test");

const packages = [
  ["featured", "Featured competition", 450, "7 days"],
  ["social", "Featured + social", 750, "7 days"],
  ["category", "Category sponsorship", 1500, "1 month"],
  ["article", "Sponsored article", 1200, "Per article"],
];

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, route => route.abort());
});

test("the rate card, campaign briefs and structured offers agree without JavaScript", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, route => route.abort());
    await page.goto("/advertise/");
    await expect(page.locator("h1")).toHaveText("Advertise on FreeHub");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://freehub.co.za/advertise/");
    await expect(page.locator("[data-rate-action=free]")).toHaveAttribute("href", "/submit-a-competition/");
    await expect(page.locator(".rates-free h3")).toContainText("Free");
    await expect(page.locator("button[data-rate-action]:visible")).toHaveCount(0);
    const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
    const service = schemas.map(raw => JSON.parse(raw)).find(row => row["@type"] === "Service");
    expect(service.offers).toHaveLength(packages.length);
    await expect(page.locator(".rates-item")).toHaveCount(packages.length);
    for (const [id, name, price, duration] of packages) {
      const row = page.locator("#" + id);
      const amount = "R" + price.toLocaleString("en-GB");
      await expect(row.locator("h3")).toHaveText(name);
      await expect(row.locator("strong")).toHaveText(amount);
      await expect(row.locator(".rates-price span")).toHaveText(duration);
      const draft = new URL(await row.locator("a").getAttribute("href"));
      expect(draft.protocol + draft.pathname).toBe("mailto:hello@freehub.co.za");
      expect(draft.searchParams.get("subject")).toContain(name);
      const body = draft.searchParams.get("body");
      for (const text of [name, amount, duration, "Preferred dates", "Official campaign link", "Terms and conditions"]) {
        expect(body).toContain(text);
      }
      expect(service.offers).toContainEqual(expect.objectContaining({
        price, priceCurrency: "ZAR", url: "https://freehub.co.za/advertise/#" + id,
      }));
    }
  } finally {
    await page.close();
  }
});

test("enquiry and print options work with or without analytics and clipboard access", async ({ page }) => {
  await page.goto("/advertise/");
  await page.evaluate(() => {
    window.print = () => { window.didPrint = true; };
    window.rateEvents = [];
    window.gtag = (command, name, params) => {
      if (command === "event" && name.startsWith("advertising_")) window.rateEvents.push({ name, params });
    };
    window.dataLayer.push(["consent", "update", { analytics_storage: "denied" }]);
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async value => { window.copied = value; },
    } });
    document.addEventListener("click", e => {
      if (e.target.closest("a")) e.preventDefault();
    }, true);
  });
  await page.locator("#social button").click();
  expect(await page.evaluate(() => window.copied)).toContain("Featured + social (7 days, R750)");
  await expect(page.locator("#social [role=status]")).toContainText("Brief copied");
  await page.locator("#featured a").click();
  expect(await page.evaluate(() => window.rateEvents)).toEqual([]);
  await page.evaluate(() => {
    window.dataLayer.push(["consent", "update", { analytics_storage: "granted" }]);
  });
  await page.locator("#category a").click();
  await page.locator("#article button").click();
  await page.locator("[data-rate-action=print]").click();
  expect(await page.evaluate(() => window.didPrint)).toBe(true);
  await page.locator("[data-rate-action=free]").click();
  const events = await page.evaluate(() => window.rateEvents);
  expect(events.map(e => [e.name, e.params.placement])).toEqual([
    ["advertising_email_click", "category"], ["advertising_brief_copy", "article"],
    ["advertising_print_click", "general"], ["advertising_free_click", "general"],
  ]);
  for (const e of events) {
    expect(e.params).toEqual({ send_to: "G-23P37R20FY", page_type: "advertising", placement: expect.any(String), transport_type: "beacon" });
  }
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("unavailable"); }; });
  await page.locator("#featured button").click();
  await expect(page.locator("#featured textarea")).toHaveValue(/Featured competition \(7 days, R450\)/);
});

test("the rate card fits narrow screens and prints without navigation or action buttons", async ({ page }) => {
  await page.goto("/advertise/");
  for (const width of [320, 390, 768, 1360]) {
    await page.setViewportSize({ width, height: 840 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.locator(".rates-page").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.locator(".rates-hero img")).toBeVisible();
  }
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".rates-print-line")).toBeVisible();
  await expect(page.locator(".rates-price:visible")).toHaveCount(4);
  await expect(page.locator("[data-rate-action=print]:visible, .rates-actions:visible, footer:visible")).toHaveCount(0);
});
