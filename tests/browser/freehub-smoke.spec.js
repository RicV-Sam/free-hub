const { expect, test } = require("@playwright/test");
const { createOpportunityRouteRenderer } = require("../../scripts/lib/opportunity-route-renderer.js");
const opportunityFixture = require("../../data/opportunities.json")[0];
const current = require("../../scripts/lib/current-content-baseline.js").getCurrentContentBaseline();
const opportunityDetailStatus = slug => current.detailOpportunities.some(record => record.slug === slug) ? 200 : 404;
const activeOpportunity = current.publicOpportunities[0] || null;
const currentSamplesCount = current.samples.length + current.testing.length;
const medicalSampleActive = current.samples.some(row => row.id === opportunityFixture.id);
const activeExit = activeOpportunity ? `/out/opportunity/${activeOpportunity.slug}/` : null;
const opportunitiesEnabled = process.env.FREEHUB_ENABLE_OPPORTUNITIES === "true";
const offersEnabled = process.env.FREEHUB_ENABLE_OFFERS === "true";
const offerData = require('../../shared/offer-data.js');
const activeOffers = offersEnabled ? require('../../data/offers.json').filter(row => offerData.isPublicOffer(row, { asOfDate: process.env.FREEHUB_AS_OF_DATE || process.env.FREEHUB_BUILD_DATE || new Date().toISOString().slice(0, 10) })) : [];
const activeCoupon = activeOffers.find(row => row.type === 'coupon');
// Grocery price checks use a retailer handoff instead of the standard offer feedback form.
const groceryPriceIds = new Set(require('../../data/grocery-savings.json').priceChecks.map(price => price.offerId));
const activeOffer = activeCoupon || activeOffers.find(row => !groceryPriceIds.has(row.id));
const sharedData = require("../../shared/page-data.js");
const { homePicks } = require('./editorial-source-fixture.js');
const hasReviewedHome = homePicks.length > 0;
const publishedResources = require("../../data/free-resources.json").filter(require("../../scripts/lib/free-resource-publication.js").isPublishedFreeResource);
const reviewedSampleResources = publishedResources.filter(record => record.category === "samples");
const reviewedVoucherResources = require("../../data/free-resources.json").filter(record => ["absa-advantage-meal-vouchers", "kauai-app-birthday-reward", "spur-r50-birthday-voucher", "western-cape-jobseeker-travel-voucher", "bootlegger-app-registration-coffee", "telkom-customer-referral-credit"].includes(record.id) && record.verificationStatus === "verified" && ["active", "manual_check"].includes(record.availability) && record.reviewDueAt >= (process.env.FREEHUB_BUILD_DATE || sharedData.getSouthAfricanDate()));
const RELEASE_ASSET_VERSION = "20260901-native-ads-v1";
const GUEST_ADS_LOADER_SRC = "/shared/guest-ads.js?v=20260917-account-save-v2";
const JOURNEY_SRC = "https://scripts.scriptwrapper.com/tags/db39d7ff-ec0e-46b2-9797-bad57ea1954f.js";
const OUTBOUND_HANDOFF_SRC = `/shared/outbound-handoff.js?v=${RELEASE_ASSET_VERSION}`;

const ADSTERRA_NATIVE_BANNER_SRC = "https://pl31128445.profitableratecpmnetwork.com/c58e199012d4b578b7353f3e72a231f7/invoke.js";
const ADSTERRA_NATIVE_BANNER_CONTAINER = "container-c58e199012d4b578b7353f3e72a231f7";
const ADSTERRA_ARCHIVE_SCRIPTS = Object.freeze({
  popunder: "https://pl30713595.effectivecpmnetwork.com/51/4f/11/514f11fd1c975eebb82034a3a019787a.js",
  socialBar: "https://pl30713596.effectivecpmnetwork.com/5e/fa/1d/5efa1d12d7d4dfb40f2bf1a6ae3d645f.js",
});

const MOCK_MEMBER = Object.freeze({
  uid: "freehub-test-member",
  email: "member@example.test",
  displayName: "Freehub Test Member",
  photoURL: null,
  providerData: [],
});

async function disableFirebase(page) {
  await page.route("**/firebase-config.json", (route) => route.fulfill({ status: 404, body: "Not configured in regression tests" }));
}

async function mockFirebaseAuth(
  page,
  { signedIn = false, enabledAuthProviders = [], providerSigninUser = null, authDelayMs = 0, manualAuth = false } = {}
) {
  await page.unroute("**/firebase-config.json");
  await page.addInitScript(({ initialUser, popupUser, callbackDelay, manualResolution }) => {
    const persistedUser = window.sessionStorage.getItem("freehubTestAuthUser");
    window.__freehubTestAuthUser = persistedUser ? JSON.parse(persistedUser) : initialUser;
    window.__freehubProviderSigninUser = popupUser;
    window.__freehubAuthDelayMs = callbackDelay;
    window.__freehubManualAuth = manualResolution;
    window.__freehubAuthCallbacks = [];
    window.__freehubFirestoreWrites = [];
    window.__freehubEmitAuth = (user) => {
      window.__freehubTestAuthUser = user;
      if (user) {
        window.sessionStorage.setItem("freehubTestAuthUser", JSON.stringify(user));
      } else {
        window.sessionStorage.removeItem("freehubTestAuthUser");
      }
      window.__freehubAuthCallbacks.slice().forEach((callback) => callback(user));
    };
  }, {
    initialUser: signedIn ? MOCK_MEMBER : null,
    popupUser: providerSigninUser,
    callbackDelay: authDelayMs,
    manualResolution: manualAuth,
  });

  await page.route("**/firebase-config.json", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      apiKey: "freehub-test-api-key",
      authDomain: "freehub-test.firebaseapp.com",
      projectId: "freehub-test",
      appId: "freehub-test-app",
      enabledAuthProviders,
    }),
  }));

  const moduleHeaders = { "access-control-allow-origin": "*" };
  await page.route("**/firebase-app.js", (route) => route.fulfill({
    contentType: "application/javascript",
    headers: moduleHeaders,
    body: `
      const apps = [];
      export function getApps() { return apps; }
      export function initializeApp(config) {
        const app = { config };
        apps.push(app);
        return app;
      }
    `,
  }));
  await page.route("**/firebase-auth.js", (route) => route.fulfill({
    contentType: "application/javascript",
    headers: moduleHeaders,
    body: `
      export class GoogleAuthProvider { addScope() {} }
      export class FacebookAuthProvider { addScope() {} }
      export function getAuth(app) { return { app }; }
      export function onAuthStateChanged(auth, callback) {
        globalThis.__freehubAuthCallbacks.push(callback);
        const delay = Number(globalThis.__freehubAuthDelayMs) || 0;
        if (globalThis.__freehubManualAuth) {
          // The test resolves auth after checking the pending state, independent of CI scheduling.
        } else if (delay > 0) {
          setTimeout(() => callback(globalThis.__freehubTestAuthUser), delay);
        } else {
          queueMicrotask(() => callback(globalThis.__freehubTestAuthUser));
        }
        return () => {
          globalThis.__freehubAuthCallbacks = globalThis.__freehubAuthCallbacks.filter((item) => item !== callback);
        };
      }
      export function isSignInWithEmailLink() { return false; }
      export async function signInWithPopup() {
        const user = globalThis.__freehubProviderSigninUser || globalThis.__freehubTestAuthUser;
        if (user) globalThis.__freehubEmitAuth(user);
        return { user };
      }
      export async function sendSignInLinkToEmail() {}
      export async function signInWithEmailLink() { return { user: globalThis.__freehubTestAuthUser }; }
      export async function signOut() { globalThis.__freehubEmitAuth(null); }
    `,
  }));
  await page.route("**/firebase-firestore.js", (route) => route.fulfill({
    contentType: "application/javascript",
    headers: moduleHeaders,
    body: `
      const missingDocument = () => ({ exists: () => false, data: () => ({}) });
      export function getFirestore(app) { return { app }; }
      export function collection(...path) { return { path }; }
      export function doc(...path) { return { path }; }
      export async function deleteDoc() {}
      export async function getDoc() { return missingDocument(); }
      export async function getDocs() { return { docs: [] }; }
      export function limit(value) { return { value }; }
      export function query(...parts) { return { parts }; }
      export async function runTransaction(db, update) {
        return update({ get: async () => missingDocument(), set() {} });
      }
      export function serverTimestamp() { return "test-timestamp"; }
      export async function setDoc(reference, data) {
        globalThis.__freehubFirestoreWrites.push({
          path: reference.path.filter((part) => typeof part === "string"),
          data,
        });
      }
      export function where(...parts) { return { parts }; }
    `,
  }));
}

async function resolveTestAuth(page, user) {
  await expect.poll(() => page.evaluate(() => window.__freehubAuthCallbacks?.length || 0)).toBeGreaterThan(0);
  await page.evaluate((value) => window.__freehubEmitAuth(value), user);
}

