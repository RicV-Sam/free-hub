const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Ajv2020 = require("ajv/dist/2020");
const addFormats = require("ajv-formats");
const opportunityData = require("../../shared/opportunity-data.js");

const rootDir = path.resolve(__dirname, "..", "..");
const fixtures = JSON.parse(
  fs.readFileSync(path.join(rootDir, "tests", "fixtures", "opportunity-contracts.json"), "utf8")
);
const publicOptions = {
  asOfDate: "2026-07-14",
  allowedSourceHosts: ["samples.example.org", "testing.example.org", "rewards.example.org", "learning.example.org"],
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("URL history preserves old proof but cannot authorize a replacement source", () => {
  const record = clone(fixtures.publishedSample);
  const previous = evidenceFor(record);
  const oldUrl = record.sourceUrl;
  record.sourceUrl = "https://samples.example.org/replacement";
  assert.ok(opportunityData.validateSourceEvidenceReferences([record], previous).length > 0);
  assert.equal(opportunityData.hasCurrentSourceEvidence(record, "sourceUrl", previous, record.lastVerifiedAt), false);
  const renewal = { ...previous[0], url: record.sourceUrl, verifiedAt: "2026-07-15", expiresAt: "2026-07-22" };
  const ledger = [...previous, renewal];
  assert.deepEqual(opportunityData.validateSourceEvidenceReferences([record], ledger), []);
  assert.equal(previous[0].url, oldUrl);
  assert.equal(opportunityData.hasCurrentSourceEvidence(record, "sourceUrl", ledger, "2026-07-15"), true);
  assert.equal(opportunityData.hasCurrentSourceEvidence(record, "sourceUrl", ledger, "2026-07-23"), false);
  assert.ok(opportunityData.validateSourceEvidenceReferences([record], [...previous, {...renewal, verifiedAt:previous[0].verifiedAt}]).length > 0);
});

test("calendar and provider-defined birthday windows do not invent numeric limits", () => {
  const { describeBirthdayWindow } = require("../../scripts/lib/birthday-window.js");
  for (const kind of ["birthday_week", "calendar_month", "three_months"]) {
    const record = clone(fixtures.publishedBirthday);
    record.details.birthdayWindow = {kind};
    assert.equal(opportunityData.validateOpportunity(record).valid, true);
    assert.doesNotMatch(describeBirthdayWindow(record.details.birthdayWindow), /undefined|90 days|3 days/);
    record.details.birthdayWindow.beforeDays = 3;
    assert.equal(opportunityData.validateOpportunity(record).valid, false);
  }
});

function loadSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, "data", "schemas", name), "utf8"));
}

function evidenceFor(opportunity) {
  return ["sourceUrl", ...(opportunity.termsUrl ? ["termsUrl"] : [])].map((field) => ({
    recordId: opportunity.id,
    field,
    hostname: new URL(opportunity[field]).hostname,
    url: opportunity[field],
    reason: "official_source_verified_despite_automated_access_block",
    verifiedAt: opportunity.lastVerifiedAt,
    expiresAt: opportunity.reviewDueAt,
    evidenceSummary: "Reviewed fixture evidence.",
  }));
}

