const test = require("node:test");
const assert = require("node:assert/strict");
const grocery = require("../../scripts/lib/grocery-savings.js");
const offers = require("../../data/offers.json");
const images = { ...require("../../data/listing-images.json"), ...require("../../data/listing-artwork-2026-11.json") };
const offerData = require("../../shared/offer-data.js");
const escape = text => String(text).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeScript = text => String(text).replaceAll("<", "\\u003c");
const renderer = grocery.createGroceryRenderer({ escapeHtml: escape, escapeAttribute: escape, escapeScript, images, stylesheet: "/styles.css", navigation: "", footer: "", preview: true });

test("grocery drafts remain absent from ordinary publication", () => {
  const source = { ...grocery.settings, publicationStatus: "draft" };
  const drafts = offers.map(offer => ({ ...offer, publicationStatus: "draft" }));
  assert.deepEqual(grocery.getGroceryPages({ source, asOfDate: "2026-10-18" }), []);
  assert.deepEqual(grocery.getGroceryPrices(drafts, { asOfDate: "2026-10-18" }), []);
  for (const offer of drafts) {
    assert.equal(offerData.isPublicOffer(offer, { asOfDate: "2026-10-18" }), false);
  }
});

test("approved grocery pages and offers appear only from their publication date", () => {
  assert.equal(grocery.settings.publicationStatus, "published");
  assert.equal(grocery.getGroceryPages({ asOfDate: "2026-10-18" }).length, 3);
  assert.deepEqual(grocery.getGroceryPages({ asOfDate: "2026-09-08" }), []);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-10-18" }).length, 2);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-11-28" }).length, 13);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-11-29" }).length, 13);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-11-30" }).length, 16);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-01" }).length, 15);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-07" }).length, 18);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-08" }).length, 18);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-14" }).length, 20);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-15" }).length, 20);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-20" }).length, 20);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-21" }).length, 20);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22" }).length, 34);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-23" }).length, 39);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-24" }).length, 38);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-26" }).length, 48);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-27" }).length, 51);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-28" }).length, 55);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-29" }).length, 60);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-30" }).length, 65);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-31" }).length, 70);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2027-01-01" }).length, 75);
  assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2027-01-02" }).length, 75);
  assert.deepEqual(grocery.getGroceryPrices(offers, { asOfDate: "2027-01-03" }), []);
  assert.deepEqual(grocery.getGroceryPrices(offers, { asOfDate: "2026-09-08" }), []);
});

test("Makro's dated catalogue price closes after its last advertised day", () => {
  const id = "makro-iwisa-nyala-super-maize-meal-10kg-november-2026";
  const onDate = (day) => grocery.getGroceryPrices(offers, { asOfDate: day }).find(price => price.offerId === id);
  assert.equal(onDate("2026-11-25"), undefined);
  const price = onDate("2026-11-30");
  assert.equal(price.priceCents, 7995);
  assert.equal(grocery.unitPriceCents(price), 800);
  const hub = grocery.getGroceryPages({ asOfDate: "2026-11-30" }).find(page => page.kind === "hub");
  const card = renderer.renderPage(hub, [price]);
  assert.match(card, /Catalogue price checked.*Offer ends 30 November 2026/);
  const detail = renderer.renderOffer(price);
  assert.match(detail, /<dt>End date<\/dt><dd>30 November 2026<\/dd>/);
  assert.match(detail, /10 kg/);
  assert.doesNotMatch(detail, /No promotional end date stated/);
  assert.equal(onDate("2026-12-01"), undefined);
});

