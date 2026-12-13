const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const shared = require("../../shared/page-data.js");
const winners = require("../../scripts/lib/competition-winners.js");

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "fixtures", "competition-lifecycle.json"), "utf8")
);

test("previous winners include only closed public draws with reviewed organiser evidence", () => {
  try {
    shared.setReferenceDate("2026-12-13");
    const base = { ...fixtures.expiredConfirmedResult, brand: "Example", visibility: "public" };
    const newer = { ...base, id: "recent-draw", closingDate: "2026-11-02", resultCheckedAt: "2026-12-13" };
    const excluded = [
      { doNotPublish: true }, { visibility: "noindex" }, { visibility: "club_only" },
      { verificationStatus: "held" }, { resultStatus: "" }, { resultSourceUrl: "https://unrelated.invalid/draw" },
      { resultCheckedAt: "2026-12-14" }, { closingDate: "2026-12-19" }, { winnerDisplayName: "" },
    ].map((patch, index) => ({ ...base, id: "excluded-" + index, ...patch }));
    const results = winners.getResults([base, ...excluded, newer]);
    assert.deepEqual(results, [newer, base]);
    assert.equal(winners.definition([]).noindex, true);
    assert.equal(winners.structuredList([]), undefined);
    assert.equal(winners.definition(results).dateModified, "2026-12-13");
    const list = winners.structuredList(results);
    assert.equal(list.numberOfItems, 2);
    assert.equal(list.itemListElement[0].url, shared.CANONICAL_ORIGIN + "/competition/" + shared.getCompetitionSlug(newer) + "/");
    const html = winners.renderResults(results, { escapeHtml: String, escapeAttribute: String });
    assert.equal((html.match(/<li class="winner-entry">/g) || []).length, 2);
    assert.ok(html.includes(base.resultSourceUrl) && html.includes(base.winnerDisplayName));
    assert.doesNotMatch(html, /\/out\/|excluded-/);
  } finally { shared.setReferenceDate(); }
});

test("legacy tag URLs use the canonical hub eligibility and ordering even when stored flags disagree", () => {
  try {
    shared.setReferenceDate("2026-12-10");
    const base = { ...fixtures.activePublic, closingDate: "2026-12-15" };
    const records = [
      { ...base, id: "current", isEndingSoon: false },
      { ...base, id: "later", isEndingSoon: true, closingDate: "2026-12-28" },
      { ...base, id: "sms", entryFeeAmount: 3, tags: ["sms-entry"] },
    ];
    for (const [tag, hub] of Object.entries(shared.TAG_HUB_SLUGS)) {
      const aliasRoute = shared.getRouteContext(`/tag/${tag}/`);
      const hubRoute = shared.getRouteContext(`/${hub}/`);
      assert.equal(shared.getPageCopy(aliasRoute).canonical, shared.getPageCopy(hubRoute).canonical);
      assert.deepEqual(shared.filterCompetitionsByRoute(records, aliasRoute), shared.filterCompetitionsByRoute(records, hubRoute));
    }
    assert.ok(shared.getTagFilteredCompetitions(records, "ending-soon").some(row => row.id === "current"));
    assert.ok(!shared.getTagFilteredCompetitions(records, "ending-soon").some(row => row.id === "later"));
    assert.ok(!shared.getTagFilteredCompetitions(records, "free-entry").some(row => row.id === "sms"));
  } finally { shared.setReferenceDate(); }
});

test("international hub requires verified South African eligibility and strictly free active entry", () => {
  const valid = { ...fixtures.activePublic, region: "International", southAfricanEligibilityVerified: true };
  const variants = [
    valid,
    { ...valid, id: "unknown-eligibility", southAfricanEligibilityVerified: undefined },
    { ...valid, id: "ineligible", southAfricanEligibilityVerified: false },
    { ...valid, id: "local", region: "South Africa" },
    { ...valid, id: "purchase", purchaseRequired: true },
    { ...valid, id: "unknown-cost", entryCostType: "unknown" },
    { ...valid, id: "fee", entryFeeAmount: 10 },
    { ...valid, id: "charged-sms", tags: ["sms-entry"] },
    { ...valid, id: "expired", closingDate: "2000-01-01" },
    { ...valid, id: "held", publicationStatus: "held", verificationStatus: "held" },
  ];
  assert.deepEqual(shared.getHubFilteredCompetitions(variants, "international-competitions").map(x => x.id), [valid.id]);
  assert.equal(shared.HUB_SLUGS.includes("international-competitions"), true);
});