test("committed JSON schemas compile and accept every strict contract fixture", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  addFormats(ajv);
  const requirementSchema = loadSchema("requirement.schema.json");
  const resourceSchema = loadSchema("free-resource.schema.json");
  const summarySchema = loadSchema("discovery-summary.schema.json");
  const opportunitySchema = loadSchema("opportunity.schema.json");
  const evidenceSchema = loadSchema("opportunity-source-evidence.schema.json");
  [requirementSchema, resourceSchema, summarySchema, opportunitySchema, evidenceSchema].forEach((schema) => ajv.addSchema(schema));

  assert.equal(ajv.getSchema(requirementSchema.$id)(fixtures.requirement), true);
  assert.equal(ajv.getSchema(resourceSchema.$id)(fixtures.freeResource), true);
  [
    fixtures.publishedSample,
    fixtures.publishedProductTesting,
    fixtures.publishedBirthday,
    fixtures.publishedCourse,
    fixtures.unsupportedDraft,
  ].forEach((fixture) => assert.equal(ajv.getSchema(opportunitySchema.$id)(fixture), true));
  const evidenceLedger = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "opportunity-source-evidence.json"), "utf8"));
  assert.equal(ajv.getSchema(evidenceSchema.$id)(evidenceLedger), true);
  const registry = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "opportunities.json"), "utf8"));
  registry.forEach(record => assert.equal(ajv.getSchema(opportunitySchema.$id)(record), true, record.id));

  const summary = opportunityData.createDiscoverySummary({
    id: "fixture-summary",
    entityKind: "opportunity",
    contentType: "Free sample",
    title: "Fixture summary",
    summary: "A summary created only from supplied facts.",
    path: "/free-samples-south-africa/",
    labels: ["Verified"],
  });
  assert.equal(ajv.getSchema(summarySchema.$id)(summary), true);

  const invalid = clone(fixtures.publishedSample);
  invalid.details.unexpected = true;
  assert.equal(ajv.getSchema(opportunitySchema.$id)(invalid), false);
  const unsupportedDetails = clone(fixtures.unsupportedDraft);
  unsupportedDetails.details.unreviewed = true;
  assert.equal(ajv.getSchema(opportunitySchema.$id)(unsupportedDetails), false);
  assert.equal(opportunityData.validateOpportunity(unsupportedDetails).valid, false);

  const withdrawn = clone(fixtures.publishedSample);
  withdrawn.publicationStatus = "withdrawn";
  withdrawn.verificationStatus = "withdrawn";
  assert.equal(ajv.getSchema(opportunitySchema.$id)(withdrawn), true);
  withdrawn.verificationStatus = "verified";
  assert.equal(ajv.getSchema(opportunitySchema.$id)(withdrawn), false);

  const expired = clone(fixtures.publishedSample);
  expired.publicationStatus = "expired";
  expired.verificationStatus = "expired";
  assert.equal(ajv.getSchema(opportunitySchema.$id)(expired), true);
  expired.publicationStatus = "published";
  assert.equal(ajv.getSchema(opportunitySchema.$id)(expired), false);
});

test("runtime validators enforce strict contracts and legacy FreeResource compatibility", () => {
  assert.equal(opportunityData.validateRequirement(fixtures.requirement).valid, true);
  assert.equal(opportunityData.validateFreeResource(fixtures.freeResource).valid, true);
  assert.equal(opportunityData.validateOpportunity(fixtures.publishedSample).valid, true);
  assert.equal(opportunityData.validateOpportunity(fixtures.publishedProductTesting).valid, true);
  assert.equal(opportunityData.validateOpportunity(fixtures.publishedBirthday).valid, true);
  assert.equal(opportunityData.validateOpportunity(fixtures.publishedCourse).valid, true);

  const unsupported = opportunityData.validateOpportunity(fixtures.unsupportedDraft);
  assert.equal(unsupported.valid, true);
  assert.equal(unsupported.typeSupported, false);

  const legacyResources = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "free-resources.json"), "utf8"));
  // The four calendar providers share a single guide. Pelagos adds one app programme.
  assert.equal(legacyResources.length, 126);
  assert.equal(opportunityData.validateFreeResourceRegistry(legacyResources, { legacy: true }).valid, true);
  assert.equal(opportunityData.validateFreeResource(legacyResources[0]).valid, false);

  const unexpected = clone(fixtures.freeResource);
  unexpected.unreviewedField = true;
  assert.equal(opportunityData.validateFreeResource(unexpected).valid, false);
});

test("resource condition links accept official HTTP URLs and reject unsafe destinations", () => {
  assert.equal(opportunityData.validateFreeResource({ ...fixtures.freeResource, termsUrl: "https://learning.example.org/terms" }).valid, true);
  for (const termsUrl of ["javascript:alert(1)", "https://user:password@example.org/", "", "/terms/"]) {
    assert.equal(opportunityData.validateFreeResource({ ...fixtures.freeResource, termsUrl }).valid, false);
  }
});