test("preview is read-only and still withholds overdue or unverified prices", () => {
  const drafts = offers.map(offer => ({ ...offer, publicationStatus: "draft" }));
  const before = JSON.stringify(drafts);
  const previewIds = asOfDate => grocery.getGroceryPrices(drafts, { asOfDate, preview: true }).map(price => price.offerId);
  // Draft previews start at lastChecked. Only the expired peach bundle retains a 23 December check.
  assert.deepEqual(previewIds("2026-12-23"), ["best-before-summit-peach-slices-in-juice-3x410g"]);
  assert.deepEqual(previewIds("2026-12-25"), []);
  assert.deepEqual(previewIds("2026-12-26"), []);
  assert.deepEqual(previewIds("2026-12-27"), []);
  assert.deepEqual(previewIds("2026-12-28"), []);
  assert.deepEqual(previewIds("2026-12-29"), []);
  assert.deepEqual(previewIds("2026-12-30"), []);
  assert.deepEqual(previewIds("2026-12-31"), []);
  assert.equal(previewIds("2027-01-01").length, 75);
  assert.deepEqual(previewIds("2027-01-02"), previewIds("2027-01-01"));
  assert.deepEqual(previewIds("2027-01-03"), []);
  const changed = drafts.map(offer => ({ ...offer, verificationStatus: "unverified" }));
  assert.equal(grocery.getGroceryPrices(changed, { asOfDate: "2026-10-19", preview: true }).length, 0);
  assert.equal(JSON.stringify(drafts), before);
});

test("Ackermans remains held while its official entry rules conflict", () => {
  const shared = require("../../shared/page-data.js");
  const record = require("../../data/competitions.json").find(row => row.id === "ackermans-baby-of-the-year-2026");
  assert.equal(record.publicationStatus, "held");
  assert.equal(record.verificationStatus, "needs-verification");
  assert.equal(record.doNotPublish, true);
  assert.equal(shared.isPublishedCompetition(record), false);
  assert.match(record.verificationNote, /30 October.*31 October/);
});

test("unit prices use net pack quantity and reject missing or invalid quantities", () => {
  const current = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22" });
  assert.deepEqual(current.map(grocery.unitPriceCents), [3415, 2415, 6644, 4225, 6738, 2800, 4400, 7475, 2345, 3171, 3225, 3975, 3250, 5538, 4975, 8000, 4500, 4500, 2690, 2980, 3490, 4475, 4000, 5479, 3659,
    1280, 2250, 2800, 7375, 1390, 1780, 3225, 5333, 4975]);
  assert.equal(grocery.unitPriceCents({ priceCents: 2500, quantity: 500, unit: "ml" }), 5000);
  for (const quantity of [0, -1, NaN]) assert.throws(() => grocery.unitPriceCents({ priceCents: 990, quantity, unit: "g" }));
});

test("Pasta Joy elbows remain excluded from public and preview prices while its pack size conflicts", () => {
  const record = offers.find(offer => offer.id === "looters-pasta-joy-elbows-500g");
  assert.equal(record.publicationStatus, "review");
  assert.equal(record.verificationStatus, "unverified");
  assert.equal(record.reviewDueAt, "2026-10-19");
  assert.match(record.terms, /500g.*0\.4 kg/);
  for (const preview of [false, true]) {
    const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-10-19", preview });
    assert.ok(!prices.some(price => price.offerId === record.id));
  }
});

test("price metadata agrees with the offer registry and official image provenance", () => {
  assert.doesNotThrow(() => grocery.validateGroceryData(offers, images));
  const changed = offers.map(offer => offer.id === grocery.settings.priceChecks[0].offerId ? { ...offer, sourceUrl: "https://example.com/" } : offer);
  assert.throws(() => grocery.validateGroceryData(changed, images), /source\/date mismatch/);
});

test("sold-out groceries stay excluded without renewing old price checks", () => {
  for (const [id, checked, due] of [
    ["looters-melvit-instant-oat-flakes-3x400g", "2026-12-14", "2026-12-15"],
    ["best-before-la-italiana-whole-peeled-tomato-400g", "2026-12-14", "2026-12-15"],
    ["best-before-epic-foods-mayo-750g", "2026-12-14", "2026-12-15"],
    ["looters-la-italiana-tomato-puree-400g", "2026-10-26", "2026-10-27"],
    ["best-before-hommi-chicken-noodles-5x73g", "2026-12-07", "2026-12-08"],
    ["best-before-qualifresh-mixed-herbs-50g", "2026-12-28", "2026-12-29"],
    ["best-before-hommi-boerewors-noodles-5x73g", "2026-12-29", "2026-12-30"],
    ["best-before-boston-brown-spirit-vinegar-750ml", "2026-12-30", "2026-12-31"],
    ["best-before-mayfair-tomato-onion-mix-410g", "2026-12-30", "2026-12-31"],
  ]) {
    const record = offers.find(offer => offer.id === id);
    assert.equal(record.publicationStatus, "review");
    assert.equal(record.verificationStatus, "source_changed");
    assert.equal(record.lastChecked, checked);
    assert.equal(record.reviewDueAt, due);
    assert.match(record.terms, /Out of stock|Sold out/);
    const pack = grocery.settings.priceChecks.find(price => price.offerId === id);
    assert.ok(pack.checkedAt.startsWith(checked));
    for (const preview of [false, true]) {
      assert.ok(!grocery.getGroceryPrices(offers, { asOfDate: checked, preview }).some(price => price.offerId === id));
    }
  }
});

