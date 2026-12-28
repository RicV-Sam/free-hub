const fs = require('node:fs');
const { inventorySitemapCount, featuredVideoSlugs, promotedDiscoverySlugs } = require('./inventory-routes.js');
const path = require('node:path');
const shared = require('../../shared/page-data.js');
const { applyCompetitionRetirements } = require('./competition-retirements.js');
const opportunityData = require('../../shared/opportunity-data.js');
const unverifiedData = require('../../shared/unverified-competition-data.js');
const { getReviewedGuides, upcomingPreviews } = require('./research-guides.js');
const { getPublicResourceGuides } = require('./resource-guides.js');
const { getGroceryPages } = require('./grocery-savings.js');
const root = path.resolve(__dirname, '../..');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));

function getCurrentContentBaseline() {
  const resourceGuideCount = getPublicResourceGuides(read('data/free-resources.json')).length;
  const buildDate = process.env.FREEHUB_BUILD_DATE || shared.getSouthAfricanDate();
  const underReviewCount = unverifiedData.getPublicUnderReview(read('data/unverified-competitions.json'), { asOfDate: process.env.FREEHUB_AS_OF_DATE || buildDate }).length;
  const groceryPageCount = process.env.FREEHUB_ENABLE_OFFERS === 'true' ? getGroceryPages({ asOfDate: process.env.FREEHUB_AS_OF_DATE || buildDate }).length : 0;
  if (process.env.FREEHUB_AS_OF_TIME) shared.setReferenceTime(process.env.FREEHUB_AS_OF_TIME);
  else shared.setReferenceDate(process.env.FREEHUB_AS_OF_DATE || "");
  const sourceCompetitions = read('data/competitions.json');
  const sourceArchive = read('data/archive/competitions-expired.json');
  const retirementState = applyCompetitionRetirements(sourceCompetitions, sourceArchive);
  const competitions = retirementState.primary;
  const retiredDetailCount = new Set([...sourceCompetitions, ...sourceArchive]
    .filter(row => !row.opensAt && retirementState.retiredIds.has(row.id) && shared.isExpiredArchiveEligibleCompetition(row))
    .map(shared.getCompetitionSlug)).size;
  const active = shared.getPublishedActiveCompetitions(competitions);
  const core = shared.getPublishedCoreActiveCompetitions(competitions);
  // The legacy fixed detail count predates scheduled entries. Count their public
  // routes from the same lifecycle collections as the generator, once per slug.
  const scheduledDetails = [
    ...active,
    ...shared.getNoindexActiveCompetitions(competitions),
    ...shared.getExpiredArchiveCompetitions([...competitions, ...retirementState.archive]),
    ...shared.getArchivedLowValueCompetitions(competitions),
  ].filter(row => row.opensAt);
  const scheduledDetailCount = new Set(scheduledDetails.map(shared.getCompetitionSlug)).size;
  const resultSlugs = new Set([...competitions, ...retirementState.archive].filter(shared.isIndexableClosedCompetition).map(shared.getCompetitionSlug));
  const discoveryAliases = promotedDiscoverySlugs(active, shared.getExpiredArchiveCompetitions([...competitions, ...retirementState.archive]), upcomingPreviews(buildDate));
  const previewRedirectCount = new Set(scheduledDetails.filter(row => row.previewBeforeOpening === true && shared.isPublicCompetition(row)).map(shared.getCompetitionSlug)).size;
  const enabled = process.env.FREEHUB_ENABLE_OPPORTUNITIES === 'true';
  const options = { asOfDate: buildDate, strictFreeOnly: false, requireSourceEvidence: true,
    sourceEvidence: read('data/opportunity-source-evidence.json'),
    allowedSourceHosts: read('tests/baselines/seo-baseline.json').opportunityAllowedSourceHosts };
  const opportunities = enabled ? read('data/opportunities.json') : [];
  const publicOpportunities = opportunities.filter(row => opportunityData.isPublicOpportunity(row, options));
  const detailOpportunities = opportunities.filter(row => {
    const validation = opportunityData.validateOpportunity(row);
    return validation.valid && validation.typeSupported && (opportunityData.isPublicOpportunity(row, options) || opportunityData.isOpportunityTombstoneAllowed(row, options));
  });
  const samples = publicOpportunities.filter(row => row.type === 'free_sample');
  const testing = publicOpportunities.filter(row => row.type === 'product_testing');
  const featured = [samples[0], testing.at(-1), publicOpportunities.find(row => row.type === 'birthday_freebie')].filter(Boolean);
  return { active, core, publicOpportunities, detailOpportunities, samples, testing, featured,
    // The fixed count covers the static routes (including /advertise/) and
    // competition detail pages without scheduled opening dates. Scheduled
    // details, active exits, brand hubs, tags and videos vary with inventory.
    // The two validation scripts add the optional offer routes separately.
    // The 28 December Multisport hold removes one unscheduled detail.
    // Its exit is already excluded by the active competition count.
    // The new under-review details are counted separately by underReviewCount.
    generatedFileCount: previewRedirectCount + discoveryAliases.length + resourceGuideCount * 2 + groceryPageCount + 685 + scheduledDetailCount + underReviewCount + shared.TAG_SLUGS.filter(slug => shared.TAG_HUB_SLUGS[slug] || shared.getTagFilteredCompetitions(active, slug).length > 0).length + featuredVideoSlugs(active).size + shared.getGeneratedBrandPageDefinitions(core).length + getReviewedGuides(buildDate).length - retiredDetailCount + active.length + read('data/student-guide.json').offers.length + detailOpportunities.length + publicOpportunities.length,
    sitemapUrlCount: Number([...competitions, ...retirementState.archive].some(shared.isIndexableConfirmedResultCompetition)) + resourceGuideCount + groceryPageCount + underReviewCount + read('tests/baselines/seo-baseline.json').staticSitemapUrlCount + getReviewedGuides(buildDate).filter(page => !page.noindex).length + inventorySitemapCount(active, read('tests/baselines/seo-baseline.json').canonicalAliases) + new Set([...active.map(shared.getCompetitionSlug), ...resultSlugs]).size + publicOpportunities.length + (read('data/airtime-dash.json').enabled ? 1 : 0),
  };
}
module.exports = { getCurrentContentBaseline };