test("prize card headings keep stated quantities without inserting an article", () => {
  const headline = (prizeName) => shared.getCardHeadline({ prizeName, prizeType: "car" });
  assert.equal(headline("One Suzuki Swift 1.2 GL Auto"), "Win one Suzuki Swift 1.2 GL Auto");
  assert.equal(headline("1 of 2 Suzuki Swift cars"), "Win 1 of 2 Suzuki Swift cars");
  assert.equal(headline("Audi Q3"), "Win an Audi Q3");
});

test("international prize amounts retain their currency without converting to rand", () => {
  assert.equal(shared.getPrizeCue({ prizeType: "cash", prizeValueAmount: 500, prizeValueCurrency: "USD" }), "US$500 cash");
  assert.equal(shared.getCardHeadline({ prizeType: "cash", prizeValueAmount: 500, prizeValueCurrency: "USD" }), "Win US$500 Cash");
  assert.equal(shared.formatPrizeAmount({ prizeValueAmount: 500, prizeValueCurrency: "EUR" }), "€500");
  assert.equal(shared.formatPrizeAmount({ prizeValueAmount: 500, prizeValueCurrency: "ZAR" }), "R500");
  assert.equal(shared.formatPrizeAmount({ prizeValueAmount: 500 }), "R500");
  assert.equal(shared.formatPrizeAmount({ prizeValueCurrency: "USD" }), "");
});

test("active public competitions are published, public, and sitemap-eligible", () => {
  assert.equal(shared.isPublishedCompetition(fixtures.activePublic), true);
  assert.equal(shared.isPublicCompetition(fixtures.activePublic), true);
  assert.equal(shared.isActiveCompetition(fixtures.activePublic), true);
  assert.equal(shared.isNoindexActiveCompetition(fixtures.activePublic), false);
});

test("an explicit reference date makes lifecycle checks deterministic", () => {
  shared.setReferenceDate("2026-08-06");

  try {
    assert.equal(shared.getDaysUntilClosing("2026-08-06"), 0);
    assert.equal(shared.getDaysUntilClosing("2026-08-07"), 1);
    assert.equal(shared.isClosingWithinDays("2026-08-13", 7), true);
    assert.equal(shared.isClosingWithinDays("2026-08-14", 7), false);
  } finally {
    shared.setReferenceDate();
  }
});

test("verified timestamp deadlines close public and noindex entry exactly at the cutoff", () => {
  const competition = { ...fixtures.activePublic, closingDate: "2026-11-01", closingAt: "2026-10-31T23:59:00Z" };
  const noindex = { ...competition, visibility: "noindex" };
  try {
    for (const [now, open] of [["2026-10-31T23:58:59.999Z", true], ["2026-10-31T23:59:00Z", false], ["2026-11-01T00:00:00Z", false]]) {
      shared.setReferenceTime(now);
      assert.equal(shared.isActiveCompetition(competition), open, now);
      assert.equal(shared.isNoindexActiveCompetition(noindex), open, now);
      assert.equal(shared.isExpiredCompetition(competition), !open, now);
      assert.equal(shared.isIndexableClosedCompetition(competition), !open, now);
      assert.equal(shared.getPublishedActiveCompetitions([competition]).length, open ? 1 : 0);
    }
    assert.equal(shared.getCompetitionClosingTimestamp({ ...competition, closingAt: "2026-11-01T01:59:00+02:00" }), Date.parse(competition.closingAt));
  } finally { shared.setReferenceDate(); }
});

test("date-only entry remains open through the entire South African closing day", () => {
  const competition = { ...fixtures.activePublic, closingDate: "2026-11-01" };
  try {
    shared.setReferenceTime("2026-11-01T21:59:59.999Z");
    assert.equal(shared.isActiveCompetition(competition), true);
    shared.setReferenceTime("2026-11-01T22:00:00Z");
    assert.equal(shared.isActiveCompetition(competition), false);
    assert.equal(shared.isExpiredCompetition(competition), true);
    shared.setReferenceDate("2026-11-01");
    assert.equal(shared.getReferenceTimestamp(), Date.parse("2026-11-01T12:00:00+02:00"));
    assert.equal(shared.isActiveCompetition(competition), true);
    shared.setReferenceDate("2026-11-02");
    assert.equal(shared.isExpiredCompetition(competition), true);
  } finally { shared.setReferenceDate(); }
});

