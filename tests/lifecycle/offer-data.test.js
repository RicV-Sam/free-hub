const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Ajv2020 = require("ajv/dist/2020");
const addFormats = require("ajv-formats");
const offerData = require("../../shared/offer-data.js");
const { getOfferBaselineCounts } = require("../../scripts/lib/offer-baseline-counts.js");

function fixture(overrides = {}) {
  return {
    id: "fixture-coupon", slug: "fixture-coupon", type: "coupon", brand: "Fixture Store", brandSlug: "fixture-store",
    title: "Fixture development coupon", summary: "Test-only fixture.", couponCode: "TESTONLY",
    destinationUrl: "https://example.co.za/offer", sourceUrl: "https://example.co.za/terms", category: "groceries",
    startsAt: "2026-08-01", expiresAt: "2026-08-31", lastChecked: "2026-08-07", reviewDueAt: "2026-08-14",
    terms: "Test fixture only.", publicationStatus: "published", verificationStatus: "verified", country: "ZA",
    affiliate: false, sponsored: false, publishedAt: "2026-08-07", updatedAt: "2026-08-07", ...overrides,
  };
}

test("coupon and deal records validate with distinct code rules", () => {
  assert.equal(offerData.validateOffer(fixture()).valid, true);
  const deal = fixture({ id: "fixture-deal", slug: "fixture-deal", type: "deal" });
  delete deal.couponCode;
  assert.equal(offerData.validateOffer(deal).valid, true);
  assert.match(offerData.validateOffer(fixture({ couponCode: undefined })).errors.join(" "), /couponCode/);
  assert.match(offerData.validateOffer({ ...deal, couponCode: "NOT-ALLOWED" }).errors.join(" "), /must not include/);
});

test("offer categories use the controlled portal taxonomy", () => {
  assert.deepEqual(offerData.CATEGORIES, [
    "groceries", "restaurants-takeaways", "fashion", "beauty-health",
    "electronics-appliances", "home-garden", "baby-kids", "pets", "travel",
    "entertainment", "mobile-data", "banking-rewards", "sports-outdoors", "other",
  ]);
  assert.equal(offerData.CATEGORY_DEFINITIONS.groceries.label, "Groceries");
  assert.equal(offerData.CATEGORY_DEFINITIONS.other.indexable, false);
  assert.equal(offerData.validateOffer(fixture({ category: "electronics" })).valid, false);
});

test("public offers fail closed on lifecycle and review dates", () => {
  assert.equal(offerData.isPublicOffer(fixture(), { asOfDate: "2026-08-07" }), true);
  assert.equal(offerData.isPublicOffer(fixture(), {}), false);
  assert.equal(offerData.isPublicOffer(fixture({ publicationStatus: "review" }), { asOfDate: "2026-08-07" }), false);
  assert.equal(offerData.isPublicOffer(fixture({ reviewDueAt: "2026-08-06" }), { asOfDate: "2026-08-07" }), false);
  assert.equal(offerData.isPublicOffer(fixture({ expiresAt: "2026-08-06" }), { asOfDate: "2026-08-07" }), false);
});

test("offer routes and exact feature flag are safe", () => {
  assert.equal(offerData.getOfferPath(fixture()), "/coupon/fixture-coupon/");
  assert.equal(offerData.getOfferExitPath(fixture()), "/out/coupon/fixture-coupon/");
  assert.equal(offerData.isOfferFeatureEnabled("true"), true);
  assert.equal(offerData.isOfferFeatureEnabled("TRUE"), false);
  assert.equal(offerData.getOfferContentType(fixture()), "coupon");
  const deal = fixture({ id: "fixture-deal", slug: "fixture-deal", type: "deal" });
  delete deal.couponCode;
  assert.equal(offerData.getOfferContentType(deal), "promotion");
  assert.throws(() => offerData.getOfferPath("../unsafe"), /valid offer/);
});