test("14 December grocery additions follow the selected packs and distinguish the photo from the supplied batch", () => {
  const on = day => grocery.getGroceryPrices(offers, { asOfDate: day });
  const mayo = offers.find(offer => offer.id === "best-before-epic-foods-mayo-750g");
  const flakes = "looters-housebrand-cornflakes-1kg";
  const porridge = "looters-truda-my-life-original-instant-porridge-500g";
  for (const id of [flakes, porridge]) {
    assert.ok(!on("2026-12-13").some(price => price.offerId === id));
    assert.ok(on("2026-12-15").some(price => price.offerId === id));
    assert.ok(on("2026-12-31").some(price => price.offerId === id));
    assert.ok(!on("2027-01-03").some(price => price.offerId === id));
  }
  const current = new Map(on("2026-12-14").map(price => [price.offerId, price]));
  assert.equal(current.get("best-before-pride-brown-lentils-500g").priceCents, 2200);
  assert.equal(current.get("looters-craft-coconut-milk-400ml").priceCents, 2990);
  assert.equal(mayo.expiresAt, "2026-12-16");
  assert.equal(current.get(flakes).quantity, 1000);
  assert.match(current.get(flakes).availability, /1kg selected/);
  assert.equal(current.get(porridge).bestBefore, null);
  assert.match(renderer.renderOffer(current.get(porridge)), /photo shows a best-before date of 2 July 2026/);
});