async function stubAdsterra(page) {
  const requests = { nativeBanner: 0, popunder: 0, socialBar: 0 };
  await page.route(ADSTERRA_NATIVE_BANNER_SRC, (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "access-control-allow-origin": "*" },
    body: "globalThis.__freehubNativeBannerExecutions = (globalThis.__freehubNativeBannerExecutions || 0) + 1;",
  }).finally(() => {
    requests.nativeBanner += 1;
  }));
  await page.route(ADSTERRA_ARCHIVE_SCRIPTS.popunder, (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "access-control-allow-origin": "*" },
    body: "globalThis.__freehubPopunderExecutions = (globalThis.__freehubPopunderExecutions || 0) + 1;",
  }).finally(() => {
    requests.popunder += 1;
  }));
  await page.route(ADSTERRA_ARCHIVE_SCRIPTS.socialBar, (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "access-control-allow-origin": "*" },
    body: "globalThis.__freehubSocialBarExecutions = (globalThis.__freehubSocialBarExecutions || 0) + 1;",
  }).finally(() => {
    requests.socialBar += 1;
  }));
  return requests;
}

async function expectCanonical(page, route) {
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://freehub.co.za${route}`);
}

async function readDataLayerEvents(page) {
  return page.evaluate(() =>
    (window.dataLayer || [])
      .filter((entry) => entry && entry[0] === "event")
      .map((entry) => [entry[0], entry[1], entry[2]])
  );
}

test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.setFixedTime(new Date(`${process.env.FREEHUB_AS_OF_DATE || process.env.FREEHUB_BUILD_DATE || sharedData.getSouthAfricanDate()}T10:00:00Z`));
  // Keep product checks deterministic and prevent production analytics writes.
  // Provider behaviour is verified separately with controlled and live probes.
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    if (url.hostname === "freehub.co.za" && route.request().resourceType() === "image") {
      const path = require("node:path"), fs = require("node:fs");
      const root = path.resolve(__dirname, "../..");
      const file = path.resolve(root, `.${decodeURIComponent(url.pathname)}`);
      if (path.relative(root, file).startsWith("..") || !fs.existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    }
    return route.abort();
  });
  await disableFirebase(page);
});

test("homepage navigation reaches canonical pillar routes", async ({ page }) => {
  // Keep site navigation checks independent of the external cookie dialog.
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find free stuff, savings and competitions in South Africa");
  await expectCanonical(page, "/");

  const startHere = page.getByRole("complementary", { name: "Explore Freehub", exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(startHere).toBeVisible();
  await expect(startHere.getByRole("link", { name: /^Free Stuff/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: hasReviewedHome ? "Worth a look this week" : "Keep exploring Freehub", exact: true })).toBeVisible();
  await expect(page.locator('[data-editorial-pick]')).toHaveCount(homePicks.length);
  for (const pick of homePicks) await expect(page.locator(`[data-editorial-pick="${pick.recordId}"]`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "What would you like to win?", exact: true })).toBeVisible();
  await startHere.getByRole("link", { name: /^Free Stuff/ }).evaluate((link) => {
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.click();
  });
  expect(await readDataLayerEvents(page)).toEqual(expect.arrayContaining([
    ["event", "homepage_discovery_click", expect.objectContaining({ destination_path: "/free-stuff-south-africa/", placement: "start_here" })],
  ]));

  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Competitions", exact: true }).click();
  await expect(page).toHaveURL(/\/competitions\/$/);
  await expectCanonical(page, "/competitions/");
  await page.goto("/competitions/?utm_source=regression-test&filter=free");
  await expectCanonical(page, "/competitions/");

  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Free Stuff" }).click();
  await expect(page).toHaveURL(/\/free-stuff-south-africa\/$/);
  await expectCanonical(page, "/free-stuff-south-africa/");
  await page.goto("/free-samples-south-africa/");
  await expectCanonical(page, "/free-samples-south-africa/");
  await page.goto("/free-online-courses-south-africa/");
  await expectCanonical(page, "/free-online-courses-south-africa/");
});

test("the old blog index sends visitors to the canonical guides collection", async ({ page }) => {
  const response = await page.request.get("/blog/");
  const html = await response.text();
  expect(response.ok()).toBe(true);
  expect(html).toContain('<meta http-equiv="refresh" content="0; url=/guides/"');
  expect(html).toContain('<meta name="robots" content="noindex, follow"');
  expect(html).toContain('href="/guides/"');
  await page.goto("/blog/");
  await expect(page).toHaveURL(/\/guides\/$/);
  await expectCanonical(page, "/guides/");
});

test("generated pages contain one first-party ad gate and no raw Adsterra tags", async ({ page }) => {
  const homepageHtml = await (await page.request.get("/")).text();
  expect(homepageHtml.split(`src="${GUEST_ADS_LOADER_SRC}"`)).toHaveLength(2);
  expect(homepageHtml).not.toContain("effectivecpmnetwork.com");
  expect(homepageHtml).not.toContain("profitableratecpmnetwork.com");

  for (const route of ["/about/", "/club/dashboard/", "/blog/"]) {
    const html = await (await page.request.get(route)).text();
    expect(html).not.toContain("/shared/guest-ads.js");
    expect(html).not.toContain("effectivecpmnetwork.com");
    expect(html).not.toContain("profitableratecpmnetwork.com");
  }

  for (const route of [
    "/guides/",
    "/best-competitions-south-africa-this-month/",
    "/out/one-life-winning-wednesday-cash-2026/",
    "/competition/isuzu-win-a-new-x-rider-2026/",
    ...(activeExit ? [activeExit] : []),
    ...(offersEnabled ? ["/offers/"] : []),
    ...(activeCoupon ? [`/out/coupon/${activeCoupon.slug}/`] : []),
  ]) {
    const html = await (await page.request.get(route)).text();
    expect(html.split(`src="${GUEST_ADS_LOADER_SRC}"`)).toHaveLength(route === "/offers/" && activeOffers.length === 0 ? 1 : 2);
    expect(html).not.toContain("effectivecpmnetwork.com");
    expect(html).not.toContain("profitableratecpmnetwork.com");
  }

  for (const route of [
    "/out/one-life-winning-wednesday-cash-2026/",
    ...(activeExit ? [activeExit] : []),
    ...(activeCoupon ? [`/out/coupon/${activeCoupon.slug}/`] : []),
  ]) {
    const html = await (await page.request.get(route)).text();
    expect(html.split(`src="${OUTBOUND_HANDOFF_SRC}"`)).toHaveLength(2);
  }
});

test("Adsterra fails closed when Firebase auth cannot be resolved", async ({ page }) => {
  await stubAdsterra(page);
  await page.goto("/");

  await expect(page.locator('html[data-freehub-ad-state="unavailable"]')).toHaveCount(1);
  await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
});

test("guest auth repeats cannot reintroduce retired advertising", async ({ page }) => {
  await mockFirebaseAuth(page);
  const requests = await stubAdsterra(page);
  await page.goto("/");
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state', 'guest');
  await page.evaluate(() => { window.__freehubEmitAuth(null); window.__freehubEmitAuth(null); });
  await expect(page.locator('script[src="'+JOURNEY_SRC+'"]')).toHaveCount(1);
  await expect(page.locator('[data-freehub-ad-slot], [data-freehub-display-slot]')).toHaveCount(0);
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
});

test("expired archives omit retired Adsterra scripts while active detail and outbound pages stay protected", async ({ page }) => {
  await mockFirebaseAuth(page, { manualAuth: true });
  const requests = await stubAdsterra(page);
  await page.goto("/competition/isuzu-win-a-new-x-rider-2026/", { waitUntil: "domcontentloaded" });
  await resolveTestAuth(page, null);
  await expect(page.locator('html[data-freehub-ad-state="guest"]')).toHaveCount(1);
  await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
  await expect(page.locator(`script[src="${ADSTERRA_ARCHIVE_SCRIPTS.popunder}"]`)).toHaveCount(0);
  await expect(page.locator(`script[src="${ADSTERRA_ARCHIVE_SCRIPTS.socialBar}"]`)).toHaveCount(0);
  await expect.poll(() => requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });

  const protectedRoutes = [
    { route: "/competition/one-life-winning-wednesday-cash-2026/", handoff: false },
    { route: "/out/one-life-winning-wednesday-cash-2026/", handoff: true },
    ...(activeExit
      ? [{ route: activeExit, handoff: true }]
      : []),
    ...(activeCoupon
      ? [{ route: `/coupon/${activeCoupon.slug}/`, handoff: false }]
      : []),
  ];

  for (const { route, handoff } of protectedRoutes) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    if (handoff) {
      await expect(page.locator('html[data-freehub-handoff-state="waiting-for-ad-state"]')).toHaveCount(1);
    }
    await resolveTestAuth(page, null);
    await expect(page.locator('html[data-freehub-ad-state="guest"]')).toHaveCount(1);
    await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
    await expect(page.locator(`script[src="${ADSTERRA_ARCHIVE_SCRIPTS.popunder}"]`)).toHaveCount(0);
    await expect(page.locator(`script[src="${ADSTERRA_ARCHIVE_SCRIPTS.socialBar}"]`)).toHaveCount(0);
    expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
    if (handoff) {
      await expect(page.locator('html[data-freehub-handoff-auth-resolution="resolved"]')).toHaveCount(1);
      await expect(page.locator('html[data-freehub-handoff-state="countdown"]')).toHaveCount(1);
    }
  }
});