test("type-specific details reject missing, contradictory, and misspelled facts", () => {
  const sample = clone(fixtures.publishedSample);
  sample.details.selectionRequired = true;
  assert.equal(opportunityData.validateOpportunity(sample).valid, false);

  const testing = clone(fixtures.publishedProductTesting);
  testing.details.stockState = "maybe";
  assert.equal(opportunityData.validateOpportunity(testing).valid, false);

  const birthday = clone(fixtures.publishedBirthday);
  birthday.details.birthdayWindow.beforeDays = -1;
  assert.equal(opportunityData.validateOpportunity(birthday).valid, false);

  const course = clone(fixtures.publishedCourse);
  course.details.extraClaim = "invented";
  assert.equal(opportunityData.validateOpportunity(course).valid, false);

  const impossibleDates = clone(fixtures.publishedSample);
  impossibleDates.reviewDueAt = "2026-07-01";
  assert.equal(opportunityData.validateOpportunity(impossibleDates).valid, false);

  const invalidPrivacyUrl = clone(fixtures.publishedSample);
  invalidPrivacyUrl.details.privacyUrl = "javascript:alert(1)";
  assert.equal(opportunityData.validateOpportunity(invalidPrivacyUrl).valid, false);
});

test("the public gate admits only current, verified, supported official-source records", () => {
  assert.equal(opportunityData.isPublicOpportunity(fixtures.publishedSample, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(fixtures.publishedProductTesting, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(fixtures.publishedBirthday, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(fixtures.publishedCourse, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(fixtures.unsupportedDraft, publicOptions), false);

  ["draft", "review", "held", "expired", "rejected"].forEach((publicationStatus) => {
    const record = clone(fixtures.publishedSample);
    record.publicationStatus = publicationStatus;
    assert.equal(opportunityData.isPublicOpportunity(record, publicOptions), false);
  });

  ["unverified", "source_found", "requirements_checked", "verification_due", "source_changed", "expired", "rejected"].forEach(
    (verificationStatus) => {
      const record = clone(fixtures.publishedSample);
      record.verificationStatus = verificationStatus;
      assert.equal(opportunityData.isPublicOpportunity(record, publicOptions), false);
    }
  );
});

test("publication dates and availability are deterministic and inclusive", () => {
  assert.equal(
    opportunityData.isPublicOpportunity(fixtures.publishedSample, { ...publicOptions, asOfDate: "2026-07-17" }),
    true
  );
  assert.equal(
    opportunityData.isPublicOpportunity(fixtures.publishedSample, { ...publicOptions, asOfDate: "2026-07-18" }),
    false
  );
  const expiryBoundary = clone(fixtures.publishedSample);
  expiryBoundary.lastVerifiedAt = "2026-07-25";
  expiryBoundary.updatedAt = "2026-07-25";
  expiryBoundary.reviewDueAt = "2026-08-01";
  assert.equal(opportunityData.isPublicOpportunity(expiryBoundary, { ...publicOptions, asOfDate: "2026-07-31" }), true);
  assert.equal(opportunityData.isPublicOpportunity(expiryBoundary, { ...publicOptions, asOfDate: "2026-08-01" }), false);

  const future = clone(fixtures.publishedSample);
  future.startsAt = "2026-07-20";
  assert.equal(opportunityData.isPublicOpportunity(future, publicOptions), false);

  const recurring = clone(fixtures.publishedBirthday);
  recurring.expiresAt = "2026-01-01";
  assert.equal(opportunityData.isPublicOpportunity(recurring, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(recurring, { ...publicOptions, asOfDate: "not-a-date" }), false);
  assert.equal(opportunityData.isPublicOpportunity(recurring, { allowedSourceHosts: publicOptions.allowedSourceHosts }), false);
});

test("Opportunity lifecycle precedence and historical eligibility fail closed", () => {
  const record = clone(fixtures.publishedSample);
  const options = {
    ...publicOptions,
    requireSourceEvidence: true,
    sourceEvidence: evidenceFor(record),
  };
  assert.equal(opportunityData.getOpportunityLifecycleState(record, options), "active");
  assert.equal(opportunityData.wasPreviouslyPubliclyEligible(record, options), true);

  const overdueOptions = { ...options, asOfDate: "2026-07-18" };
  assert.equal(opportunityData.getOpportunityLifecycleState(record, overdueOptions), "verification_due");
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(record, overdueOptions), true);

  const endedOptions = { ...options, asOfDate: "2026-08-01" };
  assert.equal(opportunityData.getOpportunityLifecycleState(record, endedOptions), "expired");
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(record, endedOptions), true);

  const withdrawn = clone(record);
  withdrawn.publicationStatus = "withdrawn";
  withdrawn.verificationStatus = "withdrawn";
  assert.equal(opportunityData.validateOpportunity(withdrawn).valid, true);
  assert.equal(opportunityData.getOpportunityLifecycleState(withdrawn, options), "withdrawn");
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(withdrawn, options), true);

  const expired = clone(record);
  expired.publicationStatus = "expired";
  expired.verificationStatus = "expired";
  assert.equal(opportunityData.getOpportunityLifecycleState(expired, options), "expired");

  const mismatched = clone(record);
  mismatched.publicationStatus = "withdrawn";
  assert.equal(opportunityData.validateOpportunity(mismatched).valid, false);
  assert.equal(opportunityData.getOpportunityLifecycleState(mismatched, options), "private");
});

test("publishedAt alone cannot create a tombstone and private states produce no lifecycle route", () => {
  const record = clone(fixtures.publishedSample);
  const evidence = evidenceFor(record);
  const options = {
    ...publicOptions,
    asOfDate: "2026-07-18",
    requireSourceEvidence: true,
    sourceEvidence: evidence,
  };
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(record, options), true);
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(record, { ...options, sourceEvidence: [] }), false);

  const wrongEvidence = evidence.map((entry) => ({ ...entry, recordId: "another-record" }));
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(record, { ...options, sourceEvidence: wrongEvidence }), false);

  ["draft", "review", "held", "rejected"].forEach((publicationStatus) => {
    const privateRecord = clone(record);
    privateRecord.publicationStatus = publicationStatus;
    assert.equal(opportunityData.getOpportunityLifecycleState(privateRecord, options), "private");
  });
  const sourceChanged = clone(record);
  sourceChanged.verificationStatus = "source_changed";
  assert.equal(opportunityData.getOpportunityLifecycleState(sourceChanged, options), "private");

  const neverPublished = clone(record);
  delete neverPublished.publishedAt;
  neverPublished.verificationStatus = "verification_due";
  assert.equal(opportunityData.getOpportunityLifecycleState(neverPublished, options), "private");
  assert.equal(opportunityData.isOpportunityTombstoneAllowed(neverPublished, options), false);
});