test("renewed groceries and the new peach multi-buy respect both review and sale deadlines", () => {
  const ids = ["looters-bokomo-weet-bix-450g", "best-before-summit-peach-slices-in-juice-3x410g", "best-before-liberty-select-baked-beans-410g"];
  for (const id of ids) {
    assert.ok(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22" }).some(price => price.offerId === id));
    assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-26" }).some(price => price.offerId === id), id !== ids[1]);
    assert.equal(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-31" }).some(price => price.offerId === id), id !== ids[1]);
    assert.ok(!grocery.getGroceryPrices(offers, { asOfDate: "2027-01-03" }).some(price => price.offerId === id));
  }
  for (const id of ids.slice(1)) {
    assert.ok(!grocery.getGroceryPrices(offers, { asOfDate: "2026-11-27" }).some(price => price.offerId === id));
  }
  const peaches = offers.find(offer => offer.id === ids[1]);
  assert.match(peaches.terms, /three 410g tins for R45.*R15 per tin.*R19/);
  assert.equal(peaches.expiresAt, "2026-12-23");
  assert.equal(peaches.reviewDueAt, peaches.expiresAt);
  const longerReview = { ...peaches, reviewDueAt: "2026-12-28" };
  assert.equal(offerData.isPublicOffer(longerReview, { asOfDate: "2026-12-24" }), false);
  const oil = offers.find(offer => offer.id === "best-before-epic-sunflower-oil-2l");
  assert.match(oil.terms, /promotion has ended/);
  assert.equal(oil.expiresAt, undefined);
});

test("December additions and the restored Serena listing respect their publication and review dates", () => {
  const ids = [
    "best-before-la-italiana-smooth-peanut-butter-400g",
    "best-before-la-italiana-sugar-beans-400g",
    "best-before-liberty-select-chick-peas-400g",
  ];
  for (const id of ids) {
    assert.ok(!grocery.getGroceryPrices(offers, { asOfDate: "2026-12-06" }).some(price => price.offerId === id));
    assert.ok(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22" }).some(price => price.offerId === id));
    assert.ok(grocery.getGroceryPrices(offers, { asOfDate: "2026-12-31" }).some(price => price.offerId === id));
    assert.ok(!grocery.getGroceryPrices(offers, { asOfDate: "2027-01-03" }).some(price => price.offerId === id));
  }
  const id = "best-before-serena-chopped-tomatoes-400g";
  for (const preview of [false, true]) {
    const serena = asOfDate => grocery.getGroceryPrices(offers, { asOfDate, preview }).find(price => price.offerId === id);
    assert.equal(serena("2026-12-23"), undefined);
    assert.equal(serena("2026-12-25"), undefined);
    const restored = serena("2026-12-26");
    assert.equal(restored.offer.verificationStatus, "verified");
    assert.equal(restored.priceCents, 2000);
    assert.equal(grocery.unitPriceCents(restored), 5000);
    assert.match(restored.availability, /Add to basket/);
    assert.doesNotMatch(renderer.renderOffer(restored), /sold out|Future Dated|unavailable online/i);
    assert.equal(serena("2026-12-31").priceCents, 2000);
    assert.equal(serena("2027-01-01").priceCents, 2000);
    assert.equal(serena("2027-01-02").priceCents, 2000);
    assert.equal(serena("2027-01-03"), undefined);
  }
});

test("production pages are indexable and deals use the existing retailer handoff", () => {
  const live = grocery.createGroceryRenderer({ escapeHtml: escape, escapeAttribute: escape, escapeScript, images, stylesheet: "/styles.css", navigation: "", footer: "" });
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22" });
  for (const price of prices) {
    const html = live.renderOffer(price);
    assert.ok(html.includes(`href="${offerData.getOfferExitPath(price.offer)}"`));
    assert.ok(html.includes('content="index, follow, max-image-preview:large"'));
    assert.ok(!html.includes('content="noindex'));
    assert.ok(html.includes("/shared/auth-ui.js"));
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(schema.dateModified, price.offer.lastChecked);
    if (price.unit === "ml") {
      assert.match(html, /net pack volume/);
      assert.doesNotMatch(html, /net pack weight/);
      const expected = {
        "best-before-epic-sunflower-oil-2l": "R32.50/litre",
        "looters-craft-coconut-milk-400ml": "R74.75/litre",
        "looters-clover-dewlands-orange-fruit-juice-1l": "R13.90/litre",
      };
      assert.ok(expected[price.offerId] && html.includes(expected[price.offerId]), price.offerId);
    }
  }
});

test("preview renders uncertainty, noindex and the empty state without fabricated offers", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-22", preview: true });
  const hub = grocery.getGroceryPages({ preview: true })[0];
  const html = renderer.renderPage(hub, prices);
  assert.ok(html.includes('content="noindex, nofollow"'));
  assert.match(html, /class="btn btn--primary" href="#price-checked-finds"/);
  assert.ok(html.includes("Batch date unavailable"));
  assert.ok(html.includes("No supermarket price saving has been established"));
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
  assert.deepEqual(schemas.map(schema => schema["@type"]), ["CollectionPage", "BreadcrumbList"]);
  const empty = renderer.renderPage(hub, []);
  assert.match(empty, /class="btn btn--primary" href="#where-to-shop"/);
  assert.match(empty, /id="where-to-shop"/);
  assert.match(empty, /id="price-checked-finds"/);
  assert.doesNotMatch(empty, /href="#price-checked-finds"|price-checked finds|checked pack prices|checked prices/i);
  assert.ok(empty.includes("No current price checks to show"));
  assert.ok(!empty.includes("R9.90"));
  assert.doesNotMatch(empty, /grocery-filters/);
  assert.match(empty, /Best Before stores/);
});


test("23 December packs have distinct prices and pictured dates never set the batch date", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-23" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-23");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.priceCents, grocery.unitPriceCents(p)]])), {
    "looters-marino-macaroni-400g": [400, 1090, 2725],
    "looters-corona-red-split-lentils-500g": [500, 2490, 4980],
    "looters-corona-red-speckled-beans-500g": [500, 2990, 5980],
    "best-before-more-jam-mixed-fruit-600g": [600, 2700, 4500],
    "best-before-la-italiana-smooth-peanut-butter-800g": [800, 5900, 7375],
  });
  for (const price of added) {
    assert.equal(price.bestBefore, null);
    assert.equal(price.offer.reviewDueAt, "2027-01-02");
    if (price.offerId.startsWith("looters-corona-")) assert.match(price.dateNote, /photo.*2028.*bag you receive/);
  }
});