test("registry rejects duplicate identifiers and production records are validated", () => {
  assert.equal(offerData.validateOfferRegistry([fixture(), fixture()]).valid, false);
  const registry = require("../../data/offers.json");
  assert.equal(registry.length, 298);
  assert.equal(offerData.validateOfferRegistry(registry).valid, true);
  assert.deepEqual(
    registry.reduce((counts, offer) => ({ ...counts, [offer.type]: counts[offer.type] + 1 }), { coupon: 0, deal: 0 }),
    { coupon: 27, deal: 271 }
  );
  const allowedSourceHosts = new Set([
    "www.yellowsubtrading.co.za", "www.crazyplastics.co.za", "www.aheers.co.za",
    "www.naat.co.za", "majestysa.co.za", "schutteprints.co.za",
    "fishaways.co.za", "kingpie.co.za", "daddysdeals.co.za", "gimmeonline.co.za",
    "leroymerlin.co.za", "www.samsung.com",
    "koodoo.co.za",
    "www.melonmobile.co.za", "capewheel.co.za", "trailoflights.co.za",
    "lego-gybc.co.za", "explore.waterfront.co.za", "bluffmeatsupply.co.za",
    "salomonsports.co.za", "www.termsconditions.co.za", "cinecentre.co.za",
    "flights.cathaypacific.com",
    "consumer.huawei.com",
    "www.dreamsunlimited.co.za",
    "www.nintendo.co.za", "funnyfestival.co.za", "news.wine.co.za",
    "order.kfc.co.za", "bargainbooks.co.za",
    "grootphesantekraal.co.za", "noxwholesalers.co.za", "www.farfetch.com",
    "www.asus.com", "www.ebucks.com",
    "www.cfaomobility.co.za", "www.patchamplace.co.za",
    "store.steampowered.com",
    "www.newbalance.co.za", "smrkbeauty.co.za", "ariamskincare.co.za", "www.merchantsonlong.co.za",
    "za.puma.com", "cafemanhattan.co.za", "offers.appleone.apple",
    "www.best-before.co.za", "looters.co.za",
    "www.haier.com", "hisense.co.za", "www.dstv.com", "help.bash.com", "lush.co.za",
    "www.panarottis.com", "www.intercape.co.za", "vidaecaffe.com", "greyhound.co.za", "www.capetown.gov.za",
    "www.capitecbank.co.za", "www.gadventures.com", "ucount.standardbank.co.za",
    "www.discovery.co.za", "www.unionpayintl.com", "www.mrp.com", "www.vodacom.co.za",
    "www.woolworths.co.za", "www.fnb.co.za", "www.1life.co.za",
    "www.dischem.co.za", "support.multiply.co.za", "citylodgehotels.com",
    "www.andbeyond.com", "www.bookmundi.com", "steers.co.za", "play.google.com",
    "www.cellc.co.za", "www.hirschs.co.za", "www.makro.co.za", "business.makro.co.za",
    "www.dunloptyres.co.za", "www.clarins.co.za", "bellas.co.za",
    "promotion.asus.com", "www.mtn.co.za",
    "metrocosmetics.co.za", "akis.co.za", "www.sanparks.org", "www.capenature.co.za", "www.muggandbean.co.za",
    "www.amcsa.co.za", "www.skinstore.co.za", "sebamed.co.za",
    "americantourister.co.za", "clicks.co.za", "cms.rocomamas.com", "cottonon.com",
    "help.dermastore.co.za", "krispykremesa.com", "sasolrewards.co.za", "superbalist.com",
    "www.absa.co.za", "www.colcacchio.co.za", "www.sanbi.org",
    "www.seattlecoffeecompany.co.za", "www.sterkinekor.com", "www.tablemountain.net",
    "zeitzmocaa.museum", "hello.virginactive.co.za", "www.jhbcityparksandzoo.com", "www.tafelberg.co.za",
    "zororasofas.co.za", "maxwellandwilliams.co.za", "za.iherb.com",
    "www.quicket.co.za", "www.ngeke.co.za", "yellows.co.za", "www.algoafm.co.za",
    "streetopia.co.za", "www.jozimyjozi.com",
    "umatie.co.za", "micsa.co.za", "fundamentals-skincare.co.za", "payflex.co.za",
    "astronenergy.co.za", "happyfolks.co.za", "offers.applemusic.apple", "thegalileo.co.za",
    "www.webtickets.co.za",
    "www.atkvresorts.co.za", "www.builders.co.za", "www.johndorys.com", "www.kapstadtbrauhaus.co.za",
    "www.evetech.co.za", "www.fotodiscountworld.co.za",
    "www.eskom.co.za", "www.mujimotorgroup.co.za", "www.lifetree-escapes.co.za",
    "news.samsung.com", "www.lg.com", "www.spar.co.za", "www.spotify.com", "www.telkom.co.za",
  ]);
  // Shopify hosts unrelated stores. Limit this approval to PEP's reviewed PAXI rules.
  const paxiRules = "https://cdn.shopify.com/s/files/1/0918/6256/5160/files/PAXI_and_FNB_Business_Campaign_TsCs_FINAL.docx.pdf?v=1794807043";
  assert.equal(registry.every((offer) => allowedSourceHosts.has(new URL(offer.sourceUrl).hostname)
    || (offer.id === "paxi-fnb-business-five-bags-2026" && offer.sourceUrl === paxiRules)), true);
});