test("invalid provided precise deadlines fail closed without inventing archival status", () => {
  for (const closingAt of [undefined, null, "", 1793491140000, "2026-11-01", "2026-11-01T01:59:00", "2026-02-30T01:59:00Z", "2026-11-01T24:00:00Z", "2026-11-01T01:60:00Z", "2026-11-01T01:59:60Z", "2026-11-01T01:59:00+24:00", "2026-11-01T01:59:00-00:00"]) {
    const competition = { ...fixtures.activePublic, closingAt };
    assert.equal(Number.isNaN(shared.getCompetitionClosingTimestamp(competition)), true, String(closingAt));
    assert.equal(shared.isActiveCompetition(competition), false, String(closingAt));
    assert.equal(shared.isNoindexActiveCompetition({ ...competition, visibility: "noindex" }), false, String(closingAt));
    assert.equal(shared.isExpiredCompetition(competition), false, String(closingAt));
    assert.equal(shared.isIndexableClosedCompetition(competition), false, String(closingAt));
    assert.throws(() => shared.validateCompetitionDeadline(competition), /fixture-active-public.*invalid closingAt/);
  }
  assert.equal(shared.validateCompetitionDeadline(fixtures.activePublic), true);
});

test("an exact time cannot extend a date or an earlier editorial promotion cutoff", () => {
  const competition = { ...fixtures.activePublic, closingDate: "2026-11-05", closingAt: "2026-11-05T18:00:00+02:00", editorialActiveUntil: "2026-11-01" };
  assert.equal(shared.getCompetitionClosingTimestamp(competition), Date.parse("2026-11-02T00:00:00+02:00"));
  assert.equal(shared.getCompetitionClosingTimestamp({ ...competition, editorialActiveUntil: undefined, closingAt: "2026-11-10T18:00:00+02:00" }), Date.parse("2026-11-06T00:00:00+02:00"));
  try {
    shared.setReferenceTime("2026-11-02T00:00:00+02:00");
    assert.equal(shared.isExpiredCompetition(competition), true);
    assert.equal(shared.isEditorialPromotionEnded(competition), true);
    const earlierOfficialTime = { ...competition, closingAt: "2026-11-01T01:59:00+02:00" };
    assert.equal(shared.isEditorialPromotionEnded(earlierOfficialTime), false);
  } finally { shared.setReferenceDate(); }
});

test("one generator build keeps a consistent instant across an entry cutoff", () => {
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "../../scripts/generate-pages.js"), "utf8");
  const setupStart = source.indexOf("const BUILD_DATE_ISO =");
  const setupEnd = source.indexOf("// Validate before any generated files are written.", setupStart);
  assert.ok(setupStart >= 0 && setupEnd > setupStart, "generator clock setup must be available to exercise");
  const clockSetup = source.slice(setupStart, setupEnd);
  const competition = { ...fixtures.activePublic, closingDate: "2030-01-15", closingAt: "2030-01-15T12:00:00+02:00" };
  const cutoff = Date.parse(competition.closingAt);
  let clock = cutoff - 1;
  const originalNow = Date.now;
  class BuildDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const initialiseBuild = (env = {}) => vm.runInNewContext(clockSetup, {
    process: { env }, shared, Date: BuildDate, getLocalIsoDate: date => shared.getSouthAfricanDate(date),
  });
  try {
    Date.now = () => clock;
    initialiseBuild({ FREEHUB_BUILD_DATE: "2020-01-01" });
    const firstSelection = shared.getPublishedActiveCompetitions([competition]);
    assert.equal(firstSelection.length, 1);
    clock = cutoff + 1;
    assert.equal(shared.getReferenceTimestamp(), cutoff - 1, "later renderers must use the original build instant");
    assert.equal(shared.getPublishedActiveCompetitions([competition]).length, 1, "later feeds must agree with the first selection");
    assert.equal(shared.isExpiredCompetition(firstSelection[0]), false, "a selected active record must not render as closed in the same build");

    initialiseBuild({ FREEHUB_AS_OF_DATE: "2030-01-16" });
    assert.equal(shared.getReferenceTimestamp(), Date.parse("2030-01-16T12:00:00+02:00"));
    assert.equal(shared.isExpiredCompetition(competition), true);
    initialiseBuild({ FREEHUB_AS_OF_DATE: "2030-01-16", FREEHUB_AS_OF_TIME: "2030-01-15T11:59:59+02:00" });
    assert.equal(shared.getReferenceTimestamp(), Date.parse("2030-01-15T11:59:59+02:00"), "explicit time takes precedence over the date fixture");
    assert.equal(shared.isActiveCompetition(competition), true);
  } finally {
    Date.now = originalNow;
    shared.setReferenceDate();
  }
});

