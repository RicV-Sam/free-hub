const fs = require('node:fs');
const { inventorySitemapCount, featuredVideoSlugs, promotedDiscoverySlugs } = require('./inventory-routes.js');
const path = require('node:path');
const shared = require('../../shared/page-data.js');
const { applyCompetitionRetirements } = require('./competition-retirements.js');
const opportunityData = require('../../shared/opportunity-data.js');
const unverifiedData = require('../../shared/unverified-competition-data.js');
const { getReviewedGuides } = require('./research-guides.js');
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
  const discoveryAliases = promotedDiscoverySlugs(active, shared.getExpiredArchiveCompetitions([...competitions, ...retirementState.archive]));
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
    // Reviewed 24 September base includes the website batch, five Instagram-sourced pages and the qualifying grocery hub;
    // Seven reviewed crawl-132 pages and fourteen reviewed wide-search competition
    // detail pages were added on 3 October, followed by the Vodacom MTN8 final
    // ticket draw detail page and its noindex football tag page. SPAR Weekly Wins remains held.
    // Active counts add the corresponding exit routes. The fixed detail-page base
    // excludes the Kaizer Chiefs survey withdrawn on 2 October after its entry page closed.
    // GoTyme Card Swipe and Spend adds one reviewed detail page on 4 October.
    // The CS50 certificate explainer adds one reviewed editorial route on 5 October.
    // 6 October: six reviewed detail pages and the international hub add seven.
    // Correcting ERA removes the under-threshold airtime vertical; the clean
    // 88c28b8 build also reproduced a pre-existing one-page overcount.
    // Airtime Dash adds the game and its admin review page, both noindex while draft.
    // 8 October: Huletts, Powerade, Jockey, MTN and Raimondi add five reviewed detail pages.
    // The additional eight reviewed October listings add eight detail pages,
    // the Standard Bank brand page and the newly generated ending-soon tag page.
    // The next reviewed workbook batch adds eighteen competition detail pages.
    // Their eighteen exit routes are already counted by active.length below.
    // October 11 adds seven competition detail pages; exit routes vary with active inventory.
    // 14 October: restore the three durable SMS, airtime and data guides.
    // Brand, tag and competition-video routes now vary with source inventory;
    // The verified 14 October sweep adds eight competition detail pages, including the resolved MTN hold.
    // Their exit routes are already counted by active.length; offer routes use their own baseline.
    // 15 October: DocTalk adds one reviewed competition detail page; its exit is counted by active.length.
    // 15 October: Cadbury Fan Club adds one reviewed detail page; its exit is counted by active.length.
    // 16 October: Boxer & Colgate adds one reviewed competition detail page; its active exit is counted below.
    // 16 October: Camp Half-Blood adds one reviewed detail page; its active exit is counted below.
    // 18 October: Superbalist Live Superb adds one reviewed competition detail page; its active exit is counted below.
    // 18 October: hold Ackermans Baby of the Year because its official rules conflict.
    // 21 October: Braai Broekies, Greenie and Telkom Datanaire add three reviewed detail pages.
    // 461 excludes variable brand, tag and competition-video routes from this fixed component.
    // 24 October: four reviewed competition detail pages; exits are counted by active.length.
    // 25 October: Everest Wealth and First Choice add two reviewed detail pages; active exits are counted below.
    // 28 October: Hypertext Mobile Survey adds one reviewed detail page; its active exit is counted below.
    // 30 October: Dr. Oetker adds one reviewed competition detail; active exits are counted below.
    // Six reviewed competition detail pages and the current under-review detail pages.
    // 30 October follow-up: Virgin Active Ultimate Getaway adds one detail page; its exit is counted by active.length.
    // 1 November: Beds R Us adds one verified detail page; its exit is counted by active.length.
    // 1 November preparation: Just About Anything adds one detail page; its active exit is counted below.
    // 4 November: five new verified competition detail pages. Active exits, under-review pages and offer routes are counted separately.
    // ZA crawl 163 adds three reviewed competition detail pages. Active exits are counted below.
    // 9 November adds four competition details. Their exits and the PS5 review page are counted separately.
    // Cell C Rewards Platform adds one reviewed competition detail. Its active exit is counted below.
    // 13 November: 20 new verified competitions and two promotions from the separate
    // under-review registry add 22 detail pages. Active exits and all under-review,
    // resource, dated-guide and offer routes remain independently counted below.
    // 18 November: World Sports Photography Awards 2027 and Vodacom Prime Summer
    // add two reviewed competition detail pages. Their active exits and the new
    // resource/under-review pages remain counted by the variable terms below.
    // Six verified competitions added on 22 November each have a detail page. Active exits are counted below.
    // 26 November adds 17 verified competition details. Both consolidated legacy paths remain as redirect pages.
    // 29 November preparation: Cashbuild Qwa Qwa, Capitec SBSW26 survey and ATKV each add one verified detail page; active exits are counted below.
    // The 2 and 3 December alert batches add five and four reviewed competition details.
    // The 4 December batch adds six competitions and the verified Courier Guy detail.
    // The 5 December alerts add six verified competition detail pages.
    // The 6 December IMANA draw adds one date-only competition detail.
    // Cute Pet and the January StarBaby round add two date-only details. The Mochachos detail is counted with scheduled campaigns.
    // The Boksburg e-book draw adds one date-only detail. The December photo competitions have opening dates.
    // Kaya festive reading and Flash Homemaker add two details with no published opening date.
    // The Marc Anthony hamper and the two Kaya ticket giveaways add three date-only detail pages.
    // Of the 12 date-only details added on 12 December, 11 remain public.
    // The AutoForum survey was held on 14 December after both official links failed. Active exits,
    // the NSRI guide, four under-review pages and three deals are counted separately.
    // 13 December adds five date-only competition details and the previous winners page.
    // The two Flight Centre draws and Sale Hunter add three verified detail pages.
    // MyCiTi and the three SuperSport campaigns add four date-only detail pages on 14 December.
    generatedFileCount: previewRedirectCount + discoveryAliases.length + resourceGuideCount * 2 + groceryPageCount + 606 + scheduledDetailCount + underReviewCount + shared.TAG_SLUGS.filter(slug => shared.TAG_HUB_SLUGS[slug] || shared.getTagFilteredCompetitions(active, slug).length > 0).length + featuredVideoSlugs(active).size + shared.getGeneratedBrandPageDefinitions(core).length + getReviewedGuides(buildDate).length - retiredDetailCount + active.length + read('data/student-guide.json').offers.length + detailOpportunities.length + publicOpportunities.length,
    sitemapUrlCount: Number([...competitions, ...retirementState.archive].some(shared.isIndexableConfirmedResultCompetition)) + resourceGuideCount + groceryPageCount + underReviewCount + read('tests/baselines/seo-baseline.json').staticSitemapUrlCount + getReviewedGuides(buildDate).filter(page => !page.noindex).length + inventorySitemapCount(active, read('tests/baselines/seo-baseline.json').canonicalAliases) + new Set([...active.map(shared.getCompetitionSlug), ...resultSlugs]).size + publicOpportunities.length + (read('data/airtime-dash.json').enabled ? 1 : 0),
  };
}
module.exports = { getCurrentContentBaseline };