test("26 December packs keep the advertised sizes, rates and online availability limits", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-26" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-26" && price.offerId !== "best-before-serena-chopped-tomatoes-400g");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "looters-natures-gift-mixed-vegetables-sweetened-brine-400g": [400, "g", 1490, 3725],
    "best-before-boston-brown-spirit-vinegar-2l": [2000, "ml", 2900, 1450],
    "looters-la-italiana-cream-style-sweetcorn-425g": [425, "g", 1990, 4682],
    "looters-apollo-wok-cooking-noodles-400g": [400, "g", 1290, 3225],
    "best-before-importers-rooibos-tea-100g": [100, "g", 2200, 22000],
    "best-before-boston-lemon-juice-250ml": [250, "ml", 1200, 4800],
    "best-before-la-italiana-elbow-500g": [500, "g", 1600, 3200],
    "best-before-mayfair-four-bean-mix-400g": [400, "g", 1900, 4750],
    "best-before-sailors-shredded-tuna-170g": [170, "g", 1900, 11176],
  });
  const find = id => renderer.renderOffer(prices.find(price => price.offerId === id));
  assert.match(find("best-before-boston-brown-spirit-vinegar-2l"), /R14\.50\/litre/);
  const boerewors = grocery.settings.priceChecks.find(price => price.offerId === "best-before-hommi-boerewors-noodles-5x73g");
  assert.deepEqual([boerewors.quantity, boerewors.unit, boerewors.priceCents, grocery.unitPriceCents(boerewors)], [365, "g", 2000, 5479]);
  assert.ok(boerewors.checkedAt.startsWith("2026-12-29"));
  assert.match(find("best-before-mayfair-four-bean-mix-400g"), /includes the brine/);
  assert.match(find("best-before-sailors-shredded-tuna-170g"), /170g including water/);
  assert.doesNotMatch(find("best-before-farmgirl-baked-beans-410g"), /Future Dated/);
  assert.match(find("looters-apollo-wok-cooking-noodles-400g"), /09 06 27/);
  assert.match(find("looters-apollo-wok-cooking-noodles-400g"), /batch you’ll receive are unconfirmed/);
});

test("27 December Best Before additions retain their net weights and publication dates", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-27" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-27");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-auson-chicken-alfredo-fettuccine-100g": [100, "g", 1300, 13000],
    "best-before-serena-whole-peeled-tomatoes-400g": [400, "g", 2200, 5500],
    "best-before-craft-pure-honey-500g": [500, "g", 6500, 13000],
  });
  for (const price of added) {
    assert.equal(offerData.isPublicOffer(price.offer, { asOfDate: "2026-12-26" }), false);
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
  }
});

test("28 December packs retain their recorded prices and benefits have a separate review window", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-28" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-28");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-pride-instant-maize-porridge-original-1kg": [1000, "g", 2500, 2500],
    "best-before-sealand-fine-salt-1kg": [1000, "g", 800, 800],
    "best-before-sunshine-sugar-white-2kg": [2000, "g", 4900, 2450],
    "looters-premium-medium-iodated-salt-500g": [500, "g", 590, 1180],
  });
  const herbs = grocery.settings.priceChecks.find(price => price.offerId === "best-before-qualifresh-mixed-herbs-50g");
  assert.deepEqual([herbs.quantity, herbs.unit, herbs.priceCents, grocery.unitPriceCents(herbs)], [50, "g", 1000, 20000]);
  assert.ok(herbs.checkedAt.startsWith("2026-12-28"));
  for (const price of added) {
    assert.equal(offerData.isPublicOffer(price.offer, { asOfDate: "2026-12-27" }), false);
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
  }
  const salt = added.find(price => price.offer.brandSlug === "looters");
  assert.match(renderer.renderOffer(salt), /photo shows a best-before date of 3 March 2028/);
  for (const id of ["makro-msenior-discount", "snapnsave-grocery-cashback"]) {
    const offer = offers.find(item => item.id === id);
    assert.equal(offer.lastChecked, "2026-12-28");
    assert.equal(offerData.isPublicOffer(offer, { asOfDate: "2027-01-03" }), true);
    assert.equal(offerData.isPublicOffer(offer, { asOfDate: "2027-01-04" }), false);
  }
});