test("active noindex and Club competitions stay outside public active collections", () => {
  assert.equal(shared.isPublishedCompetition(fixtures.activeNoindex), true);
  assert.equal(shared.isNoindexActiveCompetition(fixtures.activeNoindex), true);
  assert.equal(shared.isActiveCompetition(fixtures.activeNoindex), false);
  assert.equal(shared.isClubOnlyCompetition(fixtures.clubOnly), true);
  assert.equal(shared.isActiveCompetition(fixtures.clubOnly), false);
});

test("expired published records retain verified detail eligibility but not active status", () => {
  assert.equal(shared.isExpiredCompetition(fixtures.expiredPublished), true);
  assert.equal(shared.isExpiredArchiveEligibleCompetition(fixtures.expiredPublished), true);
  assert.equal(shared.isActiveCompetition(fixtures.expiredPublished), false);
  assert.equal(shared.isExpiredArchiveEligibleCompetition(fixtures.expiredMissingEvidence), false);
});

test("public closed archives are indexable without a winner while restricted records remain excluded", () => {
  assert.equal(shared.isIndexableClosedCompetition(fixtures.expiredPublished), true);
  assert.equal(shared.hasVerifiedCompetitionResult(fixtures.expiredPublished), false);
  for (const override of [
    { visibility: "noindex" }, { visibility: "club_only" },
    { verificationStatus: "rejected" }, { publicationStatus: "held" },
    { publicationStatus: "archived-low-value" }, { doNotPublish: true },
    { closingDate: "2099-12-31" }, { termsUrl: "", sourceUrl: "", url: "" },
  ]) {
    assert.equal(shared.isIndexableClosedCompetition({ ...fixtures.expiredPublished, ...override }), false, JSON.stringify(override));
  }
});

test("only complete official result evidence permits a confirmed winner claim", () => {
  assert.equal(shared.hasVerifiedCompetitionResult(fixtures.expiredConfirmedResult), true);
  assert.equal(shared.isIndexableConfirmedResultCompetition(fixtures.expiredConfirmedResult), true);

  assert.equal(
    shared.hasVerifiedCompetitionResult({
      ...fixtures.expiredConfirmedResult,
      resultSourceUrl: "https://news.example.net/winner-announced",
    }),
    false
  );
  assert.equal(
    shared.hasVerifiedCompetitionResult({
      ...fixtures.expiredConfirmedResult,
      resultSummary: "Winner announced.",
    }),
    false
  );
  assert.equal(
    shared.hasVerifiedCompetitionResult({
      ...fixtures.expiredConfirmedResult,
      resultFulfilmentStatus: "unknown",
    }),
    false
  );
});

test("confirmed results reject invalid, rollover and future review dates", () => {
  shared.setReferenceDate("2026-09-08");
  try {
    for (const resultCheckedAt of ["", "2026-99-99", "2026-02-30", "2026-09-09", "2099-01-01"]) {
      assert.equal(shared.hasVerifiedCompetitionResult({ ...fixtures.expiredConfirmedResult, resultCheckedAt }), false, resultCheckedAt);
    }
    assert.equal(shared.hasVerifiedCompetitionResult({ ...fixtures.expiredConfirmedResult, resultCheckedAt: "2026-09-08" }), true);
    assert.equal(shared.hasVerifiedCompetitionResult({ ...fixtures.expiredConfirmedResult, resultSourceUrl: fixtures.expiredConfirmedResult.resultSourceUrl.replace("https://", "https://user:password@") }), false);
  } finally {
    shared.setReferenceDate();
  }
});