test("Opportunity route helpers produce canonical root-relative paths", () => {
  assert.equal(opportunityData.getOpportunityDetailPath(fixtures.publishedSample), "/opportunity/fixture-current-sample/");
  assert.equal(opportunityData.getOpportunityExitPath(fixtures.publishedSample), "/out/opportunity/fixture-current-sample/");
  assert.throws(() => opportunityData.getOpportunityDetailPath("../unsafe"), /valid slug/);
  assert.throws(() => opportunityData.getOpportunityExitPath({ slug: "Bad Slug" }), /valid slug/);
});

test("cost and requirement mismatches fail closed, including strict free-only collections", () => {
  assert.equal(
    opportunityData.isPublicOpportunity(fixtures.publishedSample, { ...publicOptions, strictFreeOnly: true }),
    true
  );
  assert.equal(
    opportunityData.isPublicOpportunity(fixtures.publishedProductTesting, { ...publicOptions, strictFreeOnly: true }),
    false
  );

  const unclear = clone(fixtures.publishedSample);
  unclear.costClassification = "unclear";
  assert.equal(opportunityData.isPublicOpportunity(unclear, publicOptions), false);

  const competitionOnlyCost = clone(fixtures.publishedSample);
  competitionOnlyCost.costClassification = "free_entry";
  assert.equal(opportunityData.isPublicOpportunity(competitionOnlyCost, publicOptions), false);

  const missingAccountRequirement = clone(fixtures.publishedProductTesting);
  missingAccountRequirement.requirements = missingAccountRequirement.requirements.filter((item) => item.kind !== "account");
  assert.equal(opportunityData.isPublicOpportunity(missingAccountRequirement, publicOptions), false);

  const missingBirthdayIdentity = clone(fixtures.publishedBirthday);
  missingBirthdayIdentity.requirements = missingBirthdayIdentity.requirements.filter((item) => item.kind !== "identity");
  assert.equal(opportunityData.isPublicOpportunity(missingBirthdayIdentity, publicOptions), false);

  const paidDelivery = clone(fixtures.publishedSample);
  paidDelivery.costClassification = "delivery_fee";
  paidDelivery.details.deliveryCharge = "required";
  paidDelivery.requirements.push({ kind: "delivery", required: true, label: "R49 delivery fee" });
  assert.equal(opportunityData.isPublicOpportunity(paidDelivery, publicOptions), true);
  assert.equal(opportunityData.isPublicOpportunity(paidDelivery, { ...publicOptions, strictFreeOnly: true }), false);

  const unclearCertificate = clone(fixtures.publishedCourse);
  unclearCertificate.details.certificateCost = "unclear";
  assert.equal(opportunityData.isPublicOpportunity(unclearCertificate, publicOptions), false);
});