test("signed-in members receive no external Adsterra scripts or executions", async ({ page }) => {
  // Manual auth should finish before the outbound fallback timer can fire.
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await mockFirebaseAuth(page, { signedIn: true, manualAuth: true });
  const requests = await stubAdsterra(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await resolveTestAuth(page, MOCK_MEMBER);

  await expect(page.locator('html[data-freehub-ad-state="member"]')).toHaveCount(1);
  await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
  expect(await page.evaluate(() => window.__freehubNativeBannerExecutions || 0)).toBe(0);

  const memberRoutes = [
    { route: "/competition/isuzu-win-a-new-x-rider-2026/", handoff: false },
    { route: "/out/one-life-winning-wednesday-cash-2026/", handoff: true },
    ...(activeExit
      ? [{ route: activeExit, handoff: true }]
      : []),
    ...(activeCoupon
      ? [{ route: `/coupon/${activeCoupon.slug}/`, handoff: false }]
      : []),
  ];
  for (const { route, handoff } of memberRoutes) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    if (handoff) {
      await expect(page.locator('html[data-freehub-handoff-state="waiting-for-ad-state"]')).toHaveCount(1);
    }
    await resolveTestAuth(page, MOCK_MEMBER);
    await expect(page.locator('html[data-freehub-ad-state="member"]')).toHaveCount(1);
    await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
    if (handoff) {
      await expect(page.locator('html[data-freehub-handoff-auth-resolution="resolved"]')).toHaveCount(1);
      await expect(page.locator('html[data-freehub-handoff-state="countdown"]')).toHaveCount(1);
    }
  }
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
});

test("guest-to-member auth preserves the provider installation without legacy ad scripts", async ({ page }) => {
  await mockFirebaseAuth(page);
  const requests = await stubAdsterra(page);
  await page.goto("/");
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','guest');
  await page.evaluate(member => { window.FreeHubGuestAds.beginSignIn(); window.__freehubEmitAuth(member); window.FreeHubGuestAds.completeSignIn(); }, MOCK_MEMBER);
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','member');
  await expect(page.locator('script[src="'+JOURNEY_SRC+'"]')).toHaveCount(1);
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
});

test("provider sign-in resumes the requested competition action on an ad-free detail page", async ({ page }) => {
  // Keep this auth regression independent of the external Journey consent banner.
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  await mockFirebaseAuth(page, {
    enabledAuthProviders: ["google"],
    providerSigninUser: MOCK_MEMBER,
  });
  const requests = await stubAdsterra(page);
  const competitionId = "one-life-winning-wednesday-cash-2026";
  await page.goto(`/competition/${competitionId}/`);
  await expect(page.locator('html[data-freehub-ad-state="guest"]')).toHaveCount(1);

  await page.locator('[data-auth-action="signin"]').first().click();
  await expect(page.getByText(/Free and optional. Unsubscribe in your account anytime/)).toBeVisible();
  await page.getByLabel(/I have read and agree to the Privacy Policy/).check();
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page.locator('html[data-freehub-ad-state="member"]')).toHaveCount(1);
  await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
  await expect.poll(() => page.evaluate(({ id, uid }) => window.__freehubFirestoreWrites.some((write) =>
    write.path.join("/") === `users/${uid}/savedCompetitions/${id}`
  ), { id: competitionId, uid: MOCK_MEMBER.uid })).toBe(true);
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });
});

test("evergreen prize pages are indexable, useful and linked from discovery areas", async ({ page }) => {
  const routes = [
    ["/win-a-car/", "Win a Car Competitions in South Africa"],
    ["/category/cash/", "Cash Competitions in South Africa"],
    ["/category/vouchers/", "Free vouchers, codes and prize draws in South Africa"],
    ["/category/holidays/", "Holiday Competitions in South Africa"],
    ["/category/tech/", "Tech Competitions in South Africa"],
    ["/category/groceries/", "Win Groceries in South Africa"],
    ["/category/experiences/", "Win Experiences in South Africa"],
  ];

  await page.goto("/");
  const prizeBrowser = page.getByRole("region", { name: "Browse competitions by prize" });
  const footerBrowser = page.getByRole("navigation", { name: "Explore competition hubs" });
  for (const [route] of routes) {
    await expect(prizeBrowser.locator(`a[href="${route}"]`)).toHaveCount(1);
    await expect(footerBrowser.locator(`a[href="${route}"]`)).toHaveCount(1);
  }

  for (const [route, heading] of routes) {
    await page.goto(route);
    await expectCanonical(page, route);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "index, follow, max-image-preview:large"
    );
    await expect(page.locator("#structured-data-collectionpage")).toHaveCount(1);
    const collectionSchema = JSON.parse(await page.locator("#structured-data-collectionpage").textContent());
    expect(collectionSchema.dateModified).toBeTruthy();
    await expect(page.locator("#structured-data-breadcrumb")).toHaveCount(1);
    await expect(page.locator("#structured-data-faq")).toHaveCount(1);

    const cardCount = await page.locator("#competitionsGrid article.competition-card").count();
    await expect(page.locator("#structured-data-itemlist")).toHaveCount(cardCount > 0 ? 1 : 0);
    if (cardCount === 0) {
      await expect(page.locator("#emptyState")).toBeVisible();
    }
  }

  await page.goto("/category/cash/");
  const categoryNavigation = page.locator("#categoryFilters");
  await expect(categoryNavigation.locator('a[href="/win-a-car/"]')).toHaveCount(1);
  await expect(categoryNavigation.locator('a[href="/category/cars/"]')).toHaveCount(0);

  await page.goto("/category/cars/");
  await expectCanonical(page, "/win-a-car/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");

  await page.goto("/win-a-car/");
  await expect(page.locator('[data-competition-slug="volkswagen-easydrive-maintenance-plan-2026"]')).toHaveCount(0);

  await page.goto("/category/groceries/");
  await expect(page.getByRole("heading", { name: "When there are no live grocery prizes" })).toBeVisible();
  await page.goto("/category/experiences/");
  await expect(page.getByRole("heading", { name: "Use current listings only" })).toBeVisible();
});

test("skip link is keyboard reachable and targets main content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toHaveAttribute("href", "#main-content");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
  await expect(page.locator("#main-content")).toBeVisible();
});