test("the committed offer schema compiles and matches runtime code rules", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, "../../data/schemas/offer.schema.json"), "utf8"));
  const validate = ajv.compile(schema);
  for (const record of require("../../data/offers.json")) {
    assert.equal(validate(record), true, `${record.id}: ${JSON.stringify(validate.errors)}`);
  }
  assert.equal(validate(fixture()), true);
  const deal = fixture({ id: "fixture-deal", slug: "fixture-deal", type: "deal" });
  delete deal.couponCode;
  assert.equal(validate(deal), true);
  assert.equal(validate({ ...deal, couponCode: "NOT-ALLOWED" }), false);
  const personal = fixture({ couponInstructions: "Confirm your email to receive a personal code." });
  delete personal.couponCode;
  for (const [record, expected] of [
    [personal, true],
    [{ ...personal, couponCode: "BOTH" }, false],
    [{ ...personal, couponCode: "" }, false],
    [{ ...personal, couponInstructions: "" }, false],
    [{ ...deal, couponInstructions: "Not a coupon" }, false],
  ]) {
    assert.equal(validate(record), expected, JSON.stringify(validate.errors));
    assert.equal(offerData.validateOffer(record).valid, expected);
  }
});

test("unpublished offers have no invented publication date and cannot become public without one", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schema = require("../../data/schemas/offer.schema.json");
  const validate = ajv.compile(schema);
  const draft = fixture({ publicationStatus: "draft" });
  delete draft.publishedAt;
  assert.equal(validate(draft), true);
  assert.equal(offerData.validateOffer(draft).valid, true);
  assert.equal(offerData.isPublicOffer(draft, { asOfDate: "2026-08-07" }), false);
  const accidentallyPublished = { ...draft, publicationStatus: "published" };
  assert.equal(validate(accidentallyPublished), false);
  assert.equal(offerData.validateOffer(accidentallyPublished).valid, false);
  assert.equal(offerData.isPublicOffer(accidentallyPublished, { asOfDate: "2026-08-07" }), false);
  const intake = require("../../data/editorial-intake/free-offers-2026-10-09.json");
  const registry = require("../../data/offers.json");
  const added = intake.leads.filter((lead) => lead.decision === "published" && registry.some((offer) => offer.id === lead.recordId));
  assert.equal(added.length, 26);
  assert.equal(new Set(intake.leads.map((lead) => lead.leadId)).size, 108);
  for (const lead of added) {
    const record = registry.find((offer) => offer.id === lead.recordId);
    assert.ok(record, lead.leadId);
    assert.equal(record.publicationStatus, "published");
    assert.equal(record.publishedAt, "2026-10-09");
    assert.equal(offerData.isPublicOffer(record, { asOfDate: "2026-10-09" }), true);
  }
});

test("September parks offers respect different start and end dates", () => {
  const registry = require("../../data/offers.json");
  const active = (id, date) => offerData.isPublicOffer(registry.find((offer) => offer.id === id), { asOfDate: date });
  assert.equal(active("sanparks-week-2026-weekday-parks", "2026-09-11"), true);
  assert.equal(active("sanparks-week-2026-weekday-parks", "2026-09-12"), false);
  assert.equal(active("sanparks-week-2026-participating-parks", "2026-09-13"), true);
  assert.equal(active("sanparks-week-2026-participating-parks", "2026-09-14"), false);
  assert.equal(active("capenature-access-week-2026", "2026-09-18"), false);
  assert.equal(active("capenature-access-week-2026", "2026-09-19"), true);
  assert.equal(active("capenature-access-week-2026", "2026-09-25"), true);
  assert.equal(active("capenature-access-week-2026", "2026-09-26"), false);
});

test("offer baseline counts distinguish generated routes from indexable routes", () => {
  const registry = require("../../data/offers.json");
  const counts = getOfferBaselineCounts({ offers: registry, enabled: true, asOfDate: "2026-08-07" });
  assert.equal(counts.activeOffers.length, 23);
  assert.equal(counts.generatedFileCount, 79);
  assert.equal(counts.sitemapUrlCount, 36);
  assert.deepEqual(
    getOfferBaselineCounts({ offers: registry, enabled: false, asOfDate: "2026-08-07" }),
    { activeOffers: [], generatedFileCount: 0, sitemapUrlCount: 0 }
  );
});