test("official-source policy rejects previews, shorteners, affiliates, and non-allowlisted hosts", () => {
  const preview = clone(fixtures.publishedSample);
  preview.sourceUrl = "https://samples.example.org/preview/current-sample";
  assert.equal(opportunityData.isPublicOpportunity(preview, publicOptions), false);

  const affiliate = clone(fixtures.publishedSample);
  affiliate.sourceUrl = "https://samples.example.org/current-sample?affiliate=123";
  assert.equal(opportunityData.isPublicOpportunity(affiliate, publicOptions), false);

  const shortener = clone(fixtures.publishedSample);
  shortener.sourceUrl = "https://bit.ly/sample";
  assert.equal(
    opportunityData.isPublicOpportunity(shortener, { ...publicOptions, allowedSourceHosts: ["bit.ly"] }),
    false
  );

  const aggregator = clone(fixtures.publishedSample);
  aggregator.sourceUrl = "https://offers-aggregator.example.net/sample";
  assert.equal(opportunityData.isPublicOpportunity(aggregator, publicOptions), false);
  assert.equal(opportunityData.isPublicOpportunity(fixtures.publishedSample, { ...publicOptions, allowedSourceHosts: [] }), false);
});

test("stock closure, unsupported types, and invalid details cannot leak through publication fields", () => {
  const closed = clone(fixtures.publishedProductTesting);
  closed.details.stockState = "closed";
  assert.equal(opportunityData.validateOpportunity(closed).valid, true);
  assert.equal(opportunityData.isPublicOpportunity(closed, publicOptions), false);

  const unsupported = clone(fixtures.unsupportedDraft);
  unsupported.publicationStatus = "published";
  unsupported.verificationStatus = "verified";
  unsupported.publishedAt = "2026-07-10";
  unsupported.costClassification = "completely_free";
  assert.equal(opportunityData.isPublicOpportunity(unsupported, publicOptions), false);

  const invalid = clone(fixtures.publishedSample);
  delete invalid.details.stockState;
  assert.equal(opportunityData.isPublicOpportunity(invalid, publicOptions), false);
});

test("feature parsing is disabled unless the exact environment value is true", () => {
  assert.equal(opportunityData.isOpportunityFeatureEnabled(undefined), false);
  assert.equal(opportunityData.isOpportunityFeatureEnabled("false"), false);
  assert.equal(opportunityData.isOpportunityFeatureEnabled("TRUE"), false);
  assert.equal(opportunityData.isOpportunityFeatureEnabled(true), false);
  assert.equal(opportunityData.isOpportunityFeatureEnabled("true"), true);
});

test("DiscoverySummary copies supplied facts and invents no optional metadata", () => {
  const input = {
    id: "fixture-summary",
    entityKind: "resource",
    contentType: "Product-testing panel",
    title: "Fixture panel",
    summary: "A durable panel rather than a current sample.",
    path: "/free-samples-south-africa/",
    labels: ["Resource"],
  };
  const summary = opportunityData.createDiscoverySummary(input);
  assert.deepEqual(summary, input);
  assert.equal("expiresAt" in summary, false);
  assert.equal("lastVerifiedAt" in summary, false);
  assert.equal("imageUrl" in summary, false);
  assert.equal(opportunityData.validateDiscoverySummary(summary).valid, true);
  assert.throws(() => opportunityData.createDiscoverySummary({ ...input, path: "free-samples" }), /Invalid DiscoverySummary/);
  assert.throws(() => opportunityData.createDiscoverySummary({ ...input, labelz: [] }), /not allowed/);
});

