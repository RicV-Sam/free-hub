const test = require("node:test");
const assert = require("node:assert/strict");
const shared = require("../../shared/page-data.js");
const { getReviewedGuides, upcomingPreviews, futurePreviewPaths } = require("../../scripts/lib/research-guides.js");
const { discoveryAliasFor, promotedDiscoverySlugs } = require("../../scripts/lib/inventory-routes.js");
const { createEditorialSectionsRenderer } = require("../../scripts/lib/editorial-sections.js");
const { buildMobileFeed } = require("../../scripts/lib/mobile-feed.js");

test("SA20 keeps its discovery link through preview, opening and archive without free entry claims", () => {
  const id = "betway-sa20-catch-five-million-season-5";
  const row = require("../../data/competitions.json").find(c => c.id === id);
  assert.equal(shared.getEntryCostLabel(row), "Venue access required");
  assert.equal(shared.getEntryCostLabel({ ...row, entryFeeAmount: 10 }), "Paid entry");
  assert.equal(shared.getEntryCostLabel({ ...row, purchaseRequired: true }), "Purchase required");
  assert.deepEqual(promotedDiscoverySlugs([], []), []);
  try {
    for (const time of ["15:29:59", "15:30:00"]) {
      shared.setReferenceTime(`2027-01-17T${time}+02:00`);
      const previews = upcomingPreviews(shared.getReferenceDate()).filter(guide => guide.id === id);
      const active = shared.getPublishedActiveCompetitions([row]);
      assert.equal(previews.length, Number(time === "15:29:59"));
      assert.equal(active.length, Number(time === "15:30:00"));
      assert.deepEqual(promotedDiscoverySlugs(active, [], previews), [id]);
    }
    shared.setReferenceTime("2027-02-22T09:00:00+02:00");
    assert.deepEqual(promotedDiscoverySlugs([], shared.getExpiredArchiveCompetitions([row])), [id]);
  } finally {
    shared.setReferenceTime();
  }
});

test("Shoprite preview links are withheld only before the guide exists", () => {
  const shoprite = "/guides/shoprite-back-to-school-bursaries-vouchers-2027/";
  assert.ok(futurePreviewPaths("2026-12-25").has(shoprite));
  assert.ok(!futurePreviewPaths("2026-12-26").has(shoprite));
  assert.ok(!futurePreviewPaths("2026-12-28").has(shoprite));
});

test("Shoprite school purchases start on 28 December and the preview never counts as an entry", () => {
  const id = "shoprite-back-to-school-bursaries-vouchers-2027";
  const row = require("../../data/competitions.json").find(item => item.id === id);
  assert.equal(row.purchaseRequired, true);
  try {
    for (const [date, preview, count] of [
      ["2026-12-27", true, 0],
      ["2026-12-28", false, 1],
      ["2027-02-07", false, 1],
      ["2027-02-08", false, 0],
    ]) {
      shared.setReferenceTime(date + "T12:00:00+02:00");
      assert.equal(upcomingPreviews(date).some(guide => guide.id === id), preview, date);
      assert.equal(shared.getPublishedActiveCompetitions([row]).length, count, date);
      assert.equal(buildMobileFeed([row], { asOfDate: date }).count, count, date);
    }
  } finally {
    shared.setReferenceTime();
  }
});

test("the old Nola discovery link follows the verified entry and its archive", () => {
  const id = "nola-whatsapp-summer-2026";
  const row = require("../../data/competitions.json").find(item => item.id === id);
  assert.equal(require("../../data/unverified-competitions.json").some(item => item.id === id), false);
  assert.equal(discoveryAliasFor(id), "nola-summer-drive-2026");
  assert.deepEqual(promotedDiscoverySlugs([row], []), [id]);
  assert.deepEqual(promotedDiscoverySlugs([], [row]), [id]);
});

test("Gagasi school previews open together, keep separate rules and leave the feed after 8 January", () => {
  const rows = require("../../data/competitions.json").filter(row =>
    ["gagasi-fm-back-to-school-2027", "gagasi-fm-adopt-a-school-2027"].includes(row.id));
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map(row => row.termsUrl)).size, 2);
  try {
    for (const [date, preview, count] of [
      ["2026-12-25", true, 0],
      ["2026-12-26", false, 2],
      ["2027-01-08", false, 2],
      ["2027-01-09", false, 0],
    ]) {
      shared.setReferenceTime(date + "T12:00:00+02:00");
      const previews = upcomingPreviews(date);
      for (const row of rows) {
        assert.equal(previews.some(guide => guide.slug === "guides/" + row.id), preview);
        assert.equal(row.url, row.termsUrl);
        assert.equal(row.entryCostType, "unknown");
      }
      assert.equal(shared.getPublishedActiveCompetitions(rows).length, count);
      assert.equal(buildMobileFeed(rows, { asOfDate: date }).count, count);
    }
  } finally {
    shared.setReferenceTime();
  }
});

test("the VW preview stays available for both scheduled builds before the stand opens", () => {
  const row = require("../../data/competitions.json").find(c => c.id === "vw-advanced-driving-sa-camp-fest-2027");
  try {
    for (const time of ["00:17:00", "08:17:00", "08:59:59", "09:00:00"]) {
      shared.setReferenceTime(`2027-02-05T${time}+02:00`);
      const preview = getReviewedGuides(shared.getReferenceDate()).find(page => page.slug === "guides/" + row.id);
      const open = time === "09:00:00";
      assert.equal(Boolean(preview), !open, time);
      assert.equal(shared.getPublishedActiveCompetitions([row]).length, Number(open), time);
    }
  } finally {
    shared.setReferenceTime();
  }
});

