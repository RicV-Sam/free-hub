const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const shared = require("../../shared/page-data.js");
const {
  applyLegacyArchiveCostCompatibility,
  loadLegacyArchiveCostManifest,
} = require("../../scripts/lib/legacy-archive-costs.js");

const rootDir = path.resolve(__dirname, "..", "..");
const archive = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "archive", "competitions-expired.json"), "utf8"));
const manifest = loadLegacyArchiveCostManifest();

test("archive compatibility is explicit, complete, and serialization-neutral", () => {
  const compatible = applyLegacyArchiveCostCompatibility(archive, { manifest });
  const rawById = new Map(archive.map((record) => [record.id, record]));
  const compatibleById = new Map(compatible.map((record) => [record.id, record]));
  const missingPublishedArchiveIds = archive
    .filter((record) => shared.isExpiredArchiveEligibleCompetition(record) && !record.entryCostType)
    .map((record) => record.id)
    .sort();

  assert.deepEqual(manifest.map((entry) => entry.id).sort(), missingPublishedArchiveIds);

  manifest.forEach((entry) => {
    const raw = rawById.get(entry.id);
    const normalized = compatibleById.get(entry.id);
    assert.equal(raw.entryCostType, undefined);
    assert.equal(normalized.entryCostType, undefined);
    assert.equal(shared.isExpiredArchiveEligibleCompetition(normalized), true);
    assert.equal(shared.isActiveCompetition(normalized), false);
    assert.equal(JSON.stringify(normalized), JSON.stringify(raw));
    assert.notEqual(shared.getEntryCostLabel(normalized), "Entry requirements unclear");
  });
});

test("reviewed archive costs take precedence over old free-entry assumptions", () => {
  const byId = new Map(archive.map(record => [record.id, record]));
  const nido = byId.get("nestle-nido-grow-with-love");
  assert.equal(shared.getEntryCostLabel(nido), "Purchase required");
  assert.equal(shared.getEntryCostLabel(byId.get("cruise-nicely-this-easter")), "Purchase required");
  for (const id of [
    "woolworths-mydifference-cash-boost", "gummy-vites-back-to-school", "picknpay-voucher", "pick-n-pay-smart-shopper-tech-treats",
    "nedbank-we-love-nedbank-cash", "game-store-gadget-giveaway", "mtn-promo-giveaway", "vodacom-rewards",
  ]) {
    assert.equal(shared.getEntryCostLabel(byId.get(id)), "Entry requirements unclear", id);
  }
});