test("the tracked Opportunity registry contains the reviewed sample and product-testing content pack", () => {
  const registry = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "opportunities.json"), "utf8"));
  assert.deepEqual(
    registry.map((record) => record.id),
    [
      "coloplast-speedicath-short-sample",
      "brand-advisor-parmalat-easygest-testing",
      "brand-advisor-kinder-testing",
      "brand-advisor-sunlight-dishwashing-testing",
      "brand-advisor-clover-krush-testing",
      "brand-advisor-sta-soft-parfum-testing",
      "brand-advisor-clover-nolac-testing",
      "brand-advisor-clover-barley-milk-testing",
      "brand-advisor-super-c-sweets-testing",
      "brand-advisor-clover-onion-slices-testing",
      "brand-advisor-speckled-eggs-testing",
      "brand-advisor-steri-stumpie-200ml-testing",
      "brand-advisor-b-well-canola-oil-testing",
      "brand-advisor-simba-voucher-testing",
      "brand-advisor-vicks-vapolozenges-testing",
      "coloplast-sensura-mio-free-sample",
      "coloplast-brava-elastic-tape-free-sample",
      "coloplast-sensura-mio-click-free-sample",
      "tena-women-free-sample-pack",
      "tena-men-free-sample-pack",
      "blind-designs-free-fabric-samples",
      "brand-advisor-eskort-ribs-testing",
      "brand-advisor-danup-testing",
      "table-mountain-cableway-birthday-ticket",
      "two-oceans-aquarium-birthday-entry",
      "cape-wheel-birthday-club-ride",
      "zeitz-mocaa-free-access",
      "robben-island-museum-birthday-tour",
      "lion-safari-park-birthday-safari",
      "city-sightseeing-young-explorers-birthday-tickets",
      "upcycles-free-birthday-bike-ride",
      "va-waterfront-pedal-boat-birthday-ride",
      "ster-kinekor-sk-club-birthday-ticket",
      "mcdonalds-app-birthday-ice-cream",
      "spur-kids-free-birthday-meal",
      "mugg-and-bean-birthday-cake",
      "rubybox-beauty-product-testing",
      "ocean-basket-app-birthday-treat",
      "starbucks-gold-birthday-drink",
      "norval-birthday-free-access",
      "galileo-birthday-ticket-2026-2027",
      "freedom-adventure-park-birthday-pass",
      "tilt-architectural-screen-samples",
      "yogurtland-birthday-voucher",
    ]
  );
  assert.equal(opportunityData.validateOpportunityRegistry(registry).valid, true);
  assert.equal(registry.filter((record) => record.type === "free_sample").length, 8);
  assert.equal(registry.filter((record) => record.type === "product_testing").length, 17);
  assert.equal(registry.filter((record) => record.type === "birthday_freebie").length, 19);

  const generatedOutput = JSON.parse(
    fs.readFileSync(path.join(rootDir, "tests", "baselines", "opportunity-generated-output.json"), "utf8")
  );
  // Later withdrawals must not rewrite the saved historical publication state.
  const historicalEvidence = JSON.parse(fs.readFileSync(path.join(rootDir, "data/opportunity-source-evidence.json"), "utf8"));
  const snapshotRegistry = registry.map((record) => {
    const snapshotRecord = { ...record, ...generatedOutput.reviewDates?.[record.id] };
    // Reconstruct reviewed URLs too: provider migrations after the snapshot
    // must not invalidate evidence for the historical output.
    for (const field of ["sourceUrl", "termsUrl"]) {
      const reviewed = historicalEvidence.filter(entry => entry.recordId === record.id && entry.field === field && entry.verifiedAt <= generatedOutput.buildDate).at(-1);
      if (reviewed) snapshotRecord[field] = reviewed.url;
      // A newly documented optional terms page did not form part of the saved
      // historical input. Do not require its November receipt in September.
      if (field === "termsUrl" && !reviewed && historicalEvidence.some(entry => entry.recordId === record.id && entry.field === field && entry.verifiedAt > generatedOutput.buildDate)) {
        delete snapshotRecord.termsUrl;
      }
      if (field === "sourceUrl" && reviewed && snapshotRecord.lastVerifiedAt > generatedOutput.buildDate) {
        snapshotRecord.lastVerifiedAt = reviewed.verifiedAt;
        snapshotRecord.reviewDueAt = reviewed.expiresAt;
      }
    }
    if (record.publicationStatus === "withdrawn" && record.withdrawnAt > generatedOutput.buildDate && record.publishedAt <= generatedOutput.buildDate) {
      snapshotRecord.publicationStatus = "published";
      snapshotRecord.verificationStatus = "verified";
      delete snapshotRecord.withdrawnAt;
      delete snapshotRecord.withdrawalReason;
    }
    return snapshotRecord;
  });
  const publishedIds = snapshotRegistry
    .filter((record) => record.publicationStatus === "published" && (!record.publishedAt || record.publishedAt <= generatedOutput.buildDate))
    .map((record) => record.id)
    .sort();
  assert.deepEqual(generatedOutput.opportunityIds, publishedIds);
  const gateOptions = {
    asOfDate: generatedOutput.buildDate,
    strictFreeOnly: false,
    requireSourceEvidence: true,
    sourceEvidence: JSON.parse(fs.readFileSync(path.join(rootDir, "data/opportunity-source-evidence.json"), "utf8")),
    allowedSourceHosts: JSON.parse(fs.readFileSync(path.join(rootDir, "tests/baselines/seo-baseline.json"), "utf8")).opportunityAllowedSourceHosts,
  };
  const expectedFiles = snapshotRegistry.filter(record => !record.publishedAt || record.publishedAt <= generatedOutput.buildDate).flatMap((record) => {
    // A later review must not reinterpret the saved September 17 output.
    const snapshotRecord = { ...record, ...generatedOutput.reviewDates?.[record.id] };
    const active = opportunityData.isPublicOpportunity(snapshotRecord, gateOptions);
    const detail = active || opportunityData.isOpportunityTombstoneAllowed(snapshotRecord, gateOptions);
    return [
      ...(detail ? [`opportunity/${record.slug}/index.html`] : []),
      ...(active ? [`out/opportunity/${record.slug}/index.html`] : []),
    ];
  });
  assert.deepEqual(Object.keys(generatedOutput.files).sort(), expectedFiles.sort());
  assert.equal(typeof generatedOutput.files["out/opportunity/mcdonalds-app-birthday-ice-cream/index.html"], "string");
  for (const record of snapshotRegistry.filter(record => record.publicationStatus === "withdrawn")) {
    assert.equal(generatedOutput.files[`out/opportunity/${record.slug}/index.html`], undefined);
  }
});

