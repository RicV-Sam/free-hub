const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { createLocalImageDimensionWriter } = require("../../scripts/lib/local-image-dimensions.js");

const root = path.resolve(__dirname, "../..");
const origin = "https://freehub.co.za";

test("only verified closed preview and discovery redirects may link to archived competitions", () => {
  const { isArchivedCompetitionRedirect } = require("../../scripts/validate-maintenance-state.js");
  const { expiredPublished, activePublic } = require("../fixtures/competition-lifecycle.json");
  const preview = { ...expiredPublished, previewBeforeOpening: true };
  const slug = preview.id;
  const guide = `guides/${slug}/index.html`;
  const discovery = `unverified-competitions/${slug}/index.html`;
  const target = `/competition/${slug}/`;
  const html = `<meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${origin}${target}" />
    <meta http-equiv="refresh" content="0; url=${target}" />
    <a href="${target}">Continue to the competition details</a>`;
  const check = (file, body, record, aliases = []) =>
    isArchivedCompetitionRedirect(file, body, record, new Set(aliases));
  assert.ok(check(guide, html, preview));
  assert.ok(check(discovery, html, expiredPublished, [slug]));
  assert.ok(!check(discovery, html, preview));
  assert.ok(!check(guide, html, expiredPublished));
  assert.ok(!check(guide, html, undefined));
  assert.ok(!check(guide, html, { ...preview, visibility: "club_only" }));
  assert.ok(!check(guide, html, { ...preview, closingDate: activePublic.closingDate }));
  assert.ok(!check("index.html", html, preview));
  assert.ok(!check("guides/other/index.html", html, preview));
  for (const invalid of [
    html.replace("noindex", "index"), html.replace(origin, "https://example.com"),
    html.replace("0; url=", "0; url=/wrong"), html.replace('<a href="', '<a href="/wrong'),
    html + '<a href="/out/expired/">Enter</a>', html + "<article data-current-listing></article>",
  ]) assert.ok(!check(guide, invalid, preview));
});

test("generated sitemap pages never link to unpublished internal collections", () => {
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  assert.ok(urls.length > 0);
  for (const address of urls) {
    const route = new URL(address).pathname;
    if (!route.endsWith("/")) continue;
    const html = fs.readFileSync(path.join(root, route, "index.html"), "utf8");
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (!href.startsWith("/") && !href.startsWith(`${origin}/`)) continue;
      const target = new URL(href.replace(/&amp;/g, "&"), origin);
      if (target.origin !== origin || !target.pathname.endsWith("/")) continue;
      assert.ok(fs.existsSync(path.join(root, decodeURIComponent(target.pathname), "index.html")),
        `${route} links to missing ${target.pathname}`);
    }
  }
});

test("image dimensions come from local files and preserve decorative alt text", () => {
  const addDimensions = createLocalImageDimensionWriter(root, origin);
  const page = path.join(root, "competition", "example", "index.html");
  const local = '/assets/competitions/curaprox-house-of-mouth-competition-2026.webp';
  for (const src of [local, `${origin}${local}`, `../../${local.slice(1)}?v=1`]) {
    const actual = addDimensions(`<img src="${src}" alt="" aria-hidden="true">`, page);
    assert.match(actual, /width="468" height="775"/);
    assert.match(actual, /alt="" aria-hidden="true"/);
  }
  for (const tag of [
    `<img src="${local}" width="20" height="30" alt="Existing size">`,
    `<img src="https://example.com${local}" alt="External">`,
    '<img src="/missing.webp" alt="Missing">',
  ]) assert.equal(addDimensions(tag, page), tag);
});