test("archived-low-value, held, rejected, and doNotPublish states remain isolated", () => {
  assert.equal(shared.isArchivedLowValueCompetition(fixtures.archivedLowValue), true);
  assert.equal(shared.isPublishedCompetition(fixtures.archivedLowValue), false);
  assert.equal(shared.isPublishedCompetition(fixtures.held), false);
  assert.equal(shared.isActiveCompetition(fixtures.held), false);
  assert.equal(shared.isPublishedCompetition(fixtures.rejected), false);
  assert.equal(shared.isActiveCompetition(fixtures.rejected), false);
});

test("known cost types keep their current display labels", () => {
  assert.equal(shared.getEntryCostLabel(fixtures.freeCost), "Free entry");
  assert.equal(shared.getEntryCostLabel(fixtures.purchaseCost), "Purchase required");
  assert.equal(shared.getEntryCostLabel(fixtures.paidCost), "Paid entry");
  assert.equal(shared.getEntryCostLabel(fixtures.unknownCost), "Entry requirements unclear");
});

test("the school fundraising challenge is labelled without implying free or ticket entry", () => {
  const challenge = require("../../data/competitions.json").find(record => record.id === "hot-cares-schools-challenge-2026");
  assert.equal(shared.getEntryCostLabel(challenge), "Fundraising required");
  assert.equal(shared.isPaidEntryCompetition(challenge), false);
  assert.notEqual(shared.getEntryCostClassification(challenge), "free_entry");
  assert.match(challenge.entryCostSummary, /Cash funds raised/);
});

test("missing and unrecognized cost values fail closed", () => {
  assert.equal(shared.getEntryCostClassification(fixtures.missingCost), "unclear");
  assert.equal(shared.getEntryCostClassification(fixtures.unrecognizedCost), "unclear");
  assert.equal(shared.getEntryCostLabel(fixtures.missingCost), "Entry requirements unclear");
  assert.equal(shared.getEntryCostLabel(fixtures.unrecognizedCost), "Entry requirements unclear");
});

test("explicit legacy cost evidence remains exhaustive without a free default", () => {
  assert.equal(shared.getEntryCostLabel(fixtures.missingWithFreeEvidence), "Free entry");
  assert.equal(shared.getEntryCostLabel(fixtures.missingWithPurchaseEvidence), "Purchase required");
  assert.equal(shared.getEntryCostLabel(fixtures.legacyTillSlipCost), "Purchase required");
  assert.equal(shared.getEntryCostLabel(fixtures.legacyLoyaltyCost), "Purchase required");
  assert.equal(shared.getEntryCostLabel(fixtures.conditionalFreeCost), "Free entry");
  assert.equal(shared.getEntryCostLabel(fixtures.conditionalUnclearCost), "Entry requirements unclear");
});

test("voucher discovery accepts voucher value and rejects category-only hamper matches", () => {
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "R500 Clicks cashback" }), true);
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "Airtime and data bundles" }), true);
  assert.equal(shared.isVoucherPrizeCompetition({ title: "Win a R2,000 gift card" }), true);
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "R500 eVoucher" }), true);
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "R1,000 gift-card" }), true);
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "Montblanc Explorer gift set" }), false);
  assert.equal(shared.isVoucherPrizeCompetition({ prizeName: "Beauty product hamper" }), false);
});

test("grocery discovery matches the prize rather than the entry retailer", () => {
  assert.equal(
    shared.isGroceryPrizeCompetition({ prizeName: "R500 digital SPAR voucher" }),
    true
  );
  assert.equal(
    shared.isGroceryPrizeCompetition({ prizeName: "Checkers vouchers and an air fryer" }),
    true
  );
  assert.equal(
    shared.isGroceryPrizeCompetition({ prizeName: "A trolley of groceries" }),
    true
  );
  assert.equal(
    shared.isGroceryPrizeCompetition({
      brand: "Shoprite",
      prizeName: "R1,500 UNIQ fashion voucher",
      tags: ["purchase-required"],
    }),
    false
  );
  assert.equal(
    shared.isGroceryPrizeCompetition({
      brand: "Denny",
      prizeName: "R100,000 cash",
      tags: ["food", "purchase-required"],
    }),
    false
  );
});