test("29 December prices retain their pack weights and official artwork", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-29" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-29");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-early-morning-quick-oats-1kg": [1000, "g", 3200, 3200],
    "best-before-sailors-middlecut-in-brine-400g": [400, "g", 3200, 8000],
    "best-before-noody-instant-noodles-beef-5x65g": [325, "g", 1800, 5538],
    "best-before-everyday-apricot-jam-520g": [520, "g", 2800, 5385],
    "looters-craft-peach-slices-in-syrup-410g": [410, "g", 2690, 6561],
  });
  for (const price of prices) {
    assert.equal(price.offer.lastChecked, "2027-01-01");
    assert.equal(price.offer.reviewDueAt, "2027-01-02");
    assert.equal(price.bestBefore, null);
    assert.ok(price.checkedAt.startsWith(price.offer.lastChecked));
  }
  for (const price of added) {
    assert.equal(offerData.isPublicOffer(price.offer, { asOfDate: "2026-12-28" }), false);
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
  }
});

test("30 December prices use the selected packs and keep photo dates separate from batch dates", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-30" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-30");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-pride-instant-maize-porridge-vanilla-1kg": [1000, "g", 2500, 2500],
    "best-before-hommi-cheese-noodles-5x73g": [365, "g", 2000, 5479],
    "best-before-craft-nutty-muesli-1kg": [1000, "g", 6500, 6500],
    "best-before-cirio-napoli-pasta-sauce-340g": [340, "g", 3400, 10000],
    "best-before-saltine-snax-wholewheat-100g": [100, "g", 1000, 10000],
  });
  for (const price of added) {
    assert.equal(offerData.isPublicOffer(price.offer, { asOfDate: "2026-12-29" }), false);
    assert.equal(price.offer.lastChecked, "2027-01-01");
    assert.equal(price.offer.reviewDueAt, "2027-01-02");
    assert.ok(price.checkedAt.startsWith(price.offer.lastChecked));
    assert.equal(price.bestBefore, null);
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
    assert.equal(images[price.offerId].kind, "official-source");
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
  }
  const sauce = added.find(price => price.offerId === "best-before-cirio-napoli-pasta-sauce-340g");
  assert.match(renderer.renderOffer(sauce), /photo shows 31 March 2027.*carton you receive/);
});

test("31 December additions use the named packs and the five-sachet net weight", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-12-31" });
  const added = prices.filter(price => price.offer.publishedAt === "2026-12-31");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-pride-samp-beans-500g": [500, "g", 1200, 2400],
    "best-before-pride-soup-mix-500g": [500, "g", 1500, 3000],
    "best-before-pride-green-split-peas-500g": [500, "g", 1800, 3600],
    "best-before-noody-instant-noodles-hot-spicy-5x65g": [325, "g", 1800, 5538],
    "best-before-pride-instant-maize-porridge-strawberry-1kg": [1000, "g", 2500, 2500],
  });
  for (const price of added) {
    assert.equal(offerData.isPublicOffer(price.offer, { asOfDate: "2026-12-30" }), false);
    assert.equal(price.bestBefore, null);
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
    assert.equal(images[price.offerId].kind, "official-source");
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
  }
  for (const price of prices) {
    assert.ok(price.checkedAt.startsWith("2027-01-01"));
    assert.equal(price.offer.lastChecked, "2027-01-01");
    assert.equal(price.offer.reviewDueAt, "2027-01-02");
  }
  for (const [id, rate] of [
    ["best-before-boston-brown-spirit-vinegar-750ml", 1600],
    ["best-before-mayfair-tomato-onion-mix-410g", 3902],
  ]) {
    const pack = grocery.settings.priceChecks.find(price => price.offerId === id);
    assert.equal(grocery.unitPriceCents(pack), rate);
    assert.ok(!prices.some(price => price.offerId === id));
  }
});