test("expired competition videos are removed while active and unrelated files survive rebuilds", () => {
  const os = require("node:os");
  const { removeExpiredVideoPages } = require("../../scripts/lib/inventory-routes.js");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "freehub-video-cleanup-"));
  try {
    for (const slug of ["active", "expired", "evergreen"]) {
      fs.mkdirSync(path.join(directory, slug));
      fs.writeFileSync(path.join(directory, slug, "index.html"), slug);
    }
    fs.writeFileSync(path.join(directory, "expired", "editorial.txt"), "preserve");
    const known = new Set(["active", "expired"]);
    removeExpiredVideoPages(directory, known, known);
    assert.ok(fs.existsSync(path.join(directory, "expired", "index.html")));
    removeExpiredVideoPages(directory, known, new Set(["active"]));
    assert.ok(!fs.existsSync(path.join(directory, "expired", "index.html")));
    assert.ok(fs.existsSync(path.join(directory, "active", "index.html")));
    assert.ok(fs.existsSync(path.join(directory, "evergreen", "index.html")));
    assert.equal(fs.readFileSync(path.join(directory, "expired", "editorial.txt"), "utf8"), "preserve");
    assert.throws(() => removeExpiredVideoPages(directory, new Set(["../escape"]), new Set()), /Unsafe/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("sitemap expectations follow tag thresholds and active competition videos", () => {
  const { inventorySitemapCount } = require("../../scripts/lib/inventory-routes.js");
  const shared = require("../../shared/page-data.js");
  const fixture = require("../fixtures/competition-lifecycle.json").activePublic;
  const aliases = require("../baselines/seo-baseline.json").canonicalAliases;
  const base = { ...fixture, tags: ["ussd-entry"], closingDate: "2026-10-31", isEndingSoon: false, isHighValue: false };
  const ending = { ...base, id: "ending", closingDate: "2026-09-30",
    featuredVideo: { youtubeId: "example", slug: "ending-video", durationSeconds: 20 } };
  try {
    shared.setReferenceDate("2026-09-24");
    assert.equal(inventorySitemapCount(shared.getPublishedActiveCompetitions([base, ending]), aliases), 2);
    shared.setReferenceDate("2026-10-02");
    assert.equal(inventorySitemapCount(shared.getPublishedActiveCompetitions([base, ending]), aliases), 0);
    assert.equal(inventorySitemapCount(shared.getPublishedActiveCompetitions([base, { ...base, id: "second" }]), aliases), 1);
    const eligibleBrand = Array.from({ length: shared.BRAND_PAGE_MIN_COMPETITIONS }, (_, index) =>
      ({ ...base, id: `vodacom-fixture-${index}`, brand: "Vodacom", tags: [] }));
    const beforeThreshold = inventorySitemapCount(eligibleBrand.slice(1), aliases);
    assert.equal(inventorySitemapCount(eligibleBrand, aliases), beforeThreshold + 2);
    assert.equal(inventorySitemapCount(shared.getPublishedActiveCompetitions([base, { ...base, publicationStatus: "held" }]), aliases), 0);
  } finally { shared.setReferenceDate(); }
});

test("a reviewed archive removal still requires an exact permanent HTTP result and an unlinked, disclosed page", () => {
  const { isConfirmedArchiveRemoval, validateArchiveSourceDisclosure } = require("../../scripts/validate-competition-links.js");
  const url = "https://example.org/campaign?x=1&y=2";
  const result = { url, finalUrl: url, lifecycle: "expired-archive", level: "warning", httpStatus: 404 };
  assert.ok(isConfirmedArchiveRemoval(result));
  assert.ok(isConfirmedArchiveRemoval({ ...result, httpStatus: 410 }));
  for (const httpStatus of [200, 403, 429, 500, null]) assert.equal(isConfirmedArchiveRemoval({ ...result, httpStatus }), false);
  assert.equal(isConfirmedArchiveRemoval({ ...result, lifecycle: "active" }), false);
  assert.equal(isConfirmedArchiveRemoval({ ...result, finalUrl: "https://example.org/error" }), false);
  const gonePage = "https://example.org/404/";
  assert.ok(isConfirmedArchiveRemoval({ ...result, finalUrl: gonePage }, gonePage));
  assert.equal(isConfirmedArchiveRemoval({ ...result, finalUrl: gonePage, httpStatus: 200 }, gonePage), false);
  assert.equal(isConfirmedArchiveRemoval({ ...result, finalUrl: "https://example.org/somewhere-else" }, gonePage), false);
  const review = { reviewedAt: "2026-01-01", evidence: "The original source returned 404.", unavailableUrls: [url] };
  const html = "<p>FreeHub could not verify a working link to the original campaign rules on 1 Jan 2026.</p>";
  assert.equal(validateArchiveSourceDisclosure(html, review), "");
  const redirectReview = { ...review, confirmedGoneRedirects: { [url]: gonePage } };
  assert.ok(validateArchiveSourceDisclosure(html + `<a href="${gonePage}">Source</a>`, redirectReview));
  assert.ok(validateArchiveSourceDisclosure(html, { ...review, evidence: "" }));
  assert.ok(validateArchiveSourceDisclosure("<h1>Closed</h1>", review));
  assert.ok(validateArchiveSourceDisclosure(html.replace("1 Jan", "2 Jan"), review));
  assert.ok(validateArchiveSourceDisclosure(html + '<a href="https://example.org/campaign?x=1&amp;y=2#artwork">Source</a>', review));
});

test("archive soft 404 removal requires the exact reviewed same-host error page and its title", () => {
  const { isConfirmedArchiveErrorPage, validateArchiveSourceDisclosure } = require("../../scripts/validate-competition-links.js");
  const url = "https://example.org/campaign";
  const errorPage = { url: "https://example.org/page-not-found", title: "Page not found | Example" };
  const result = {
    url, finalUrl: errorPage.url, pageTitle: errorPage.title, httpStatus: 200,
    lifecycle: "expired-archive", level: "warning", reason: "redirected-to-error-like-url"
  };
  assert.ok(isConfirmedArchiveErrorPage(result, errorPage));
  for (const unexpected of [
    { lifecycle: "active" }, { httpStatus: null }, { httpStatus: 403 },
    { reason: "ok" }, { pageTitle: undefined }, { pageTitle: "New campaign" },
    { finalUrl: url }, { finalUrl: "https://elsewhere.example.org/page-not-found" }
  ]) {
    assert.equal(isConfirmedArchiveErrorPage({ ...result, ...unexpected }, errorPage), false);
  }
  const review = {
    reviewedAt: "2026-01-01", evidence: "The campaign redirects to the promoter's page-not-found screen.",
    unavailableUrls: [url], confirmedGoneErrorPages: { [url]: errorPage }
  };
  const html = "<p>FreeHub could not verify a working link to the original campaign rules on 1 Jan 2026.</p>";
  assert.equal(validateArchiveSourceDisclosure(html, review), "");
  assert.ok(validateArchiveSourceDisclosure(html + `<a href="${errorPage.url}">Source</a>`, review));
});

test("live link probes share only exact results within a run and never overlap requests to one provider", async () => {
  const { createRunUrlProbe } = require("../../scripts/validate-competition-links.js");
  const calls = [];
  let release;
  const first = "https://example.org/rules?round=1";
  const second = "https://www.example.org/rules?round=2";
  const other = "https://other.example/rules";
  const probe = createRunUrlProbe(async url => {
    calls.push(url);
    if (url === first) await new Promise(resolve => { release = resolve; });
    return url === second ? 429 : 403;
  });
  const outstanding = [probe(first), probe(first), probe(second), probe(other)];
  await Promise.resolve();
  assert.deepEqual(calls, [first, other]);
  release();
  assert.deepEqual(await Promise.all(outstanding), [403, 403, 429, 403]);
  assert.deepEqual(calls, [first, other, second]);
  const freshRun = createRunUrlProbe(async () => 404);
  assert.equal(await freshRun(first), 404);
});