test("mobile navigation opens without a horizontal strip", async ({ page }) => {
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(navigation).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Competitions", exact: true })).toBeVisible();
  await navigation.getByRole("link", { name: "Free Stuff" }).scrollIntoViewIfNeeded();
  await expect(navigation.getByRole("link", { name: "Free Stuff" })).toBeVisible();
  const dimensions = await navigation.evaluate((element) => ({ clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
  await expect(page.getByRole("link", { name: "Open Freehub account" })).toContainText("Account");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.locator(".home-hero-guide__links a").evaluateAll(links => links.map(link => {
      const label = link.querySelector("span").getBoundingClientRect();
      const detail = link.querySelector("strong").getBoundingClientRect();
      return { overlap: label.right > detail.left && detail.right > label.left && label.bottom > detail.top && detail.bottom > label.top };
    }));
    expect(layout.every(link => !link.overlap)).toBe(true);
  }
});

test("competition hub search filters prerendered listings and updates the result count", async ({ page }) => {
  await page.goto("/competitions/");
  const search = page.getByRole("searchbox", { name: "Search competitions" });
  await expect(search).toBeVisible();
  await expect(page.locator("#categoryFilters > a")).not.toHaveCount(0);

  const needle = current.core[0].title;
  await search.fill(needle);
  await expect(page.locator("#resultsSummary")).toHaveText("Showing 1 competition");
  await expect(page.locator("#competitionsGrid article.competition-card")).toHaveCount(1);
  await expect(page.locator("#competitionsGrid article.competition-card")).toContainText(needle);

  await search.fill("not-a-real-competition");
  await expect(page.locator("#resultsSummary")).toHaveText("Showing 0 competitions");
  await expect(page.getByText("No competitions match", { exact: true })).toBeVisible();
});

test("competition detail shows entry facts before discovery and partner content", async ({ page }) => {
  await page.goto(require("../../shared/page-data.js").getCompetitionPath(current.core[0]));
  await expect(page.getByRole("heading", { level: 2, name: "How to enter" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Quick answer" })).toBeVisible();

  const order = await page.evaluate(() => {
    const detail = document.querySelector("article.competition-detail");
    const categories = document.querySelector('nav[aria-label="Competition categories"]');
    return Boolean(
      detail &&
      categories &&
      (detail.compareDocumentPosition(categories) & Node.DOCUMENT_POSITION_FOLLOWING)
    );
  });
  expect(order).toBe(true);
});

test("paid-entry competition video has one primary embed and an ad-free watch page", async ({ page }) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>YouTube embed stub</title>" })
  );

  await page.goto("/competition/sa-guide-dogs-suzuki-across-car-raffle-2026/");
  const competitionVideo = page.locator(".competition-video");
  await expect(competitionVideo).toBeVisible();
  await expect(competitionVideo.locator("iframe")).toHaveCount(1);
  await expect(competitionVideo.locator("iframe")).toHaveAttribute("src", /0WipIiXfMtM/);
  await expect(competitionVideo.getByRole("link", { name: "Open the dedicated video page" })).toHaveAttribute(
    "href",
    "/videos/sa-guide-dogs-suzuki-across-raffle-video/"
  );
  await expect(page.locator(`script[src="${GUEST_ADS_LOADER_SRC}"]`)).toHaveCount(0);

  await page.goto("/videos/sa-guide-dogs-suzuki-across-raffle-video/");
  await expect(page).toHaveTitle("Could a R150 Ticket Win You a Suzuki Across and Safari? | Freehub Video");
  await expectCanonical(page, "/videos/sa-guide-dogs-suzuki-across-raffle-video/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /max-video-preview:-1/);
  await expect(page.locator(".video-watch-hero__player iframe")).toHaveCount(1);
  await expect(page.locator(".video-watch-hero__player iframe")).toHaveAttribute("src", /0WipIiXfMtM/);
  await expect(page.locator(`iframe[src*="GtieTMjWGN0"]`)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Watch the alternative cut on YouTube" })).toHaveAttribute(
    "href",
    "https://youtube.com/shorts/GtieTMjWGN0"
  );
  await expect(page.locator(`script[src="${GUEST_ADS_LOADER_SRC}"]`)).toHaveCount(0);

  const videoObject = await page.locator("#structured-data-video").evaluate((script) =>
    JSON.parse(script.textContent || "{}")
  );
  expect(videoObject["@type"]).toBe("VideoObject");
  expect(videoObject.embedUrl).toBe("https://www.youtube.com/embed/0WipIiXfMtM");
  expect(videoObject.duration).toBe("PT27S");
  expect(videoObject.uploadDate).toBe("2026-08-27T09:04:45-07:00");
});

test("JETOUR competition video links its verified listing and dedicated watch page", async ({ page }) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>YouTube embed stub</title>" })
  );

  const jetourActive = current.active.some(record => record.id === 'jetour-win-your-way-to-brazil-2026');
  if(!jetourActive){
    await page.goto('/competition/jetour-win-your-way-to-brazil-2026/');
    await expect(page.getByRole('region', { name: 'Competition closed', exact: true })).toBeVisible();
    await expect(page.locator('.competition-video')).toHaveCount(0);
    expect((await page.request.get('/videos/jetour-win-your-way-to-brazil-competition/')).status()).toBe(404);
    return;
  }
  await page.goto("/competition/jetour-win-your-way-to-brazil-2026/");
  const competitionVideo = page.locator(".competition-video");
  await expect(competitionVideo).toBeVisible();
  await expect(competitionVideo.locator("iframe")).toHaveAttribute("src", /a7ZElZAkv2A/);
  await expect(competitionVideo.getByRole("link", { name: "Open the dedicated video page" })).toHaveAttribute(
    "href",
    "/videos/jetour-win-your-way-to-brazil-competition/"
  );

  await page.goto("/videos/jetour-win-your-way-to-brazil-competition/");
  await expect(page).toHaveTitle("Win a Trip to Brazil with JETOUR | Freehub Video");
  await expectCanonical(page, "/videos/jetour-win-your-way-to-brazil-competition/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /max-video-preview:-1/);
  await expect(page.locator(".video-watch-hero__player iframe")).toHaveAttribute("src", /a7ZElZAkv2A/);
  await expect(page.getByRole("heading", { level: 2, name: "Video transcript" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Check the competition details" })).toHaveAttribute(
    "href",
    "/competition/jetour-win-your-way-to-brazil-2026/"
  );
  await expect(page.getByRole("link", { name: "Competitions", exact: true }).first()).toHaveAttribute(
    "aria-current",
    "page"
  );
  await expect(page.locator(`script[src="${GUEST_ADS_LOADER_SRC}"]`)).toHaveCount(0);

  const videoObject = await page.locator("#structured-data-video").evaluate((script) =>
    JSON.parse(script.textContent || "{}")
  );
  expect(videoObject["@type"]).toBe("VideoObject");
  expect(videoObject.embedUrl).toBe("https://www.youtube.com/embed/a7ZElZAkv2A");
  expect(videoObject.duration).toBe("PT28S");
  expect(videoObject.uploadDate).toBe("2026-09-06T02:58:59-07:00");
});

test("Free Stuff parent preserves intent and separates durable resources from opportunities", async ({ page }) => {
  await page.goto("/free-stuff-south-africa/");
  await expect(page).toHaveTitle("Where to Find Free Stuff in South Africa | Legit Freebies");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where to Find Free Stuff in South Africa");
  await expectCanonical(page, "/free-stuff-south-africa/");
  await expect(page.locator('body[data-free-stuff-parent-version="3"]')).toHaveCount(1);

  const childNavigation = page.getByRole("navigation", { name: "Free Stuff categories" });
  await expect(childNavigation.getByRole("link")).toHaveCount(6);
  await expect(childNavigation.getByRole("link", { name: "Free Samples" })).toHaveAttribute("href", "/free-samples-south-africa/");
  await expect(childNavigation.getByRole("link", { name: "Free Courses" })).toHaveAttribute("href", "/free-online-courses-south-africa/");
  await expect(childNavigation.getByRole("link", { name: "Children's Books" })).toHaveAttribute("href", "/free-childrens-books-south-africa/");
  await expect(childNavigation.getByRole("link", { name: "Credit Reports" })).toHaveAttribute("href", "/free-credit-report-south-africa/");

  await expect(page.locator("article.free-resource-card")).toHaveCount(require("../../data/free-resources.json").filter(require("../../scripts/lib/free-resource-publication.js").isPublishedFreeResource).length);
  await expect(page.locator("article.opportunity-card")).toHaveCount(current.featured.length);
  await expect(page.locator("section.opportunity-section")).toHaveCount(current.featured.length ? 1 : 0);
  await expect(page.locator("#structured-data-opportunities")).toHaveCount(current.featured.length ? 1 : 0);
  for (const record of current.featured) {
    const card = page.locator(`[data-opportunity-id="${record.id}"]`);
    await expect(card).toHaveAttribute("data-card-variant", "compact");
    await expect(card.locator('a.opportunity-card__link')).toHaveAttribute('href', `/opportunity/${record.slug}/`);
  }
  await expect(page.getByRole("region", { name: "Competition discovery" })).toContainText("separate inventory");
});

test("Free Stuff discovery analytics separates pillar and official-source events", async ({ page }) => {
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  await page.goto("/free-stuff-south-africa/");
  await page.evaluate(() => {
    window.__freehubTestEvents = [];
    window.gtag = (...args) => window.__freehubTestEvents.push(args);
  });

  const pillar = page.getByRole("navigation", { name: "Free Stuff categories" }).getByRole("link", { name: "Free Samples" });
  await pillar.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await pillar.click();
  let events = await page.evaluate(() => window.__freehubTestEvents);
  expect(events).toEqual([
    ["event", "discovery_card_click", {
      entity_kind: "resource_category",
      content_type: "free_samples",
      page_type: "free_stuff_parent",
      destination_path: "/free-samples-south-africa/",
      send_to: ["G-23P37R20FY", "G-P13C4QZYRG"],
    }],
  ]);

  await page.evaluate(() => { window.__freehubTestEvents = []; });
  const officialSource = page.locator("a.free-resource-card__link").first();
  await officialSource.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await officialSource.click();
  events = await page.evaluate(() => window.__freehubTestEvents);
  expect(events).toHaveLength(1);
  expect(events[0][0]).toBe("event");
  expect(events[0][1]).toBe("official_source_click");
  expect(events[0][2].send_to).toEqual(["G-23P37R20FY", "G-P13C4QZYRG"]);
  expect(events[0][2]).toMatchObject({
    entity_kind: "resource",
    page_type: "free_stuff_parent",
  });
  expect(events[0][2].content_id).toBeTruthy();
  expect(events[0][2].source_domain).toBeTruthy();
  expect(events[0][2].destination_path).toMatch(/^\//);

  if (current.featured.length) {
    await page.evaluate(() => { window.__freehubTestEvents = []; });
    const opportunity = page.locator(`[data-opportunity-id="${current.featured[0].id}"] a.opportunity-card__link`);
    await opportunity.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
    await opportunity.click();
    events = await page.evaluate(() => window.__freehubTestEvents);
    expect(events).toEqual([["event", "discovery_card_click", {
      entity_kind: "opportunity",
      content_type: current.featured[0].type,
      page_type: "free_stuff_parent",
      content_id: current.featured[0].id,
      destination_path: `/opportunity/${current.featured[0].slug}/`,
      send_to: ["G-23P37R20FY", "G-P13C4QZYRG"],
    }]]);
  }
});

test("Free Samples v4 preserves its canonical and separates official sites from current offers", async ({ page }) => {
  await page.goto("/free-samples-south-africa/");
  await expect(page).toHaveTitle("Where to Get Free Samples in South Africa | Official Sites");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where to Get Free Samples in South Africa");
  await expect(page.locator(".hero__text")).toContainText("where to get free samples in South Africa");
  await expectCanonical(page, "/free-samples-south-africa/");
  await expect(page.locator('body[data-free-samples-page-version="4"]')).toHaveCount(1);
  await expect(
    page.getByRole("region", {
      name: currentSamplesCount
        ? `${reviewedSampleResources.length} reviewed routes plus ${currentSamplesCount} current opportunities`
        : `${reviewedSampleResources.length} reviewed sample routes, clearly separated`,
    })
  ).toBeVisible();
  await expect(page.locator("article.free-resource-card")).toHaveCount(reviewedSampleResources.length);
  for (const type of ["product_testing_panel", "brand_sample_programme", "editorial_guide"]) {
    await expect(page.locator(`[data-content-type="${type}"]`)).toHaveCount(reviewedSampleResources.filter(record => record.sampleResourceType === type).length);
  }
  await expect(page.locator("#brand-sample-programmes")).toContainText("Official brand sample programmes");
  await expect(page.getByRole("region", { name: "Product-testing panels" })).toContainText("does not guarantee");
  const faq = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes => nodes.map(node => JSON.parse(node.textContent)).find(data => data['@type'] === 'FAQPage'));
  expect(faq.mainEntity.length).toBeGreaterThan(0);
  await expect(page.locator("section.detail-faq details")).toHaveCount(faq.mainEntity.length);
  await expect(page.locator("article.opportunity-card")).toHaveCount(currentSamplesCount);
  await expect(page.locator("#structured-data-opportunities")).toHaveCount(current.samples.length ? 1 : 0);
  await expect(page.locator("#structured-data-product-testing")).toHaveCount(current.testing.length ? 1 : 0);

  if (medicalSampleActive) {
    await expect(page.getByText(`${current.samples.length} current sample requests`, { exact: true })).toBeVisible();
    await expect(page.getByText(`${current.testing.length} current product tests`, { exact: true })).toBeVisible();
    await expect(page.getByText(`${reviewedSampleResources.length} reviewed sites and programmes`, { exact: true })).toBeVisible();
    await expect(page.locator("#current-samples article.opportunity-card")).toHaveCount(current.samples.length);
    const card = page.locator('[data-opportunity-id="coloplast-speedicath-short-sample"]');
    await expect(card).toHaveAttribute("data-card-variant", "full");
    await expect(card).toContainText("Application only");
    await expect(card).toContainText("No delivery charge");
    await expect(card).toContainText("Coloplast South Africa, not Freehub, assesses product suitability");
    await expect(card).toContainText("Freehub does not receive or assess your application");
    await expect(card.getByRole("link", { name: "Coloplast South Africa consent and privacy information" })).toHaveAttribute(
      "href",
      "https://www.coloplast.co.za/global/declaration-of-consent/"
    );
    await expect(card.getByRole("link", { name: "View verified sample details" })).toHaveAttribute(
      "href",
      "/opportunity/coloplast-speedicath-short-sample/"
    );
    const tena = page.locator('[data-opportunity-id="tena-women-free-sample-pack"]');
    await expect(tena).toHaveCount(0);
    const blindDesigns = page.locator('[data-opportunity-id="blind-designs-free-fabric-samples"]');
    const blindActive = current.samples.some(record => record.id === "blind-designs-free-fabric-samples");
    await expect(blindDesigns).toHaveCount(blindActive ? 1 : 0);
    if (blindActive) {
      await expect(blindDesigns).toContainText("up to five");
      await expect(blindDesigns).toContainText("No delivery charge");
      await expect(blindDesigns).not.toContainText(/medical|health-related|suitability/i);
    }
    const testingCards = page.locator('[data-content-type="product_testing"]');
    await expect(testingCards).toHaveCount(current.testing.length);
    const sunlight = page.locator('[data-opportunity-id="brand-advisor-sunlight-dishwashing-testing"]');
    await expect(sunlight).toHaveCount(0);
  } else {
    await expect(page.getByText("0 current sample requests", { exact: true })).toHaveCount(0);
    await expect(page.getByText("0 current product tests", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Reviewed Sample & Testing Sites" })).toHaveAttribute("href", "#sample-options");
    await expect(page.getByRole("link", { name: "Testing & Sample Sites" })).toHaveCount(0);
  }

  for (const slug of ["coloplast-speedicath-short-sample", "brand-advisor-sunlight-dishwashing-testing", "blind-designs-free-fabric-samples"]) {
    const detail = await page.request.get(`/opportunity/${slug}/`);
    expect(detail.status(), slug).toBe(opportunityDetailStatus(slug));
  }
});

test("voucher hub separates direct rewards, strict voucher prizes and creator exchanges", async ({ page }) => {
  await page.goto("/category/vouchers/");
  await expect(page).toHaveTitle("Free Vouchers in South Africa | Codes, Rewards & Prize Draws");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Free vouchers, codes and prize draws in South Africa"
  );
  await expectCanonical(page, "/category/vouchers/");
  await expect(page.locator('body[data-voucher-hub-version="2"]')).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "Free vouchers in South Africa: what is available now?" })).toBeVisible();
  const voucherRoutes = page.getByRole("navigation", { name: "Choose a voucher route" });
  await expect(voucherRoutes).toHaveCount(1);
  expect(await voucherRoutes.evaluate(nav =>
    Boolean(nav.compareDocumentPosition(document.getElementById("competitionsGrid")) & Node.DOCUMENT_POSITION_FOLLOWING)
  )).toBe(true);
  for (const fragment of await voucherRoutes.getByRole("link").evaluateAll(links => links.map(link => link.hash))) {
    await expect(page.locator(fragment)).toHaveCount(1);
  }
  await expect(page.locator("#free-entry-vouchers")).toContainText("Current unrestricted free-entry voucher prize draws");
  await expect(page.locator('.hero-preview-panel a[href="/competition/clicks-babyclub-competition/"]')).toHaveCount(0);

  const voucherResources = page.locator("#current-voucher-offers article.free-resource-card");
  await expect(voucherResources).toHaveCount(reviewedVoucherResources.length);
  for (const record of reviewedVoucherResources) await expect(page.locator('[data-content-id="'+record.id+'"]')).toHaveAttribute('href', record.officialUrl);
  const spur = voucherResources.filter({hasText:'Spur R50 birthday voucher'});
  if (reviewedVoucherResources.some(record => record.id === 'spur-r50-birthday-voucher')) {
    await expect(spur).toContainText('R1,000');
  } else {
    await expect(spur).toHaveCount(0);
  }
  const schema = page.locator('#structured-data-voucher-resources');
  if (reviewedVoucherResources.length) {
    const sourceSchema = await schema.evaluate(node => JSON.parse(node.textContent));
    expect(sourceSchema.itemListElement).toHaveLength(reviewedVoucherResources.length);
  } else {
    await expect(schema).toHaveCount(0);
  }
  const eligible = current.core.filter(record => record.category === "Vouchers" && sharedData.isVoucherPrizeCompetition(record));
  const free = eligible.filter(record => sharedData.getEntryCostLabel(record)==='Free entry');
  const account = eligible.filter(record => sharedData.getEntryCostLabel(record)==='Account required' && record.purchaseRequired===false);
  await expect(page.locator('#free-entry-vouchers .voucher-free-pick')).toHaveCount(Math.min(6,free.length));
  for(const href of await page.locator('#free-entry-vouchers .voucher-free-pick').evaluateAll(links=>links.map(link=>link.getAttribute('href')))) expect(free.map(sharedData.getCompetitionPath)).toContain(href);
  await expect(page.locator('#account-linked-vouchers .voucher-free-pick')).toHaveCount(Math.min(6,account.length));
  await expect(page.locator('#creator-voucher-exchanges article.opportunity-card')).toHaveCount(0);
  await expect(page.locator('#competitionsGrid article.competition-card')).toHaveCount(eligible.length);
});

test("voucher finder distinguishes claimable codes from draws, including without JavaScript", async ({ page, request }) => {
  const path = "/category/vouchers/";
  const html = await (await request.get(path)).text();
  const coupons = activeOffers.filter(offer => offer.type === "coupon");
  expect(html.match(/<article class="voucher-code"/g) || []).toHaveLength(coupons.length);
  for (const coupon of coupons) {
    expect(html).toContain(offerData.getOfferPath(coupon));
    expect(html).toContain(coupon.couponCode);
  }
  expect(html).toContain('id="voucher-draw-results"');
  expect(html).toContain('id="voucher-finder-controls" hidden');
  await page.goto(path);
  const retailer = page.getByLabel("Find a retailer or promoter");
  const mode = page.locator("#voucher-intent");
  const results = page.locator("#voucher-matches");
  const draws = page.locator("#voucher-draw-results");
  await expect(retailer).toBeVisible();
  await mode.selectOption("claim");
  await expect(draws).toBeHidden();
  await expect(page.locator("#voucher-claim-results")).toBeVisible();
  if (activeCoupon) {
    await retailer.fill(activeCoupon.brand);
    const card = page.locator(".voucher-code").filter({ hasText: activeCoupon.title });
    await expect(card).toBeVisible();
    await expect(card).toContainText(activeCoupon.couponCode);
    await expect(card).toHaveAttribute("data-valid-through", [activeCoupon.expiresAt, activeCoupon.reviewDueAt].filter(Boolean).sort()[0]);
  }
  await retailer.fill("Unknown-retailer-12345");
  await expect(results).toContainText("No matches");
  await expect(page.locator("#voucher-no-code")).toBeVisible();
  await mode.selectOption("draw");
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("freehub:competition-cards-rendered")));
  await expect(page.locator("#voucher-claim-results")).toBeHidden();
  await expect(draws.locator(".competition-card:visible")).toHaveCount(0);
  await expect(results).toContainText("No matches");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(retailer).toHaveValue("");
  await expect(mode).toHaveValue("all");
  await expect(draws).toBeVisible();
  await expect(results).toContainText("draw");
  if (coupons.length) {
    await page.locator(".voucher-code").evaluateAll(cards => {
      for (const card of cards) card.dataset.validThrough = "2000-01-01";
      window.dispatchEvent(new Event("pageshow"));
    });
    await expect(page.locator(".voucher-code")).toHaveCount(0);
    await expect(page.locator("#voucher-no-code")).toBeVisible();
    await expect(page.locator('.voucher-route-grid a[href="#voucher-codes"]')).toBeHidden();
  }
});

test("voucher reward links emit source-safe discovery analytics", async ({ page }) => {
  await page.goto("/category/vouchers/");
  await page.evaluate(() => {
    window.__freehubTestEvents = [];
    window.gtag = (...args) => window.__freehubTestEvents.push(args);
  });
  const record = reviewedVoucherResources[0];
  if (!record) {
    await expect(page.locator('#current-voucher-offers a[data-content-id]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__freehubTestEvents.filter(event => event[1] === 'official_source_click'))).toEqual([]);
    return;
  }
  const source = page.locator('[data-content-id="'+record.id+'"]');
  await source.evaluate(link => link.addEventListener('click', event => event.preventDefault(), {once:true}));
  await source.click();
  const url=new URL(record.officialUrl);
  expect(await page.evaluate(()=>window.__freehubTestEvents.filter(event => event[1] === 'official_source_click'))).toEqual([['event','official_source_click',expect.objectContaining({entity_kind:'resource',content_id:record.id,page_type:'voucher_hub',source_domain:url.hostname.replace(/^www\./,""),destination_path:url.pathname})]]);
});

test("Samples analytics identify the vertical and use parameter-free destinations", async ({ page }) => {
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  await page.goto("/free-samples-south-africa/");
  await page.evaluate(() => {
    window.__freehubTestEvents = [];
    window.gtag = (...args) => window.__freehubTestEvents.push(args);
  });
  const resource = page.locator("a.free-resource-card__link").first();
  await resource.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await resource.click();
  let events = await page.evaluate(() => window.__freehubTestEvents);
  expect(events).toHaveLength(1);
  expect(events[0][1]).toBe("official_source_click");
  expect(events[0][2].send_to).toEqual(["G-23P37R20FY", "G-P13C4QZYRG"]);
  expect(events[0][2]).toMatchObject({ entity_kind: "resource", page_type: "free_samples_vertical" });
  expect(events[0][2].destination_path).toMatch(/^\//);
  expect(events[0][2].destination_path).not.toContain("?");

  if (medicalSampleActive) {
    await page.evaluate(() => { window.__freehubTestEvents = []; });
    const source = page.locator('[data-opportunity-id="coloplast-speedicath-short-sample"] a.opportunity-card__link');
    await source.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
    await source.click();
    events = await page.evaluate(() => window.__freehubTestEvents);
    expect(events).toEqual([["event", "discovery_card_click", {
      entity_kind: "opportunity",
      content_type: "free_sample",
      page_type: "free_samples_vertical",
      content_id: "coloplast-speedicath-short-sample",
      destination_path: "/opportunity/coloplast-speedicath-short-sample/",
      send_to: ["G-23P37R20FY", "G-P13C4QZYRG"],
    }]]);
  }
});

test("Opportunity detail and measured exit flow remain flag-controlled", async ({ browser, page }) => {
  await page.route("**/scripts.scriptwrapper.com/**", (route) => route.abort());
  const selected = activeOpportunity || opportunityFixture;
  const detailPath = `/opportunity/${selected.slug}/`;
  const exitPath = `/out/opportunity/${selected.slug}/`;
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap.includes(`<loc>https://freehub.co.za${detailPath}</loc>`)).toBe(Boolean(activeOpportunity));
  expect(sitemap).not.toContain(`<loc>https://freehub.co.za${exitPath}</loc>`);
  if (!activeOpportunity) {
    const detail = await page.request.get(detailPath);
    expect(detail.status()).toBe(opportunityDetailStatus(selected.slug));
    if (detail.ok()) {
      const html = await detail.text();
      expect(html).toMatch(/name="robots" content="noindex/);
      expect(html).not.toContain(`href="${exitPath}"`);
    }
    expect((await page.request.get(exitPath)).status()).toBe(404);
    return;
  }

  await page.goto(detailPath);
  await expectCanonical(page, detailPath);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(selected.title);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow, max-image-preview:large");
  // Count the handoff modules independently of their cache-version query strings.
  await expect(page.locator('script[src^="/shared/guest-ads.js?"]')).toHaveCount(0);
  await expect(page.locator('script[src^="/shared/outbound-handoff.js?"]')).toHaveCount(0);
  await expect(page.locator('script[src*="effectivecpmnetwork.com"], script[src*="profitableratecpmnetwork.com"]')).toHaveCount(0);
  await expect(page.getByText(/Freehub does not (collect|receive)/).first()).toBeVisible();
  const cta = page.locator("[data-opportunity-action=exit]");
  await expect(cta).toHaveAttribute("href", exitPath);
  const schemaTypes = await page.locator('script[type="application/ld+json"]').evaluateAll((scripts) =>
    scripts.map((script) => JSON.parse(script.textContent)["@type"])
  );
  expect(schemaTypes).toEqual(expect.arrayContaining(["WebPage", "BreadcrumbList", "Thing"]));
  expect(schemaTypes).not.toEqual(expect.arrayContaining(["Product", "Offer", "MedicalEntity"]));
  expect((await readDataLayerEvents(page)).some((event) => event[1] === "opportunity_detail_view")).toBe(true);

  await page.evaluate(() => {
    window.__freehubTestEvents = [];
    window.gtag = (...args) => window.__freehubTestEvents.push(args);
  });
  await cta.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await cta.click();
  let events = await page.evaluate(() => window.__freehubTestEvents);
  expect(events).toEqual([["event", "opportunity_exit_click", expect.objectContaining({
    content_id: selected.id,
    page_type: "opportunity_detail",
    destination_path: exitPath,
  })]]);

  await page.evaluate(() => { window.__freehubTestEvents = []; });
  const terms = page.getByRole("link", { name: /Read the official .*terms/ });
  if (selected.termsUrl) {
  await terms.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await terms.click();
  events = await page.evaluate(() => window.__freehubTestEvents);
  expect(events).toEqual([["event", "official_source_click", expect.objectContaining({
    content_id: selected.id,
    page_type: "opportunity_detail",
    link_role: "terms",
  })]]);
  } else {
    await expect(terms).toHaveCount(0);
  }

  await page.route(`${new URL(selected.sourceUrl).origin}/**`, (route) => route.abort());
  await page.goto(exitPath);
  await expectCanonical(page, exitPath);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.locator('script[src^="/shared/guest-ads.js?"]')).toHaveCount(1);
  await expect(page.locator('script[src^="/shared/outbound-handoff.js?"]')).toHaveCount(1);
  await expect(page.locator('script[src*="effectivecpmnetwork.com"], script[src*="profitableratecpmnetwork.com"]')).toHaveCount(0);
  await expect(page.locator('html[data-freehub-handoff-auth-resolution="resolved"]')).toHaveCount(1);
  await expect(page.locator('html[data-freehub-handoff-state="countdown"]')).toHaveCount(1);
  await expect(page.getByText(/Freehub does not receive/).first()).toBeVisible();
  expect((await readDataLayerEvents(page)).some((event) => event[1] === "opportunity_exit_view")).toBe(true);
  const manualEvents = [];
  await page.exposeFunction("__captureOpportunityManualEvent", (...args) => manualEvents.push(args));
  await page.evaluate(() => {
    window.gtag = (...args) => window.__captureOpportunityManualEvent(...args);
  });
  await page.getByRole("link", { name: "Continue now" }).evaluate((link) => link.click());
  await page.waitForTimeout(2200);
  expect(manualEvents.filter((event) => event[1] === "official_source_click")).toHaveLength(1);
  expect(manualEvents.filter((event) => event[1] === "opportunity_exit_handoff")).toEqual([
    ["event", "opportunity_exit_handoff", expect.objectContaining({ handoff_method: "manual" })],
  ]);

  const automaticContext = await browser.newContext();
  const automaticPage = await automaticContext.newPage();
  const automaticEvents = [];
  await automaticPage.exposeFunction("__captureOpportunityAutomaticEvent", (...args) => automaticEvents.push(args));
  await automaticPage.addInitScript(() => {
    Object.defineProperty(window, "gtag", {
      configurable: false,
      writable: false,
      value: (...args) => window.__captureOpportunityAutomaticEvent(...args),
    });
  });
  await automaticPage.route("**/firebase-config.json", (route) => route.fulfill({ status: 404, body: "Not configured" }));
  await automaticPage.route(`${new URL(selected.sourceUrl).origin}/**`, (route) => route.abort());
  await automaticPage.goto(exitPath);
  await automaticPage.waitForTimeout(2200);
  expect(automaticEvents.filter((event) => event[1] === "opportunity_exit_handoff")).toEqual([
    ["event", "opportunity_exit_handoff", expect.objectContaining({ handoff_method: "automatic" })],
  ]);
  expect(automaticEvents.some((event) => event[1] === "official_source_click")).toBe(false);
  await automaticContext.close();
});

test("Product-testing detail pages state selection and creator obligations", async ({ page }) => {
  const detailPath = "/opportunity/brand-advisor-sunlight-dishwashing-testing/";
  const exitPath = "/out/opportunity/brand-advisor-sunlight-dishwashing-testing/";
  if (!opportunitiesEnabled) {
    expect((await page.request.get(detailPath)).status()).toBe(404);
    expect((await page.request.get(exitPath)).status()).toBe(404);
    return;
  }

  if (!current.testing.some(row => row.id === "brand-advisor-sunlight-dishwashing-testing")) {
    await page.goto(detailPath);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    await expect(page.locator('[data-opportunity-action="exit"]')).toHaveCount(0);
    expect((await page.request.get(exitPath)).status()).toBe(404);
    const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const renderer = createOpportunityRouteRenderer({ escapeHtml, escapeAttribute: escapeHtml, formatDate: value => value, canonicalOrigin: 'https://freehub.co.za', getDetailPath: () => detailPath, getExitPath: () => exitPath });
    const fixture = require('../../data/opportunities.json').find(row => row.id === 'brand-advisor-sunlight-dishwashing-testing');
    await page.setContent(`<h1>${escapeHtml(fixture.title)}</h1>${renderer.renderDetailContent(fixture, 'active')}`);
  } else {
    await page.goto(detailPath);
    await expectCanonical(page, detailPath);
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sunlight Dishwashing Liquid product-testing application"
  );
  await expect(page.getByText(/This is a creator product-testing application, not a guaranteed free sample/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "What Brand Advisor requires" })).toBeVisible();
  await expect(page.getByText("Two TikTok videos required if selected")).toBeVisible();
  await expect(page.getByText("Your application goes directly to Brand Advisor")).toBeVisible();
  await expect(page.getByText(/health-related information|medical suitability/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Continue to the official product-testing application" })).toHaveAttribute(
    "href",
    exitPath
  );
});

test("Opportunity tombstones keep historical context without application paths", async ({ page }) => {
  const escapeHtml = (value) => String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
  const renderer = createOpportunityRouteRenderer({
    escapeHtml,
    escapeAttribute: escapeHtml,
    formatDate: (value) => value,
    canonicalOrigin: "https://freehub.co.za",
    getDetailPath: () => "/opportunity/coloplast-speedicath-short-sample/",
    getExitPath: () => "/out/opportunity/coloplast-speedicath-short-sample/",
  });

  for (const [state, visibleHeading] of [
    ["verification_due", "This opportunity is being re-verified"],
    ["expired", "This opportunity has ended"],
    ["withdrawn", "This opportunity has been withdrawn"],
  ]) {
    await page.setContent(`<main>${renderer.renderDetailContent(opportunityFixture, state)}</main>`);
    await expect(page.getByText(visibleHeading)).toBeVisible();
    await expect(page.getByText("No campaign or application link is available from this page.")).toBeVisible();
    await expect(page.locator('[data-opportunity-action="exit"]')).toHaveCount(0);
    await expect(page.locator('a[href^="/out/opportunity/"]')).toHaveCount(0);
    await expect(page.locator(`a[href="${opportunityFixture.sourceUrl}"]`)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Free Samples", exact: true })).toHaveAttribute("href", "/free-samples-south-africa/");
  }
});

test("competition collection cards are present in the static HTML", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  let response = await page.goto("/competitions/", { waitUntil: "domcontentloaded" });
  expect(response.status()).toBe(200);
  expect(await page.locator("article.competition-card").count()).toBeGreaterThan(0);
  await expectCanonical(page, "/competitions/");

  for (const [route, editorialHeading] of [
    ["/category/groceries/", "How to compare grocery prizes and vouchers"],
    ["/category/experiences/", "How to compare experience competitions"],
  ]) {
    response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response.status()).toBe(200);
    await expectCanonical(page, route);
    await expect(page.getByRole("heading", { name: editorialHeading })).toBeVisible();
    await expect(page.locator("#structured-data-faq")).toHaveCount(1);
    const cardCount = await page.locator("article.competition-card").count();
    await expect(page.locator("#structured-data-itemlist")).toHaveCount(cardCount > 0 ? 1 : 0);
    if (cardCount === 0) {
      await expect(page.locator("#emptyState")).toBeVisible();
    }
  }
  await context.close();
});

test("portrait and landscape details show one uncropped campaign image", async ({ page }) => {
  const fs = require("node:fs"), path = require("node:path");
  const { imageSize } = require("image-size");
  const images = current.core.flatMap(record => {
    const url = new URL(sharedData.getCompetitionPrimaryImageUrl(record));
    const file = path.join(__dirname, "../..", decodeURIComponent(url.pathname));
    if (url.origin !== sharedData.CANONICAL_ORIGIN || !/\.(png|jpe?g|webp)$/i.test(file) || !fs.existsSync(file)) return [];
    return [{ record, size: imageSize(fs.readFileSync(file)) }];
  });
  const examples = [images.find(item => item.size.height > item.size.width), images.find(item => item.size.width > item.size.height)];
  expect(examples.every(Boolean)).toBe(true);
  for (const { record } of examples) {
    const route = sharedData.getCompetitionPath(record);
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 }); await page.goto(route);
      const image = page.locator(".competition-detail__media > img");
      await expect(image).toHaveCount(1); await expect(image).toHaveCSS("object-fit", "contain");
      await expect(page.locator(".competition-hero-card")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
  }
});

test("active detail, outbound handoff, and expired detail retain lifecycle behavior", async ({ browser, page }) => {
  await page.goto("/competition/one-life-winning-wednesday-cash-2026/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1Life Winning Wednesday");
  await expectCanonical(page, "/competition/one-life-winning-wednesday-cash-2026/");
  await expect(page.locator('a[href="/out/one-life-winning-wednesday-cash-2026/"]')).not.toHaveCount(0);

  await page.goto("/competition/isuzu-win-a-new-x-rider-2026/");
  await expect(page.getByText("This competition has closed.", { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow, max-image-preview:large");

  const noJavaScript = await browser.newContext({ javaScriptEnabled: false });
  const outPage = await noJavaScript.newPage();
  const response = await outPage.goto("/out/one-life-winning-wednesday-cash-2026/");
  expect(response.status()).toBe(200);
  await expect(outPage.getByRole("heading", { level: 1 })).toHaveText("You are leaving Freehub");
  await expect(outPage.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(outPage.locator(`script[src="${GUEST_ADS_LOADER_SRC}"]`)).toHaveCount(1);
  await expect(outPage.locator('script[src*="effectivecpmnetwork.com"], script[src*="profitableratecpmnetwork.com"]')).toHaveCount(0);
  await expect(outPage.locator(".ad-slot")).toHaveCount(0);
  await noJavaScript.close();
});

test("privacy policy discloses advertising cookies", async ({ page }) => {
  await page.goto("/privacy-policy/");
  await expect(page.getByRole("heading", { level: 2, name: "Cookies and analytics" })).toBeVisible();
  await expect(page.getByText(/Freehub uses Mediavine/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Mediavine privacy policy" })).toHaveAttribute("href", "https://www.mediavine.com/privacy-policy/");
  await expect(page.getByText(/Closed competition archive pages do not load these ads/)).toBeVisible();
  await expect(page.getByText(/Consent choices and applicable controls/)).toBeVisible();
});

test("offers portal separates coupons and deals with honest indexability", async ({ page }) => {
  if (!offersEnabled) {
    for (const route of ["/offers/", "/coupons/", "/deals/"]) {
      const html = await (await page.request.get(route)).text();
      expect(html).toContain('content="noindex, follow"');
      expect(html).not.toContain('<article class="offer-card');
      expect(html).not.toContain(JOURNEY_SRC);
    }
    return;
  }
  for (const [route, records] of [['/offers/', activeOffers], ['/coupons/', activeOffers.filter(row => row.type === 'coupon')], ['/deals/', activeOffers.filter(row => row.type === 'deal')]]) {
    await page.goto(route);
    await expectCanonical(page, route);
    await expect(page.locator('article.offer-card')).toHaveCount(records.length);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', records.length ? 'index, follow, max-image-preview:large' : 'noindex, follow');
    const schema = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n');
    expect(schema).not.toContain('"@type":"Offer"');
  }
  for (const record of require('../../data/offers.json')) {
    const active = activeOffers.some(row => row.id === record.id);
    const response = await page.request.get(`/${record.type}/${record.slug}/`);
    expect(response.status()).toBe(active ? 200 : 404);
    const outbound = await page.request.get(`/out/${record.type}/${record.slug}/`);
    expect(outbound.status()).toBe(active ? 200 : 404);
    if (active) {
      const html = await outbound.text();
      expect(html).toContain('content="noindex, nofollow"');
      expect(html).toContain(`src="${OUTBOUND_HANDOFF_SRC}"`);
      expect(html).not.toContain('effectivecpmnetwork.com');
    }
  }
});

test("offer contributions stay private and require an explicit email send", async ({ page }) => {
  if (!offersEnabled) {
    expect((await page.request.get("/submit-an-offer/")).status()).toBe(404);
    for (const record of require("../../data/offers.json")) {
      expect((await page.request.get(`/${record.type}/${record.slug}/`)).status()).toBe(404);
      expect((await page.request.get(`/out/${record.type}/${record.slug}/`)).status()).toBe(404);
    }
    return;
  }

  if (activeOffer) {
  const detailPath = `/${activeOffer.type}/${activeOffer.slug}/`;
  await page.goto(detailPath);
  const workedButton = page.getByRole("button", { name: "Yes, it worked" });
  const changedButton = page.getByRole("button", { name: "No, something changed" });
  await workedButton.click();
  await expect(workedButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Thanks — your feedback is saved on this device.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Yes, it worked" })).toHaveAttribute("aria-pressed", "true");
  await changedButton.click();
  await expect(page.locator("[data-offer-report]")).toHaveAttribute("open", "");
  await page.getByLabel("What changed?").selectOption("code-rejected");
  await page.getByLabel("What did you notice? (optional)").fill("The checkout rejected the code.");
  await page.getByRole("button", { name: "Prepare Email Report" }).click();
  const reportActions = page.locator("[data-offer-report] [data-email-actions]");
  await expect(reportActions).toBeVisible();
  await expect(reportActions.getByRole("link", { name: "Open Email Draft" })).toHaveAttribute("href", /^mailto:hello@freehub\.co\.za\?/);
  expect(new URL(page.url()).pathname).toBe(detailPath);
  }

  await page.goto("/submit-an-offer/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Submit a Coupon or Deal");
  await expectCanonical(page, "/submit-an-offer/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow, max-image-preview:large");
  await page.getByLabel("Your relationship to the offer").selectOption("customer");
  await page.getByLabel("Offer type").selectOption("coupon");
  await page.getByLabel("Brand or programme").fill("Example Brand");
  await page.getByLabel("Offer title").fill("Example official-source offer");
  await page.getByLabel("Coupon code (if there is one)").fill("EXAMPLE10");
  await page.getByLabel("Category").selectOption("groceries");
  await page.getByLabel("Official offer URL").fill("https://example.com/official-offer");
  await page.getByLabel("How the saving works").fill("A development-only form test. This is not a public offer.");
  await page.getByLabel(/I am sharing public offer information/).check();
  await page.getByRole("button", { name: "Prepare Offer Email" }).click();
  const submissionActions = page.locator(".submission-panel--offer [data-email-actions]");
  await expect(submissionActions).toBeVisible();
  await expect(submissionActions.getByRole("link", { name: "Open Email Draft" })).toHaveAttribute("href", /^mailto:hello@freehub\.co\.za\?/);
  await expect(page.getByText("Your offer email is ready. Review it before choosing Send in your email app.")).toBeVisible();
  await expect(page).toHaveURL(/\/submit-an-offer\/$/);
});

test("unknown routes serve the generated 404 response", async ({ page }) => {
  const response = await page.goto("/definitely-not-a-freehub-route/");
  expect(response.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("Account public and private pages remain usable without Firebase credentials", async ({ page }) => {
  await page.goto("/club/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Save and track South African competitions");
  await expectCanonical(page, "/club/");
  await expect(page.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();

  await page.goto("/freehub-account-benefits/");
  await expect(page).toHaveURL(/\/club\/$/);
  await expectCanonical(page, "/club/");

  await page.goto("/club/dashboard/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  await expect(page.getByText(/Freehub account sign-in is unavailable right now/)).toBeVisible();
  await expect(page.getByText(/local saves on this device/)).toBeVisible();

  await page.goto("/admin/referrals/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");

  await page.goto("/competitions/");
  await expect(page.locator("article.competition-card").first()).toBeVisible();
});

test("About page explains Freehub, suppresses guest ads and tracks its primary journeys", async ({ page }) => {
  const requests = await stubAdsterra(page);
  await mockFirebaseAuth(page, { signedIn: false });
  await page.goto("/about/");

  await expect(page).toHaveTitle("About Freehub | Free Stuff, Savings & Competitions");
  await expectCanonical(page, "/about/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Helping South Africans find useful freebies, savings and competitions");
  await expect(page.getByRole("heading", { name: "From discovery to the official source" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Freehub helps you discover; the provider delivers" })).toBeVisible();
  await expect(page.locator('#structured-data-aboutpage')).toHaveCount(1);
  await expect(page.locator('#structured-data-breadcrumb')).toHaveCount(1);
  await expect(page.locator(`script[src="${ADSTERRA_NATIVE_BANNER_SRC}"]`)).toHaveCount(0);
  expect(requests).toEqual({ nativeBanner: 0, popunder: 0, socialBar: 0 });

  const trackedLinks = [
    ["about_browse_competitions_click", "hero"],
    ["about_join_club_click", "hero"],
    ["about_whatsapp_click", "hero"],
    ["about_safety_guide_click", "safety"],
    ["about_submit_competition_click", "promoters"],
  ];

  for (const [eventName, placement] of trackedLinks) {
    const link = page.locator(`a[data-about-event="${eventName}"][data-about-placement="${placement}"]`).first();
    await link.evaluate((element) => element.addEventListener("click", (event) => event.preventDefault(), { once: true }));
    await link.click();
  }

  const events = await readDataLayerEvents(page);
  for (const [eventName] of trackedLinks) {
    expect(events.some((entry) => entry[1] === eventName)).toBe(true);
  }
});

const STUDENT_DISPLAY_SRC = 'https://www.highrevenueformat.com/d6fbe29ea96be9bee8e66b507c1f3d55/invoke.js';
async function stubStudentDisplay(page) {
  const requests = { count: 0 };
  await page.route(STUDENT_DISPLAY_SRC, route => {
    requests.count++;
    return route.fulfill({ contentType: 'application/javascript', body: `void document.cookie; document.write('<div style="width:320px;height:50px;background:#e8eee9;text-align:center">Test display banner</div>');` });
  });
  return requests;
}

test('student guide retains provider-owned ads and no retired placement containers', async ({ page }) => {
  await mockFirebaseAuth(page); const retired = await stubAdsterra(page); const display = await stubStudentDisplay(page);
  await page.goto('/student-freebies-discounts-south-africa/');
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','guest');
  await expect(page.locator('script[src="'+JOURNEY_SRC+'"]')).toHaveCount(1);
  await expect(page.locator('.student-ad, iframe[data-freehub-display-ad]')).toHaveCount(0);
  await page.evaluate(member => window.__freehubEmitAuth(member), MOCK_MEMBER);
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','member');
  expect(retired).toEqual({nativeBanner:0,popunder:0,socialBar:0}); expect(display.count).toBe(0);
});

test('student ads remain suppressed for members, pending auth and narrow banners', async ({page})=>{
  await mockFirebaseAuth(page,{signedIn:true,authDelayMs:750});
  const native=await stubAdsterra(page), display=await stubStudentDisplay(page);
  await page.goto('/student-freebies-discounts-south-africa/');
  await page.locator('#attractions').scrollIntoViewIfNeeded();
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','member');
  expect(native.nativeBanner+display.count).toBe(0);
  await page.setViewportSize({width:320,height:900});
  await page.evaluate(()=>window.__freehubEmitAuth(null));
  await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','guest');
  await expect(page.locator('.student-ad--display')).toBeHidden();
  expect(display.count).toBe(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for (const route of ['/free-stuff-south-africa/','/birthday-freebies/','/free-online-courses-south-africa/','/competitions/']) {
  test(`provider installation survives scrolling without retired native ads: ${route}`,async({page})=>{
  await mockFirebaseAuth(page); const requests=await stubAdsterra(page);
  await page.goto(route); await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','guest');
  await expect(page.locator('script[src="'+JOURNEY_SRC+'"]')).toHaveCount(1);
  await page.locator('footer').scrollIntoViewIfNeeded();
  await page.evaluate(()=>{window.__freehubEmitAuth(null);window.__freehubEmitAuth(null)});
  await expect(page.locator('[data-freehub-ad-slot]')).toHaveCount(0);
  expect(requests).toEqual({nativeBanner:0,popunder:0,socialBar:0});
});
}

test('content advertising remains absent for members and protected pages', async ({page,request})=>{
  await mockFirebaseAuth(page,{signedIn:true});
  const requests=await stubAdsterra(page);
  for(const route of ['/free-stuff-south-africa/','/birthday-freebies/','/free-online-courses-south-africa/']){
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('data-freehub-ad-state','member');
    await expect(page.locator('[data-freehub-ad-slot]')).toBeHidden();
  }
  expect(requests).toEqual({nativeBanner:0,popunder:0,socialBar:0});
  for(const route of ['/privacy-policy/','/about/','/how-to-enter-competitions-safely/','/club/','/out/student/spotify-student/']) {
    const html=await (await request.get(route)).text();
    expect(html).not.toContain('data-freehub-ad-slot');
    expect(html).not.toContain('data-freehub-display-slot');
  }
});

for(const route of ['/free-stuff-south-africa/','/birthday-freebies/','/free-online-courses-south-africa/','/free-samples-south-africa/','/best-competitions-south-africa-this-month/']) {
  test(`editorial guides retain one provider installation without retired display slots: ${route}`,async({page})=>{
  await mockFirebaseAuth(page); const display=await stubStudentDisplay(page);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900}); await page.goto(route);
    await expect(page.locator('script[src="'+JOURNEY_SRC+'"]')).toHaveCount(1);
    await expect(page.locator('[data-freehub-display-slot], iframe[data-freehub-display-ad]')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  expect(display.count).toBe(0);
});
}