test("the Disney screening guide precedes the public competition without opening entry early", () => {
  const row = require("../../data/competitions.json").find(c => c.id === "disney-avengers-doomsday-emperors-palace-hampers");
  const previewAt = date => getReviewedGuides(date).find(page => page.slug === "guides/" + row.id);
  assert.equal(previewAt("2026-12-06"), undefined);
  assert.equal(previewAt("2026-12-07").id, row.id);
  assert.equal(shared.isCompetitionEntryOpen(row, Date.parse("2026-12-14T23:59:59+02:00")), false);
  assert.equal(previewAt("2026-12-15"), undefined);
  assert.equal(shared.isCompetitionEntryOpen(row, Date.parse("2026-12-15T12:00:00+02:00")), true);
  assert.equal(shared.isCompetitionEntryOpen(row, Date.parse(row.closingAt)), false);
});

test("an earlier editorial cutoff removes promotion without changing the official date", () => {
  const draw = require("../../data/competitions.json").find(item => item.id === "stimorol-volume-driver-2026");
  try {
    shared.setReferenceDate("2026-11-29");
    assert.equal(shared.isExpiredCompetition(draw), false);
    assert.equal(shared.isEditorialPromotionEnded(draw), false);
    assert.equal(shared.isActiveCompetition(draw), true);
    assert.equal(shared.isNoindexActiveCompetition({ ...draw, visibility: "noindex" }), true);
    assert.equal(buildMobileFeed([draw], { asOfDate: "2026-11-29" }).count, 1);
    shared.setReferenceDate("2026-11-30");
    assert.equal(shared.isExpiredCompetition(draw), true);
    assert.equal(shared.isEditorialPromotionEnded(draw), true);
    assert.equal(shared.isActiveCompetition(draw), false);
    assert.equal(shared.isNoindexActiveCompetition({ ...draw, visibility: "noindex" }), false);
    assert.equal(shared.getPublishedActiveCompetitions([draw]).length, 0);
    assert.equal(shared.getPublishedCoreActiveCompetitions([draw]).length, 0);
    assert.equal(buildMobileFeed([draw], { asOfDate: "2026-11-30" }).count, 0);
    assert.equal(draw.closingDate, "2026-11-30");
    assert.equal(shared.isExpiredCompetition({ closingDate: "2026-11-30" }), false);
    assert.equal(shared.getEffectiveCompetitionEndDate({ closingDate: "2026-11-30", editorialActiveUntil: "2026-12-01" }), "2026-11-30");
    assert.equal(shared.getEffectiveCompetitionEndDate({ closingDate: "2026-11-30", editorialActiveUntil: "2026-02-30" }), "2026-11-30");
    shared.setReferenceDate("2026-12-01");
    assert.equal(shared.isExpiredCompetition(draw), true);
    assert.equal(shared.isEditorialPromotionEnded(draw), false);
  } finally { shared.setReferenceDate(); }
});

test("dated guides keep only current calendar dates and become noindex after the last event", () => {
  const bySlug = date => new Map(getReviewedGuides(date).map(page => [page.slug, page]));
  const original = bySlug("2026-10-11");
  assert.equal(original.get("cape-town-waterfront-free-events").sections[0].table.rows.length, 5);
  const later = bySlug("2026-11-09");
  const remaining = later.get("cape-town-waterfront-free-events").sections[0].table.rows;
  assert.deepEqual(remaining.map(row => row[1]), ["22 November 2026", "4 December 2026"]);
  assert.equal(later.get("greyville-colours-of-mzansi-16-october-2026").noindex, true);
  assert.deepEqual(later.get("greyville-colours-of-mzansi-16-october-2026").actions, []);
  const ended = bySlug("2026-12-05").get("cape-town-waterfront-free-events");
  assert.equal(ended.noindex, true);
  assert.equal(ended.sections[0].table.rows.length, 0);
  assert.equal(ended.dateModified, "2026-10-11");
  assert.equal(bySlug("2026-12-05").get("coffee-rewards-south-africa").noindex, false);
});

test("editorial tables escape text and reject executable link schemes", () => {
  const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const renderer = createEditorialSectionsRenderer({ escapeHtml: escape, escapeAttribute: escape });
  const section = href => [{ heading: "<script>", paragraphs: [], table: { caption: "Dates", headers: ["Event"], rows: [[{ label: "<img>", href }]] } }];
  const html = renderer.renderSections(section("https://example.com/event"));
  assert.ok(html.includes('scope="row"'));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&lt;img&gt;"));
  assert.throws(() => renderer.renderSections(section("javascript:alert(1)")), /unsupported destination/);
  assert.throws(() => renderer.renderSections(section("//other.example/")), /unsupported destination/);
});

test("related links disappear when their destination is unavailable", () => {
  const escape = value => String(value);
  const renderer = createEditorialSectionsRenderer({
    escapeHtml: escape, escapeAttribute: escape,
    isLinkAvailable: link => link.href !== "/deal/overdue/",
  });
  const html = renderer.renderListingDetails({ sections: [], relatedLinks: [
    { label: "Overdue deal", href: "/deal/overdue/" },
    { label: "Current guide", href: "/free-stuff-south-africa/" },
  ] });
  assert.ok(!html.includes("/deal/overdue/"));
  assert.ok(html.includes("/free-stuff-south-africa/"));
});