test("all active competition labels match the reviewed compact snapshot", () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(rootDir, "tests", "baselines", "active-cost-labels.json"), "utf8"));
  const competitions = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "competitions.json"), "utf8"));
  // Review new editorial additions separately while retaining the historical
  // cost-label hash unchanged for every record it originally covered.
  const additions = {
    "flight-centre-paradise-cove-mauritius-2026": "Free entry",
    "sale-hunter-december-cash-2026": "Account required",
    "flight-centre-jumanji-bush-break-2026": "Purchase required",
    "shoprite-nivea-back-to-school-2026": "Purchase required",
    "mentos-find-your-fresh-2026": "Purchase required",
    "checkers-outdoor-ultimate-setup-2026": "Purchase required",
    "bic-back-to-school-vouchers-2027": "Purchase required",
    "super-c-super-charge-your-squad-2026": "Purchase required",
    "mccain-checkers-air-fryer-2026": "Purchase required",
    "staedtler-back-to-school-quiz-2027": "Purchase required",
    "autoforum-workshop-survey-2026": "Free entry",
    "checkers-tinkies-levels-2-2026": "Purchase required",
    "energizer-max-checkers-vouchers-2027": "Purchase required",
    "aramex-checkers-store-to-door-2026": "Purchase required",
    "checkers-hyper-eden-meander-groceries-2026": "Purchase required",
    "ok-furniture-win-more-this-christmas-2026": "Purchase required",
    "octotel-heart-fm-prepaid-fibre-r5000-2026": "Purchase required",
    "marc-anthony-grow-long-haircare-hamper-2026": "Free entry",
    "1life-hellopeter-december-2026": "Free entry",
    "road-to-sweat-africa-startup-pitch-2027": "Free entry",
    "kaya-959-skhumba-big-banger-comedy-2026": "Free entry",
    "kaya-959-kabelo-for-king-and-country-2026": "Free entry",
    ...require("../baselines/discovery-cost-labels-2026-10-30.json"),
    ...require("../baselines/weekly-cost-labels-2026-11-01.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-04.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-09.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-13.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-18.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-22.json"),
    ...require("../baselines/discovery-cost-labels-2026-11-26.json"),
    ...require("../baselines/weekly-cost-labels-2026-11-29.json"),
    ...require("../baselines/discovery-cost-labels-2026-12-01.json"),
    ...require("../baselines/alerts-cost-labels-2026-12-03.json"),
    "ackermans-beauty-survey-december-2026": "Free entry",
    "amc-cookware-12-days-christmas-2026": "Account required",
    "virgin-active-win-a-free-year-2027": "Membership required",
    "ukhozi-fm-ingoma-ehlukanisa-unyaka-2026": "Paid entry",
    "kaya-959-festive-reading-treat-2026": "Free entry",
    "flash-telkom-homemaker-airtime-competition": "Purchase required",
    "petshop-science-christmas-cash-2026": "Purchase required",
    "boksburg-hexadecagon-ebook-giveaway": "Entry requirements unclear",
    "cute-kid-sa-january-2027": "Free entry",
    "starpet-sa-january-2027": "Free entry",
    "disney-avengers-doomsday-emperors-palace-hampers": "Account required",
    "cute-pet-sa-january-2027": "Free entry",
    "starbaby-south-africa-january-2027": "Free entry",
    "mochachos-viva-la-summer-chery-tiggo-cross": "Purchase required",
    "flysafair-first-car-rental-citroen-basalt": "Free entry",
    "logitech-g-computer-mania-gaming-pc": "Purchase required",
    "gwm-care-360-fuel-voucher": "Entry requirements unclear",
    "sadc-media-awards-2027": "Entry requirements unclear",
    "mamelodi-sundowns-qatar-ticket-draw": "Purchase required",
    "old-mutual-ecr-jan-can-chill": "Entry requirements unclear",
    "radio-2000-iyouth-endala-vip-tickets-2026": "Paid entry",
    "gotyme-ultimate-drive-bmw-118-2027": "Purchase required",
    "bluff-meat-supply-spin-and-win-december-2026": "App required",
    "child-magazine-foord-investing-book-giveaway": "Entry requirements unclear",
    "netstar-hellopeter-takealot-voucher-2027": "Free entry",
    "sunbet-smile-fm-hot-or-cold-2026": "Entry requirements unclear",
    "the-courier-guy-festive-locker-game-12-days-of-festive": "Free entry",
    "link-cape-town-ride-credit-2026": "Purchase required",
    "imana-christmas-recipe-2026": "Free entry",
    "club-zero-suzuki-swift-2027": "Free entry",
    "ofm-checkers-dear-santa-2026": "Free entry",
    "computer-mania-festive-gift-guide-2026": "Purchase required",
    "canal-walk-fabulous-festive-gift-guide-2026": "Free entry",
    "canal-walk-santas-shopping-cheat-sheet-2026": "Free entry",
    "mall-of-africa-gingerbread-village-2026": "Free entry",
    "bluff-meat-supply-win-your-shopping-back-2027": "Purchase required",
    "bluff-meat-supply-mndeni-pension-draw-2027": "Purchase required",
    "myciti-festive-quiz-2026": "Free entry",
    "supersport-swiffy-premier-league-2027": "Free entry",
    "supersport-multisport-moment-2026": "Free entry",
    "supersport-sportybet-laliga-samsung-a27-2027": "Free entry",
    "penguin-breedekloof-camino-making-healthy-happen-2026": "Account required",
    "pullman-cape-town-food-and-home-2027": "SMS/data rates may apply",
    "penguin-isibindi-wild-escape-2026": "Account required",
    "supersport-predictor-premier-league-2027": "Account required",
    "clicks-trolley-dash-december-2026": "Purchase required",
    "clicks-la-roche-posay-anthelios-sun-2026": "Purchase required",
    "clicks-play-to-win-2026": "Membership required",
    "clicks-customer-satisfaction-survey-2027": "Membership required",
    "clicks-new-at-clicks-hamper-december-january-clubcard-magazine": "Membership required",
    "clicks-read-and-win-december-january-clubcard-magazine": "Membership required",
    "clicks-sorbet-voucher-december-january-clubcard-magazine": "Membership required",
    "clicks-fragrances-december-january-clubcard-magazine": "Membership required",
    "clicks-purity-december-january-clubcard-magazine": "Membership required",
    "clicks-extreme-hamper-december-january-clubcard-magazine": "Membership required",
    "clicks-back-to-school-hamper-december-january-clubcard-magazine": "Membership required",
    "clicks-cookbook-december-january-clubcard-magazine": "Membership required",
    "clicks-have-your-say-december-january-clubcard-magazine": "Membership required",
    "toughees-tough-like-us-back-to-school-2027": "Purchase required",
    "checkers-groblersdal-riverside-mall-vouchers-2027": "Purchase required",
    "checkers-foods-kzn-grocery-vouchers-2027": "Purchase required",
    "cricket-company-gray-nicolls-giveaway-2027": "Purchase required",
    "pedal-for-good-sa-dream-bike-raffle-2027": "Paid entry",
    "nivea-little-luxuries-checkers-2027": "Purchase required",
    "coca-cola-zero-caffeine-checkers-vouchers-2027": "Purchase required",
    "heinz-checkers-ps5-slim-2027": "Purchase required",
    "today-checkers-grocery-vouchers-2026": "Purchase required",
    "lurpak-checkers-vouchers-2026": "Purchase required",
    "vital-soy-what-yuppiechef-2027": "Purchase required",
    "diageo-checkers-vw-t-cross-2026": "Purchase required",
    "amarula-checkers-shoprite-smeg-2026": "Purchase required",
    "tiger-brands-add-a-twist-philips-2026": "Purchase required",
    "miway-mzansi-mission-ps5-2026": "SMS/data rates may apply",
    "bargain-books-christmas-hampers-2027": "SMS/data rates may apply",
    "discovery-bank-superbank-summer-2027": "Account required",
    "colcacchio-italian-summer-2027": "Purchase required",
    "team-vitality-summer-runs-2026": "Free entry",
    "vitality-ster-kinekor-cat-in-the-hat-2027": "Purchase required",
    "kaya-959-the-last-laugh-gold-reef-city-2026": "Free entry",
    "rosebank-mall-mickey-plush-2026": "Account required",
    "waltons-win-your-shopping-back-2027": "Purchase required",
    "admyt-festive-referral-2026": "Account required",
    "admyt-win10k-inactive-user-2026": "App required",
    "clicks-12-days-of-festive-2026": "Membership required",
    "clicks-festive-beauty-box-2026": "Membership required",
    "beauty-sa-fom-nina-pebble-bag-2026": "Membership required",
    "beauty-sa-collagen-lift-paris-hair-duo-2026": "Membership required",
    "beauty-sa-jockey-vouchers-2027": "Membership required",
    "pep-plusmore-local-money-transfers-2027": "Membership required",
    "netball-sa-spar-challenge-hampers-2027": "Free entry",
    "woman-inc-december-book-draw-2026": "Free entry",
    "alternativa-film-festival-open-call-2027": "Free entry",
    "pep-disney-marvel-plusmore-2026": "Purchase required",
    "fourways-mall-disney-treat-packs-2026": "Purchase required",
    "clicks-feel-good-summer-cashback-2026": "Purchase required",
    "pep-amplify-amp-up-your-summer-2026": "Purchase required",
    "pep-account-balance-draw-2026": "Purchase required",
    "vw-advanced-driving-sa-camp-fest-2027": "Purchase required",
    "parenting-hub-joie-i-spin-360-max-2027": "Account required",
    "parenting-hub-dudu-bokkie-voucher-2027": "Account required",
    "parenting-hub-snuggle-bloom-newborn-box-2027": "Account required",
    "parenting-hub-zanna-skin-trio-2027": "Account required",
    "parenting-hub-sknlogic-essentials-2027": "Account required",
    "plush-suede-party-time-2027": "Account required",
    "mama-money-thunes-ghana-uganda-2027": "Account required",
    "huawei-appgallery-festive-spin-2026": "App required",
    "ascot-cosmetics-santas-sleigh-spill-2026": "Free entry",
    "samsung-december-rate-and-review-2026": "Free entry",
    "pl-hardware-barnes-fencing-draw-2026": "Purchase required",
    "imana-pnp-queensburgh-potjie-dash-2027": "Purchase required",
    "gentle-day-checkers-2027": "Purchase required",
    "standard-bank-mymo-tuition-2027": "Account required",
    "somerset-mall-mi-cape-town-2027": "Purchase required",
    "haleon-shoprite-checkers-groceries-2027": "Purchase required",
    "typek-unboxed-set-the-beat-2027": "Purchase required",
    "tops-spar-diageo-vouchers-2027": "Purchase required",
    "spar2u-tops-amarula-smeg-fridges-2027": "Purchase required",
    "cardies-christmas-vouchers-2027": "Account required",
    "thecakehub-sweet-start-2027": "Account required",
    "lapa-jeugromankompetisie-2027": "Entry requirements unclear",
    "betway-sa20-catch-five-million-season-5": "Venue access required",
    "leroy-merlin-cornubia-vouchers-2026": "Purchase required",
    "leroy-merlin-cornubia-pro-hilux-2027": "Purchase required",
    "liberty-midlands-mall-tiktok-gift-card-2026": "Account required",
    "vplay-grafix-brand-your-business-2027": "Purchase required",
    "kfc-peg-r20000-jbl-go-5-road-trip-2026": "Purchase required",
    "nsri-cars4good-suzuki-jimny-2027": "Paid entry",
    "ikwekwezi-fm-song-of-the-year-r5000-2026": "Free entry",
    "asus-router-upgrade-r9000-internet-2027": "Purchase required",
    "shoprite-back-to-school-bursaries-vouchers-2027": "Purchase required",
    "amka-back-to-school-shoprite-checkers-2027": "Purchase required",
    "shoprite-school-cinema-donations-2027": "Free entry",
    "lunch-bar-shoprite-ecoflow-2026": "Purchase required",
    "thorp-table-bay-takealot-test-drive-2026": "Free entry",
    "nola-whatsapp-summer-2026": "Purchase required",
    "shoprite-community-network-2027": "Paid entry",
    "cute-baby-sa-january-2027": "Free entry",
  };
  for (const [id, label] of Object.entries(additions)) {
    const record = competitions.find(row => row.id === id);
    assert.ok(record, id);
    assert.equal(shared.getEntryCostLabel(record), label, id);
  }
  let active;
  shared.setReferenceDate(baseline.buildDate);
  try {
    active = shared.getPublishedActiveCompetitions(competitions.filter(row => !Object.hasOwn(additions, row.id)));
  } finally {
    shared.setReferenceDate();
  }
  const pairs = active.map((record) => `${record.id}\t${shared.getEntryCostLabel(record)}`).sort();
  const labelCounts = active.reduce((counts, record) => {
    const label = shared.getEntryCostLabel(record);
    counts[label] = (counts[label] || 0) + 1;
    return counts;
  }, {});

  // The historical snapshot counted these duplicate detail URLs. Their public
  // aliases share the cost of the single campaign record retained today.
  const historicalAliases = {
    "coca-cola-fan-can-be-a-bok-2026": "coca-cola-be-a-bok-voucher-prizes-2026",
    "nedbank-appventure-with-us-2026-2027": "nedbank-money-appventure-2026",
  };
  for (const [alias, primary] of Object.entries(historicalAliases)) {
    assert.ok(!competitions.some(record => record.id === alias), alias);
    const listing = active.find(record => record.id === primary);
    assert.ok(listing, primary);
    const label = shared.getEntryCostLabel(listing);
    pairs.push(`${alias}\t${label}`);
    labelCounts[label] += 1;
  }
  pairs.sort();
  assert.equal(pairs.length, baseline.activeCount);
  assert.deepEqual(labelCounts, baseline.labelCounts);
  assert.equal(crypto.createHash("sha256").update(pairs.join("\n")).digest("hex"), baseline.sha256);
});