test("win-a-car discovery matches vehicle prizes rather than automotive entry context", () => {
  assert.equal(shared.isVehicleRelatedCompetition({ prizeType: "car" }), true);
  assert.equal(shared.isVehicleRelatedCompetition({ prizeName: "Toyota Hilux Single Cab bakkie" }), true);
  assert.equal(
    shared.isVehicleRelatedCompetition({
      title: "Volkswagen EasyDrive Maintenance Plan Competition",
      summary: "Buy a Volkswagen maintenance plan for a chance to win fuel and retailer vouchers.",
      prizeName: "Fuel, merchandise, retailer, travel and spa vouchers",
      prizeType: "voucher",
      requiredProduct: "Volkswagen EasyDrive Maintenance Plan",
      tags: ["vouchers", "cars", "purchase-required"],
    }),
    false
  );
});

test("car hub and its aliases show vehicles to keep, including mixed prizes", () => {
  const base = fixtures.activePublic;
  const records = [
    { ...base, id: "travel", category: "Holidays", prizeName: "Getaway for two", prizeContext: "Includes flights, car hire and accommodation" },
    { ...base, id: "fuel", category: "Cars", prizeType: "voucher", prizeName: "A R5,000 fuel voucher" },
    { ...base, id: "shoes", title: "Win shoes with CAR magazine", prizeType: "product", prizeName: "A pair of shoes" },
    { ...base, id: "seat", title: "Win a car seat", prizeName: "An infant car seat" },
    { ...base, id: "rental", tags: ["cars"], prizeName: "A week's use of a new SUV" },
    { ...base, id: "discount", prizeName: "R5,000 towards a car" },
    { ...base, id: "toy", prizeName: "A remote-control car" },
    { ...base, id: "mixed", category: "Holidays", prizeType: "car", prizeName: "Citroën Basalt and two travel vouchers", brand: "First Car Rental" },
    { ...base, id: "secondary", category: "Cash", tags: ["vehicle-prize"], prizeName: "A cash prize or a Suzuki Swift" },
    { ...base, id: "closed", prizeType: "car", closingDate: "2000-01-01" },
    { ...base, id: "held", prizeType: "vehicle", publicationStatus: "held", verificationStatus: "held" },
  ];
  for (const url of ["/win-a-car/", "/category/cars/", "/tag/win-a-car/"]) {
    const matches = shared.filterCompetitionsByRoute(records, shared.getRouteContext(url));
    assert.deepEqual(matches.map((competition) => competition.id), ["mixed", "secondary"], url);
  }
});

test("experience discovery uses explicit prize classification", () => {
  assert.equal(shared.isExperiencePrizeCompetition({ prizeType: "experience" }), true);
  assert.equal(shared.isExperiencePrizeCompetition({ tags: ["experience-prize"] }), true);
  assert.equal(
    shared.isExperiencePrizeCompetition({
      prizeType: "voucher",
      prizeName: "Travel voucher",
      category: "Holidays",
    }),
    false
  );
});

test("evergreen grocery and experience routes keep only active public prize matches", () => {
  const activeBase = {
    verificationStatus: "published",
    closingDate: "2999-12-31",
  };
  const records = [
    {
      ...activeBase,
      id: "active-groceries",
      title: "Active groceries",
      category: "Vouchers",
      prizeName: "R1,000 Checkers voucher",
    },
    {
      ...activeBase,
      id: "active-experience",
      title: "Active experience",
      category: "Sports",
      prizeType: "experience",
    },
    {
      ...activeBase,
      id: "held-groceries",
      title: "Held groceries",
      category: "Vouchers",
      prizeName: "A grocery basket",
      publicationStatus: "held",
    },
    {
      ...activeBase,
      id: "private-experience",
      title: "Private experience",
      category: "Lifestyle",
      prizeType: "experience",
      doNotPublish: true,
    },
    {
      ...activeBase,
      id: "expired-groceries",
      title: "Expired groceries",
      category: "Vouchers",
      prizeName: "A supermarket voucher",
      closingDate: "2000-01-01",
    },
  ];

  const groceryRoute = shared.getRouteContext("/category/groceries/");
  const experienceRoute = shared.getRouteContext("/category/experiences/");

  assert.deepEqual(
    shared.filterCompetitionsByRoute(records, groceryRoute).map((competition) => competition.id),
    ["active-groceries"]
  );
  assert.deepEqual(
    shared.filterCompetitionsByRoute(records, experienceRoute).map((competition) => competition.id),
    ["active-experience"]
  );
  assert.equal(shared.getPageCopy(groceryRoute).canonical, "https://freehub.co.za/category/groceries/");
  assert.equal(shared.getPageCopy(experienceRoute).canonical, "https://freehub.co.za/category/experiences/");
  assert.equal(
    shared.getPageCopy(shared.getRouteContext("/category/cars/")).canonical,
    "https://freehub.co.za/win-a-car/"
  );
});