test("1 January packs use the right sizes, unit prices and official photographs", () => {
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2027-01-01" });
  const added = prices.filter(price => price.offer.publishedAt === "2027-01-01");
  assert.deepEqual(Object.fromEntries(added.map(p => [p.offerId, [p.quantity, p.unit, p.priceCents, grocery.unitPriceCents(p)]])), {
    "best-before-pride-red-lentils-500g": [500, "g", 2200, 4400],
    "best-before-pride-red-speckled-beans-500g": [500, "g", 2500, 5000],
    "best-before-quinns-vinegar-5l": [5000, "ml", 4500, 900],
    "best-before-reggia-penne-rigate-500g": [500, "g", 2600, 5200],
    "best-before-hommi-seafood-noodles-5x73g": [365, "g", 2000, 5479],
  });
  for (const price of added) {
    assert.equal(images[price.offerId].kind, "official-source");
    assert.equal(images[price.offerId].sourcePage, price.sourceUrl);
    assert.equal(price.bestBefore, null);
    assert.match(price.availability, /Branch stock and checkout availability are unconfirmed/);
  }
  assert.match(added.find(p => p.quantity === 5000).product, /white imitation vinegar/i);
  assert.match(added.find(p => p.quantity === 365).offer.terms, /R4\.00/);
  assert.equal(prices.filter(p => p.offer.brandSlug === "best-before").length, 50);
  assert.equal(prices.filter(p => p.offer.brandSlug === "looters").length, 25);
  for (const price of prices) {
    assert.equal(price.checkedAt.slice(0, 10), "2027-01-01");
    assert.equal(price.offer.lastChecked, "2027-01-01");
    assert.equal(price.offer.reviewDueAt, "2027-01-02");
  }
});

test("Retreat’s holiday closure drops out on the next build without losing normal hours", () => {
  for (const asOfDate of ["2026-12-31", "2027-01-01", "2027-01-02"]) {
    const pages = grocery.getGroceryPages({ asOfDate });
    for (const page of pages.filter(item => ["hub", "stores"].includes(item.kind))) {
      const html = renderer.renderPage(page, []);
      assert.equal(html.includes("Retreat is closed on 1 January 2027."), asOfDate === "2027-01-01");
      assert.match(html, /Retreat’s usual hours are 08:30–18:00/);
    }
  }
});

test("restored Bluff discount retains the customer notice and its separate review deadline", () => {
  const offer = offers.find(item => item.id === "bluff-meat-supply-pensioner-discount");
  assert.equal(offer.publicationStatus, "published");
  assert.equal(offer.verificationStatus, "verified");
  assert.equal(offer.lastChecked, "2026-12-31");
  assert.equal(offer.reviewDueAt, "2027-01-03");
  assert.match(offer.summary, /18 December customer data notice/);
  const notice = require("../../data/listing-editorial-details.json")[offer.id].sections[0];
  assert.equal(notice.sources[0].href, "https://bluffmeatsupply.co.za/notice-to-loyalty-customers/");
  assert.equal(offerData.isPublicOffer(offer, { asOfDate: "2027-01-03" }), true);
  assert.equal(offerData.isPublicOffer(offer, { asOfDate: "2027-01-04" }), false);
});