test("manual evidence is exact, fresh, append-only data and cannot match another URL", () => {
  const ledger = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "opportunity-source-evidence.json"), "utf8"));
  const record = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "opportunities.json"), "utf8"))[0];
  assert.equal(opportunityData.validateSourceEvidenceLedger(ledger).valid, true);
  assert.equal(ledger.some((entry) => entry.reason === "official_source_manually_reviewed"), true);
  const outOfOrder = [
    { ...ledger[0], verifiedAt: "2026-07-15", expiresAt: "2026-07-21" },
    ledger[1],
  ];
  assert.equal(opportunityData.validateSourceEvidenceLedger(outOfOrder).valid, false);
  assert.equal(opportunityData.hasCurrentSourceEvidence(record, "sourceUrl", ledger, "2026-07-14"), true);
  assert.equal(opportunityData.hasCurrentSourceEvidence(record, "sourceUrl", ledger, "2026-07-22"), false);
  assert.equal(
    opportunityData.hasCurrentSourceEvidence({ ...record, sourceUrl: `${record.sourceUrl}?changed=1` }, "sourceUrl", ledger, "2026-07-14"),
    false
  );
  const suffixLookalike = { ...record, sourceUrl: "https://fakeproducts.coloplast.co.za/global-campaigns/speedicath-short/" };
  assert.equal(
    opportunityData.isPublicOpportunity(suffixLookalike, {
      asOfDate: "2026-07-14",
      allowedSourceHosts: ["products.coloplast.co.za"],
    }),
    false
  );
  assert.equal(
    opportunityData.isPublicOpportunity(
      { ...record, sourceUrl: "https://www.products.coloplast.co.za/global-campaigns/speedicath-short/" },
      { asOfDate: "2026-07-14", allowedSourceHosts: ["products.coloplast.co.za"] }
    ),
    false
  );
});

test("all ten Samples resources pass strict subtype and 30-day cadence validation", () => {
  const resources = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "free-resources.json"), "utf8"));
  const samples = resources.filter((resource) => resource.category === "samples");
  assert.equal(samples.length, 10);
  assert.equal(opportunityData.validateFreeResourceRegistry(samples).valid, true);
  assert.deepEqual(
    samples.map((resource) => resource.sampleResourceType).sort(),
    [
      "brand_sample_programme",
      "brand_sample_programme",
      "brand_sample_programme",
      "brand_sample_programme",
      "brand_sample_programme",
      "editorial_guide",
      "product_testing_panel",
      "product_testing_panel",
      "product_testing_panel",
      "product_testing_panel",
    ].sort()
  );
});