test("unapproved paid-entry records stay noindex", () => {
  const raffle = {
    id: "unapproved-raffle",
    title: "Unapproved raffle",
    verificationStatus: "published",
    closingDate: "2999-12-31",
    entryCostType: "paid-entry",
    entryFeeLabel: "R100 per ticket",
    tags: ["paid-entry", "raffle"],
  };

  assert.equal(shared.isPaidEntryCompetition(raffle), true);
  assert.equal(shared.isVerifiedPaidEntryCompetition(raffle), false);
  assert.equal(shared.getCompetitionVisibility(raffle), "noindex");
  assert.equal(shared.isActiveCompetition(raffle), false);
});

test("approved paid-entry records are indexed only in the verified paid-entry collection", () => {
  const raffle = {
    id: "approved-raffle",
    title: "Approved raffle",
    verificationStatus: "published",
    closingDate: "2999-12-31",
    visibility: "public",
    entryCostType: "paid-entry",
    entryFeeLabel: "R100 per ticket",
    tags: ["paid-entry", "raffle"],
    paidEntryReviewStatus: "approved",
  };
  const freeCompetition = {
    id: "free-competition",
    title: "Free competition",
    verificationStatus: "published",
    closingDate: "2999-12-31",
    entryCostType: "free-entry",
  };
  const records = [raffle, freeCompetition];

  assert.equal(shared.isVerifiedPaidEntryCompetition(raffle), true);
  assert.equal(shared.isCoreCompetition(raffle), false);
  assert.equal(shared.isActiveCompetition(raffle), true);
  assert.deepEqual(
    shared.getPublishedCoreActiveCompetitions(records).map((competition) => competition.id),
    ["free-competition"]
  );
  assert.deepEqual(
    shared
      .filterCompetitionsByRoute(records, shared.getRouteContext("/paid-entry-competitions/"))
      .map((competition) => competition.id),
    ["approved-raffle"]
  );
  assert.deepEqual(
    shared
      .filterCompetitionsByRoute(records, shared.getRouteContext("/competitions/"))
      .map((competition) => competition.id),
    ["free-competition"]
  );
  assert.match(
    shared.getPageCopy(shared.getRouteContext("/paid-entry-competitions/")).heading,
    /Verified Paid-Entry/
  );
});

test("a free newsletter signup is not treated as a paid subscription", () => {
  const newsletterCompetition = {
    title: "Newsletter getaway",
    verificationStatus: "published",
    closingDate: "2999-12-31",
    entryCostType: "free-entry",
    entryFeeLabel: "No fee; newsletter subscription required",
    entryChannel: "Subscribe to the free newsletter",
    tags: [],
  };
  const paidSubscriptionCompetition = {
    ...newsletterCompetition,
    title: "Paid subscription prize",
    tags: ["subscription-required"],
  };

  assert.equal(shared.isGreyAreaCompetition(newsletterCompetition), false);
  assert.equal(shared.getCompetitionVisibility(newsletterCompetition), "public");
  assert.equal(shared.isGreyAreaCompetition(paidSubscriptionCompetition), true);
  assert.equal(shared.getCompetitionVisibility(paidSubscriptionCompetition), "noindex");
});

test("scheduled entries open at the stated instant and malformed opening times stay closed", () => {
  const campaign = { closingDate: "2026-12-11", opensAt: "2026-12-03T00:00:00+02:00" };
  const opening = Date.parse(campaign.opensAt);
  assert.equal(shared.isCompetitionEntryOpen(campaign, opening - 1), false);
  assert.equal(shared.isCompetitionEntryOpen(campaign, opening), true);
  assert.equal(shared.isCompetitionEntryOpen({ ...campaign, opensAt: "invalid" }, opening), false);
  assert.equal(shared.isCompetitionEntryOpen(campaign, Date.parse("2026-12-12T00:00:00+02:00")), false);
});