test("holiday information appears on all three guides and only Best Before cards and details during the break", () => {
  const asOfDate = "2027-01-01";
  const prices = grocery.getGroceryPrices(offers, { asOfDate });
  for (const page of grocery.getGroceryPages({ asOfDate })) {
    const html = renderer.renderPage(page, prices);
    assert.match(html, /dispatch from Monday 4 January 2027\. Deliveries resume after 4 January/);
    assert.match(html, /weekly deals return on Thursday 7 January 2027/);
    for (const [, brand, card] of html.matchAll(/<article class="grocery-find" data-store="([^"]+)">([\s\S]*?)<\/article>/g)) {
      assert.equal(card.includes("Deliveries resume after 4 January"), brand === "best-before");
    }
  }
  for (const price of prices) {
    assert.equal(renderer.renderOffer(price).includes("Deliveries resume after 4 January"), price.offer.brandSlug === "best-before");
  }
  for (const [day, visible] of [["2026-12-22", false], ["2027-01-04", true], ["2027-01-05", false]]) {
    const hub = grocery.getGroceryPages({ asOfDate: day })[0];
    assert.equal(renderer.renderPage(hub, []).includes("Best Before holiday deliveries"), visible);
    assert.equal(renderer.renderPage(hub, []).includes("weekly deals return on Thursday 7 January 2027"), visible);
  }
});

test("grocery discovery retains area-first navigation and the renewed guide review date", () => {
  const page = grocery.getGroceryPages({ asOfDate: "2027-01-01" })[0];
  const html = renderer.renderPage(page, grocery.getGroceryPrices(offers, { asOfDate: "2027-01-01" }));
  assert.equal(page.dateModified, "2027-01-01");
  assert.equal(grocery.settings.lastReviewed, "2027-01-01");
  assert.equal(grocery.settings.reviewDueAt, "2027-01-03");
  assert.match(html, /Foodeez links to an app that advertises delivery from nearby stores/);
  const guides = grocery.getGroceryPages({ asOfDate: "2027-01-01" });
  const stores = renderer.renderPage(guides.find(item => item.kind === "stores"), []);
  assert.match(stores, /foodeez\.co\.za\/follow-us/);
  assert.match(stores, /Looters says products should not be sold or consumed after their use-by date/);
  const explainer = renderer.renderPage(guides.find(item => item.kind === "explainer"), []);
  assert.match(explainer, /parent or guardian/);
  assert.match(explainer, /guest checkout/);
  assert.match(explainer, /showed no batch date on 1 January 2027/);
  assert.match(stores, /Locations and policies checked on 1 January 2027/);
  for (const guide of [html, stores]) {
    assert.match(guide, /Retreat is closed on 1 January 2027\. Retreat’s usual hours are 08:30–18:00/);
    assert.doesNotMatch(guide, /Retreat closes on 25 and 26 December/);
  }
  assert.match(html, /<h1>Grocery savings in South Africa<\/h1>/);
  assert.ok(html.indexOf('id="where-to-shop"') < html.indexOf('id="price-checked-finds"'));
  assert.ok(html.indexOf('id="reading-heading"') < html.indexOf('id="price-checked-finds"'));
  for (const area of ["Gauteng", "Western Cape", "KwaZulu-Natal"]) assert.ok(html.includes(area));
  assert.match(html, /data-link-role="store_directory"/);
  assert.match(html, /No supermarket price saving has been established/);
});

test("grocery clicks reuse discovery analytics while previews and reference images send no events", () => {
  const live = grocery.createGroceryRenderer({ escapeHtml: escape, escapeAttribute: escape, escapeScript, images, stylesheet: "/styles.css", navigation: "", footer: "" });
  const prices = grocery.getGroceryPrices(offers, { asOfDate: "2026-11-29" });
  const html = live.renderOffer(prices[0]);
  assert.match(html, /src="\/shared\/discovery-analytics\.js" defer/);
  assert.match(html, /data-discovery-action="official-source"[^>]+data-content-id="best-before-farmgirl-baked-beans-410g"[^>]+data-source-domain="www.best-before.co.za"[^>]+data-link-role="retailer_handoff"/);
  assert.match(html, /data-link-role="product_source"/);
  assert.match(html, /data-link-role="delivery_terms"/);
  const hub = grocery.getGroceryPages({ asOfDate: "2026-11-29" })[0];
  assert.match(live.renderPage(hub, prices), /data-discovery-action="card"/);
  const preview = renderer.renderPage(hub, prices);
  assert.ok(!preview.includes('src="/shared/discovery-analytics.js"'));
  const figcaptions = [...preview.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)];
  assert.ok(figcaptions.length > 0);
  for (const caption of figcaptions) assert.ok(!caption[1].includes("data-discovery-action"));
});
