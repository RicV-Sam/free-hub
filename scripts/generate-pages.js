const fs = require("fs");
const { renderAirtimeDash, renderAirtimeDashAdmin } = require("./lib/airtime-dash-renderer.js");
const airtimeDashSettings = require("../data/airtime-dash.json");
const { featuredVideoSlugs, promotedDiscoverySlugs, removeExpiredVideoPages } = require("./lib/inventory-routes.js");
const whatsappChannel = require("./lib/whatsapp-channel.js");
const path = require("path");
const { createLocalImageDimensionWriter } = require("./lib/local-image-dimensions.js");
const shared = require("../shared/page-data.js");
const { createEditorialRenderer } = require("./lib/editorial-renderer.js");
const { renderMascot, ensurePageMascot } = require("./lib/mascot-renderer.js");
const editorialPicks = require("../data/editorial-picks.json");
const { validateEditorialPicks, getEligibleEditorialPicks } = require("./lib/editorial-picks.js");
const opportunityData = require("../shared/opportunity-data.js");
const offerData = require("../shared/offer-data.js");
const listingImages = { ...require("../data/listing-images.json"), ...require("../data/listing-artwork-2026-11.json") };
const responsiveImages = require("../data/responsive-images.json");
// Public-source discovery additions are kept separate from the existing editorial registry.
const listingEditorialDetails = {
  ...require("../data/listing-editorial-details.json"),
  ...require("../data/listing-discovery-details.json"),
};
const { getReviewedGuides } = require("./lib/research-guides.js");
const grocery = require("./lib/grocery-savings.js");
const { createEditorialSectionsRenderer } = require("./lib/editorial-sections.js");
const { createFuelRewardsRenderer } = require("./lib/fuel-rewards.js");
const unverifiedCompetitionData = require("../shared/unverified-competition-data.js");
const { applyLegacyArchiveCostCompatibility } = require("./lib/legacy-archive-costs.js");
const { applyCompetitionRetirements } = require("./lib/competition-retirements.js");
const { createFreeResourceRenderer } = require("./lib/free-resource-renderer.js");
const { isPublishedFreeResource } = require("./lib/free-resource-publication.js");
const { getPublicResourceGuides, getResourceDetailPath, getResourceExitPath } = require("./lib/resource-guides.js");
const { createResourceGuideRenderer } = require("./lib/resource-guide-renderer.js");
const { validateStudentGuide, createStudentGuideRenderer, createStudentOfferRenderer, getStudentNoticePath } = require("./lib/student-guide.js");
const { PARKS_GUIDE } = require("./lib/parks-guide.js");
const { COURSE_GUIDE, CS50_GUIDE } = require("./lib/course-guides.js");
const STUDENT_GUIDE = require("../data/student-guide.json");
const { SLANG_SLUG, renderSlangPage } = require("./lib/slang-page.js");
const { createOpportunityRenderer } = require("./lib/opportunity-renderer.js");
const { createOpportunityRouteRenderer } = require("./lib/opportunity-route-renderer.js");
const { writeMobileCatalog, writeMobileFeed } = require("./lib/mobile-feed.js");
const { createPromotionRenderer, injectPromotionAssets } = require("./lib/promotion-renderer.js");
const promotionConfig = require("../data/promotions.json");

const ROOT_DIR = path.resolve(__dirname, "..");
const addLocalImageDimensions = createLocalImageDimensionWriter(ROOT_DIR, shared.CANONICAL_ORIGIN);
const DATA_PATH = path.join(ROOT_DIR, "data", "competitions.json");
const archiveSourceReviews = require("../data/archive/competition-source-reviews.json");
const ARCHIVE_DATA_PATH = path.join(ROOT_DIR, "data", "archive", "competitions-expired.json");
const FREE_RESOURCES_PATH = path.join(ROOT_DIR, "data", "free-resources.json");
const OPPORTUNITIES_PATH = path.join(ROOT_DIR, "data", "opportunities.json");
const OPPORTUNITY_SOURCE_EVIDENCE_PATH = path.join(ROOT_DIR, "data", "opportunity-source-evidence.json");
const OFFERS_PATH = path.join(ROOT_DIR, "data", "offers.json");
const UNVERIFIED_COMPETITIONS_PATH = path.join(ROOT_DIR, "data", "unverified-competitions.json");
const RELATIVE_ASSET_PATH = "/";
const RELEASE_ASSET_VERSION = "20260901-native-ads-v1";
const UI_ASSET_VERSION = "20261101-whatsapp-prompts-v1";
const NAVIGATION_BOOTSTRAP = fs.readFileSync(path.join(ROOT_DIR, "shared", "navigation.js"), "utf8");
const GUEST_ADS_SCRIPT_SRC = "/shared/guest-ads.js?v=20260917-account-save-v2";
const OUTBOUND_HANDOFF_SCRIPT_SRC = `/shared/outbound-handoff.js?v=${RELEASE_ASSET_VERSION}`;
const GUEST_ADS_SCRIPT = `<script type="module" src="${GUEST_ADS_SCRIPT_SRC}"></script>`;
const OUTBOUND_HANDOFF_SCRIPT = `<script src="${OUTBOUND_HANDOFF_SCRIPT_SRC}"></script>`;
const MEDIAVINE_SCRIPT = '<script type="text/javascript" async="async" data-noptimize="1" data-cfasync="false" src="https://scripts.scriptwrapper.com/tags/db39d7ff-ec0e-46b2-9797-bad57ea1954f.js"></script>';

// Keep provider installation consistent across generated pages and existing ad exclusions.
function writeGeneratedFile(filePath, content, ...options) {
  if (path.extname(filePath) === ".html" && typeof content === "string") {
    content = ensurePageMascot(content, filePath);
    content = addLocalImageDimensions(content, filePath);
    content = injectPromotionAssets(content);
    if (content.includes('class="site-topbar"')) {
      content = content.replace(/(<meta charset="UTF-8"\s*\/>)/i, `$1\n    <script data-freehub-navigation>${NAVIGATION_BOOTSTRAP}</script>`);
      const dateScript = /src="\/shared\/page-data\.js(?:\?[^"]*)?"/.test(content) ? "" : '<script src="/shared/page-data.js" defer></script>';
      content = content.replace(/\s*<\/body>/i, `\n${dateScript}\n<script src="/shared/site-ui.js?v=${UI_ASSET_VERSION}" defer></script>\n</body>`);
    }
    content = content.replace(/src="\/(shared\/page-data\.js|app\.js)"/g, `src="/$1?v=${UI_ASSET_VERSION}"`);
    const eligible = content.includes(GUEST_ADS_SCRIPT_SRC)
      && !/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(content);
    if (eligible) {
      // Warm the connections used by the provider-owned CMP without executing
      // extra vendor scripts, changing consent defaults or delaying Journey.
      const hints = ["https://scripts.scriptwrapper.com", "https://scripts.journeymv.com", "https://eu-us.consentmanager.net", "https://eu-us-cdn.consentmanager.net"]
        .map(origin => `<link rel="preconnect" href="${origin}" crossorigin />`).join("\n    ");
      content = content.replace(/(<meta charset="UTF-8"\s*\/>)/i, `$1\n    ${hints}`);
      content = content.replace(/\s*<\/head>/i, '\n    ' + MEDIAVINE_SCRIPT + '\n  </head>');
    }
  }
  fs.writeFileSync(filePath, content, ...options);
}

const ADSTERRA_VENDOR_HOSTS = Object.freeze([
  "effectivecpmnetwork.com",
  "profitableratecpmnetwork.com",
]);
const GOOGLE_TAG_MANAGER_ID = "GTM-W2M7PCR7";
const JOURNEY_GA4_MEASUREMENT_ID = "G-P13C4QZYRG";
const META_PIXEL_ID = "2506912739756217";
const WHATSAPP_CHANNEL_URL = "https://whatsapp.com/channel/0029Vb7mS1VE50UlOc2yOe2H";
const FACEBOOK_PAGE_URL = "https://www.facebook.com/FreeHubZA/";
const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@freehubza";
const DATACOST_URL = "https://datacost.co.za/?utm_source=freehub&utm_medium=house_banner&utm_campaign=freehub_cross_promo";
const DATACOST_USSD_URL = "https://datacost.co.za/ussd-codes/?utm_source=freehub&utm_medium=house_banner&utm_campaign=ussd_codes";
const DATACOST_BANNER_IMAGE = "/assets/partners/datacost-data-airtime-banner.jpg";
const BUILD_DATE_ISO = process.env.FREEHUB_BUILD_DATE || getLocalIsoDate(new Date());
if (process.env.FREEHUB_AS_OF_TIME) shared.setReferenceTime(process.env.FREEHUB_AS_OF_TIME);
else if (process.env.FREEHUB_AS_OF_DATE) shared.setReferenceDate(process.env.FREEHUB_AS_OF_DATE);
else shared.setReferenceTime(new Date().toISOString());
const LIFECYCLE_REFERENCE_DATE_ISO = shared.getReferenceDate();
// Validate before any generated files are written. Use the lifecycle clock, not SEO snapshot dates.
const promotions = createPromotionRenderer(promotionConfig, {
  enabled: process.env.FREEHUB_ENABLE_PROMOTIONS === "true",
  asOf: shared.getReferenceTimestamp(),
});
validateStudentGuide(STUDENT_GUIDE, LIFECYCLE_REFERENCE_DATE_ISO);
const renderStudentGuide = createStudentGuideRenderer({ escapeHtml, escapeAttribute, formatDate: shared.formatDate, renderAdBreak: renderStudentAdBreak, renderPromotion: () => promotions.render(`/${STUDENT_GUIDE.slug}/`) });
const renderStudentOffer = createStudentOfferRenderer({ escapeHtml, escapeAttribute, formatDate: shared.formatDate });

function containsAdsterraVendorUrl(value) {
  return ADSTERRA_VENDOR_HOSTS.some((host) => String(value || "").includes(host));
}
const BIRTHDAY_FREEBIES_VIDEO = Object.freeze({
  id: "FYhppNNEU0M",
  slug: "birthday-freebies-south-africa",
  title: "Birthday freebies in South Africa",
  description:
    "A 24-second Freehub guide to finding verified South African birthday freebies, including movies, food, attractions and experiences.",
  uploadDate: "2026-08-18T03:29:58-07:00",
  durationSeconds: 24,
  durationIso: "PT24S",
  thumbnailUrl: "https://i.ytimg.com/vi/FYhppNNEU0M/maxresdefault.jpg",
  watchUrl: "https://www.youtube.com/watch?v=FYhppNNEU0M",
  embedUrl: "https://www.youtube.com/embed/FYhppNNEU0M",
  privacyEmbedUrl:
    "https://www.youtube-nocookie.com/embed/FYhppNNEU0M?rel=0&cc_load_policy=1&cc_lang_pref=en",
  transcript:
    "It’s your birthday. Before you spend a cent, check what you can get free: movies, food, attractions, experiences and more. Find South Africa’s verified birthday freebies on Freehub. Free it, you win it. There’s a crazy bird flying around.",
});
const OPPORTUNITIES_ENABLED = opportunityData.isOpportunityFeatureEnabled(
  process.env.FREEHUB_ENABLE_OPPORTUNITIES
);
const OFFERS_ENABLED = offerData.isOfferFeatureEnabled(process.env.FREEHUB_ENABLE_OFFERS);
// Reviewed source allowlist. Never infer or permit hosts from registry contents.
const OPPORTUNITY_ALLOWED_SOURCE_HOSTS = Object.freeze([
  "brandadvisor.co.za",
  "products.coloplast.co.za",
  "www.tiltscreens.co.za",
  "www.blinddesigns.co.za",
  "www.tena.co.za",
  "www.tablemountain.net",
  "www.aquarium.co.za",
  "capewheel.co.za",
  "zeitzmocaa.museum",
  "www.robben-island.org.za",
  "lionandsafaripark.com",
  "citysightseeing.co.za",
  "upcycles.co.za",
  "www.waterfront.co.za",
  "www.sterkinekor.com",
  "www.mcdonalds.co.za",
  "www.spursteakranches.com",
  "muggandbean.co.za",
  "www.muggandbean.co.za",
  "res.cloudinary.com",
  "rubybox.co.za",
  "za.oceanbasket.com",
  "www.starbucks.co.za",
  "www.norvalfoundation.org",
  "thegalileo.co.za",
  "freedomadventurepark.co.za",
]);
const VOUCHER_DISCOVERY_RESOURCE_HOSTS = Object.freeze({
  "absa-advantage-meal-vouchers": "www.absa.co.za",
  "kauai-app-birthday-reward": "kauai.co.za",
  "spur-r50-birthday-voucher": "www.spursteakranches.com",
  "western-cape-jobseeker-travel-voucher": "www.westerncape.gov.za",
  "bootlegger-app-registration-coffee": "www.bootlegger.coffee",
  "telkom-customer-referral-credit": "group.telkom.co.za",
});
const VOUCHER_DISCOVERY_RESOURCE_IDS = Object.freeze(Object.keys(VOUCHER_DISCOVERY_RESOURCE_HOSTS));
const CSS_ASSET_VERSION = "20261016-wide14-images-v1";
const FREEHUB_REFER_WIN_CONFIG = {
  referWinCampaignEnabled: false,
  referWinLiveReady: false,
  referWinPrototypeEnabled: false,
  campaignStatusLabel: "Ended: 31 July 2026",
  campaignMonth: "2026-07",
  campaignStartDate: "2026-06-18",
  campaignEndDate: "2026-07-31",
  campaignPeriodLabel: "18 June 2026 to 31 July 2026, ending at 23:59 SAST on 31 July 2026",
  nextCampaignPeriodLabel: "1 August 2026 to 31 August 2026, ending at 23:59 SAST on 31 August 2026",
  monthlyPrizeLabel: "R250 airtime",
  prizeFulfilmentLabel: "Airtime top-up or airtime voucher to a supported South African mobile number",
  winnerMechanicLabel: "Most approved referrals in the campaign month, subject to manual review",
  tieBreakerLabel: "If eligible participants tie on approved referrals, the winner is the tied participant who first reached that approved count. If that cannot be determined reliably, Freehub may run a random draw among the tied eligible participants after manual review.",
  winnerNotificationLabel: "Freehub will contact the selected winner using the account email and/or supplied South African mobile number within seven business days after monthly review is complete. If the winner cannot be verified or contacted within five business days, Freehub may select the next eligible participant.",
  promoterName: "Stura Consulting, operating Freehub",
  promoterContactEmail: "hello@freehub.co.za",
  minimumApprovedReferrals: 1,
  publicLeaderboardEnabled: false,
  adminReviewRequired: true,
  marketingConsentRequired: false,
  mobileNumberRequiredForParticipation: true,
  noPurchaseRequired: true,
};
const CATEGORY_LINKS = [
  { label: "All Competitions", href: "/" },
  ...shared.CATEGORY_SLUGS.map((slug) => ({
    label: shared.CATEGORY_COPY[slug].navigationLabel || shared.CATEGORY_COPY[slug].category,
    href: slug === "cars" ? "/win-a-car/" : `/category/${slug}/`,
  })),
];
const EVERGREEN_PRIZE_LINKS = Object.freeze([
  { label: "Win a Car", href: "/win-a-car/" },
  { label: "Win Cash", href: "/category/cash/" },
  { label: "Win Vouchers", href: "/category/vouchers/" },
  { label: "Win Holidays & Travel", href: "/category/holidays/" },
  { label: "Win Electronics", href: "/category/tech/" },
  { label: "Win Groceries", href: "/category/groceries/" },
  { label: "Win Experiences", href: "/category/experiences/" },
]);
const FREE_STUFF_CHILD_LINKS = Object.freeze([
  { label: "Student Freebies & Discounts", contentType: "student_guide", href: "/student-freebies-discounts-south-africa/" },
  { label: "Birthday Freebies", contentType: "birthday_freebies", href: "/birthday-freebies/" },
  { label: "Free Samples", contentType: "free_samples", href: "/free-samples-south-africa/" },
  { label: "Free Courses", contentType: "free_courses", href: "/free-online-courses-south-africa/" },
  { label: "Children's Books", contentType: "childrens_books", href: "/free-childrens-books-south-africa/" },
  { label: "Credit Reports", contentType: "credit_reports", href: "/free-credit-report-south-africa/" },
]);
const TAG_LINKS = [
  { label: "Free Entry", href: "/tag/free-entry/" },
  { label: "Ending Soon", href: "/tag/ending-soon/" },
  { label: "High Value", href: "/tag/high-value/" },
];
const HUB_LINKS = [
  { label: "All competitions", href: "/competitions/" },
  { label: "New competitions", href: "/new-competitions-south-africa/" },
  { label: "Win a car", href: "/win-a-car/" },
  { label: "Free competitions", href: "/free-competitions/" },
  { label: "International competitions", href: "/international-competitions/" },
  { label: "Ending soon", href: "/competitions-ending-soon/" },
  { label: "Purchase required", href: "/purchase-required-competitions/" },
];
const DUPLICATE_TAG_CANONICAL_PATHS = {
  "win-a-car": "/win-a-car/",
  "free-entry": "/free-competitions/",
  "purchase-required": "/purchase-required-competitions/",
  "paid-entry": "/paid-entry-competitions/",
};
const MIN_INDEXABLE_COLLECTION_COMPETITIONS = 2;
const EVERGREEN_HUB_SLUGS = new Set(["win-a-car", "paid-entry-competitions"]);
const MIN_INDEXABLE_VERTICAL_COMPETITIONS = 3;
const VERTICAL_PAGE_SLUGS = [
  "whatsapp-competitions-south-africa",
  "sms-competitions-south-africa",
  "till-slip-competitions-south-africa",
  "online-competitions-south-africa",
  "win-airtime-competitions-south-africa",
  "win-data-competitions-south-africa",
  "win-grocery-vouchers-south-africa",
  "supermarket-competitions-south-africa",
];
const VERTICAL_PAGE_SLUG_SET = new Set(VERTICAL_PAGE_SLUGS);
const CONTENT_INDEX_PAGES = [
  {
    slug: "guides",
    title: "Freehub Guides",
    description: "Practical South African guides to student benefits, free resources and entering competitions safely.",
    heading: "FreeHub guides for South Africa",
    intro: "Find useful student benefits and compare competition entry costs, deadlines and safety checks, with links to official sources.",
  },
  {
    slug: "blog",
    title: "Freehub Blog",
    description: "FreeHub learning explainers, free resource guides and practical competition roundups for South Africa.",
    heading: "FreeHub blog and practical explainers",
    intro: "Read course and certificate explainers, free resource guides and competition roundups backed by official-source checks.",
  },
];
const MONTHLY_GUIDE_SLUG = "best-competitions-south-africa-this-month";
const EDITORIAL_BANNER_GUIDES = new Set([
  "free-stuff-south-africa", "birthday-freebies", "free-online-courses-south-africa",
  "free-samples-south-africa", MONTHLY_GUIDE_SLUG,
]);
let brandImageLookup = new Map();
let generatedVerticalPagesForLinks = [];
let confirmedResultCompetitionsForLinks = [];
let closedCompetitionsForLinks = [];
let approvedPublicOpportunities = [];
let activeOpportunityRoutes = [];
let opportunityTombstones = [];
let publicOffers = [];
let publicUnderReviewCompetitions = [];
const ALL_FREE_RESOURCES = JSON.parse(fs.readFileSync(FREE_RESOURCES_PATH, "utf8"));
const FREE_RESOURCES = ALL_FREE_RESOURCES.filter(isPublishedFreeResource);
const RESOURCE_GUIDES = getPublicResourceGuides(ALL_FREE_RESOURCES);
const freeResourceRenderer = createFreeResourceRenderer({
  escapeHtml,
  escapeAttribute,
  formatDate: shared.formatDate,
  listingImages,
});
const opportunityRenderer = createOpportunityRenderer({
  escapeHtml,
  escapeAttribute,
  formatDate: shared.formatDate,
  canonicalOrigin: shared.CANONICAL_ORIGIN,
  getDetailPath: opportunityData.getOpportunityDetailPath,
});
const opportunityRouteRenderer = createOpportunityRouteRenderer({
  escapeHtml,
  escapeAttribute,
  formatDate: shared.formatDate,
  canonicalOrigin: shared.CANONICAL_ORIGIN,
  getDetailPath: opportunityData.getOpportunityDetailPath,
  getExitPath: opportunityData.getOpportunityExitPath,
});
const editorialSections = createEditorialSectionsRenderer({ escapeHtml, escapeAttribute, isLinkAvailable: isEditorialLinkAvailable });
const fuelRewardsRenderer = createFuelRewardsRenderer({ escapeHtml, escapeAttribute, escapeScript,
  isOfferAvailable: (id) => publicOffers.some((offer) => offer.id === id),
});
const GROCERY_PAGES = OFFERS_ENABLED ? grocery.getGroceryPages({ asOfDate: LIFECYCLE_REFERENCE_DATE_ISO }) : [];
const TRUST_PAGE_DEFINITIONS = [
  ...GROCERY_PAGES,
  ...getReviewedGuides(LIFECYCLE_REFERENCE_DATE_ISO),
  whatsappChannel.page,
  PARKS_GUIDE,
  {
    slug: STUDENT_GUIDE.slug,
    title: `${STUDENT_GUIDE.heading} | FreeHub`,
    heading: STUDENT_GUIDE.heading,
    description: STUDENT_GUIDE.description,
    intro: STUDENT_GUIDE.intro,
    datePublished: STUDENT_GUIDE.datePublished,
    dateModified: STUDENT_GUIDE.dateModified,
    article: true,
    eyebrow: "FreeHub student guide",
    heroClassName: "hero--utility hero--trust hero--student",
    trustItems: ["Official sources checked", "Costs and conditions explained", "South African eligibility"],
    actions: [
      { label: "Start with the free benefits", href: "#student-best", className: "btn--primary" },
      { label: "Browse categories", href: "#student-types", className: "btn--secondary" },
    ],
    sections: [],
    links: [
      { label: "Dundee January 2027 master’s scholarship", href: "/guides/dundee-global-excellence-masters-january-2027/" },
      { label: "Free stuff guide", href: "/free-stuff-south-africa/" },
      { label: "Birthday freebies", href: "/birthday-freebies/" },
      { label: "Free online courses", href: "/free-online-courses-south-africa/" },
      { label: "All guides", href: "/guides/" },
    ],
  },
  {
    slug: "about",
    title: "About Freehub | Free Stuff, Savings & Competitions",
    description:
      "Learn how Freehub helps South Africans explore free resources, rewards, savings and competitions, understand requirements and find official sources.",
    heading: "Helping South Africans find useful freebies, savings and competitions",
    intro:
      "Freehub brings together free resources, rewards, coupons, deals and competitions for South Africans. Understand what is offered, who qualifies and any costs before continuing to the official provider or promoter.",
    sections: [],
  },
  {
    slug: "contact",
    adsAllowed: false,
    dateModified: "2026-09-25",
    title: "Contact Freehub | Report Competition Issues",
    description:
      "Contact Freehub about broken links, expired competitions, suspicious listings, corrections, or brand removal requests.",
    heading: "Contact Freehub",
    intro:
      "Use this page to contact Freehub about listing corrections, broken links, expired competitions, suspicious promotions or brand-related requests.",
    sections: [
      {
        heading: "Email",
        paragraphs: [
          "Send listing corrections and general messages to hello@freehub.co.za.",
          "Companies can use the submit-a-competition page for review requests. Listing corrections and suspicious listing reports should include the competition title, the Freehub page URL and the official source URL where available.",
        ],
      },
      {
        heading: "Prize-message concerns and company reviews",
        paragraphs: [
          "Consumers: use the subject 'Suspicious competition claim' and send the claimed brand, campaign, public URLs and a short explanation. Redact personal details and private codes from any screenshot. Freehub reviews public campaign information; the promoter must confirm individual wins through its official channels.",
          "Companies: use the subject 'Campaign information review' and send official campaign and terms URLs, business contact details, any authorised agency and the published winner-contact and claim process. We check public information for clarity and consistency; submission does not guarantee publication or certification.",
          "Do not send identity documents, banking details, passwords, OTPs, private redemption codes, customer lists or winner records. Reviews are manual with no guaranteed response time. If money or account access is at risk, contact your bank or provider immediately instead of waiting for us.",
        ],
        sources: [
          { label: "Consumer safety guide", href: "/fake-competition-winner-messages/" },
          { label: "Email a campaign concern", href: "mailto:hello@freehub.co.za?subject=Suspicious%20competition%20claim" },
          { label: "Email a company review request", href: "mailto:hello@freehub.co.za?subject=Campaign%20information%20review" },
        ],
      },
      {
        heading: "Before you enter",
        paragraphs: [
          "Freehub does not accept competition entries by email. To enter a competition, open the listing and follow the official promoter link.",
        ],
      },
    ],
  },
  {
    slug: "privacy-policy",
    adsAllowed: false,
    dateModified: "2026-10-15",
    title: "Privacy Policy | Freehub",
    description:
      "Read how Freehub's website and Android app handle local preferences, public feed requests, optional accounts, analytics and official provider links.",
    heading: "Privacy Policy",
    intro:
      "This privacy policy covers the Freehub website and the Freehub Android app (co.za.freehub.app). The Android app is described separately below because its features differ from the website. Freehub does not collect competition entries for promoters.",
    sections: [
      {
        heading: "Freehub Android app",
        paragraphs: [
          "The Android app reads public competition, free-resource and deal listings from Freehub. It does not require a Freehub account, collect competition entries, take payments or receive your financial account details. Search terms and feed preferences are processed on your device rather than sent with the public feed requests.",
          "The app stores feed preferences and cached public listing data in app storage. You can reset those copies through Android's app-storage controls. Any device backup or restore settings are managed by Android separately.",
          "The Android app contains no advertising SDK or remote analytics SDK and does not embed the Freehub website. The website advertising, optional sign-in and referral features described elsewhere in this policy are not included in this Android version.",
          "Official entry, provider, privacy and contact links open outside the app. If you continue to a website, create a provider account, enter a promotion, buy a product or contact Freehub, the destination's own privacy practices apply. Freehub receives a message only if you choose to send it.",
        ],
      },
      {
        heading: "Android app network requests and hosting",
        paragraphs: [
          "To load public feeds and listing images, the app makes HTTPS requests. Freehub content is served through GitHub Pages and Cloudflare. These hosting services receive connection information such as your IP address, requested file, request time and technical request information to deliver and protect the service.",
          "This hosting and network processing is separate from advertising or a user profile in the app. Provider retention and privacy practices are described in the linked policies; this notice does not promise a fixed deletion period for their network or security records.",
          "For privacy questions, or to request access to or deletion of information you have sent to Freehub, contact hello@freehub.co.za. Do not send passwords, identity documents, banking details or competition entries with your request.",
        ],
        sources: [
          { label: "GitHub privacy statement", href: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" },
          { label: "Cloudflare privacy policy", href: "https://www.cloudflare.com/privacypolicy/" },
        ],
      },
      {
        heading: "Information Freehub may process",
        paragraphs: [
          "Freehub may use analytics tools to understand page views, clicks, device types and broad usage patterns. This helps us improve pages and find broken journeys.",
          "If you contact Freehub or submit a competition for review, we receive the information you choose to send, such as your name, business contact email, message, competition details and any page URLs included.",
        ],
      },
      {
        heading: "Competition submissions from companies",
        paragraphs: [
          "Companies, brands, agencies and promoters may submit public competition details for Freehub review. Freehub may store the submitted business contact details, official URLs, terms URLs, prize details, entry requirements, notes, review status and timestamps needed to assess the listing.",
          "Submission information is used to review whether a competition can be listed, to prevent abuse and to keep an internal record of review decisions. Freehub does not collect consumer entries for promoter competitions. The competition email button opens your email app; Freehub receives the information only when you choose Send.",
        ],
      },
      {
        heading: "Offer tips, reports and feedback",
        paragraphs: [
          "Coupon and deal submission forms prepare an email on your device. Freehub receives the information only if you choose to send that email, together with the return address supplied by your email provider. Offer tips and problem reports are reviewed manually and never publish or change a listing automatically.",
          "The worked or changed buttons on offer pages may store your selection in your browser and send a limited analytics event containing the Freehub offer ID, offer type and selected result. Freehub does not send coupon codes, report text or contact details in that analytics event.",
          "Do not include passwords, card details, identity documents, private account information or customer records in an offer submission or report.",
        ],
      },
      {
        heading: "Campaign concerns and information reviews",
        paragraphs: [
          "If you email a suspicious-claim report or campaign review request, Freehub receives your email address and the message, public URLs and attachments you choose to send. Email links open your own mail app; nothing is sent by clicking the link alone. These requests are reviewed manually and do not automatically change or publish a listing.",
          "We use this information to assess public campaign details, respond to the concern and record editorial decisions. Send only what is needed: redact personal details and private codes from screenshots. Do not send identity documents, bank or card details, passwords, OTPs, customer lists, entries or private winner records.",
          "A correction may be published using public campaign facts, without publishing your contact details or private correspondence. You can contact hello@freehub.co.za about information you have sent or to request its deletion. Do not use Freehub email to submit documents for a prize claim; use the independently verified promoter process.",
        ],
      },
      {
        heading: "Optional Freehub accounts",
        paragraphs: [
          "Freehub may offer optional account features, such as saving a competition, hiding ignored competitions or storing competition alert preferences. You do not need a Freehub account to browse listings, open competition detail pages or click through to official promoter pages.",
          "If you choose to sign in, Freehub may store your account identifier, email address, display name, sign-in provider, saved competition IDs, ignored competition IDs, alert preferences, consent records and basic timestamps needed to run those optional features.",
        ],
      },
      {
        heading: "Sign-in providers",
        paragraphs: [
          "Freehub may support Google, Facebook and email-link sign-in through Firebase Authentication. Email-link sign-in sends a one-time sign-in link to the email address you provide, instead of asking Freehub to store a password.",
          "The provider you choose may process your sign-in under its own terms and privacy policy. Freehub does not add phone or SMS authentication for account sign-in.",
        ],
      },
      {
        heading: "Saved, ignored and alert preferences",
        paragraphs: [
          "Saved competitions help you return to listings you chose to keep. Ignored competition IDs help Freehub hide listings you chose not to see again while signed in. Alert preferences help Freehub remember whether you asked for competition alerts or occasional updates.",
          "The Privacy Policy checkbox is required before using optional account features. The alerts and marketing checkbox is optional and should not be pre-ticked.",
        ],
      },
      {
        heading: "Refer & Win and quick referral links",
        paragraphs: [
          "If you choose to create a Refer & Win quick referral link, Freehub may store the WhatsApp number or email address you provide, a masked version for display, your referral code, any referring code, consent records, landing path, campaign month and timestamps.",
          "Freehub uses this information to create referral links, track referral source, administer the Refer & Win campaign, prevent abuse, contact potential winners and fulfil airtime prizes where applicable. Marketing consent remains optional.",
        ],
      },
      {
        heading: "Competition entries",
        paragraphs: [
          "Freehub does not collect or process entries for the competitions listed on the site. When you click through, the promoter's own privacy policy and terms apply.",
          "Do not send identity numbers, identity documents, banking details, passwords, OTPs, private redemption codes or competition entries to Freehub for a listing correction or campaign review.",
        ],
      },
      {
        heading: "Cookies and analytics",
        paragraphs: [
          "The site may use cookies or similar technologies through analytics and measurement tools. These are used to understand site performance and user journeys.",
          "Freehub uses Mediavine to manage programmatic advertising on eligible pages. Mediavine and its advertising partners may use cookies and similar technologies to deliver and measure advertising. Closed competition archive pages do not load these ads.",
          "Advertising is separate from Freehub's competition listings and does not mean that an advertiser runs, verifies or endorses a listed competition. Consent choices and applicable controls should be presented before advertising cookies are used where the law requires them.",
        ],
      },
      {
        heading: "Google advertising and your choices",
        paragraphs: [
          "Freehub may use Google AdSense. If Google ads are displayed, third-party vendors, including Google, use cookies to serve ads based on your previous visits to Freehub or other websites. Google's advertising cookies allow Google and its partners to personalise ads using those visits.",
          "You can opt out of personalised Google advertising through Google Ads Settings. You can also use WebChoices to opt out of interest-based advertising from participating third-party companies. These choices do not remove all advertising: you may still see ads that are not personalised.",
          "The links below explain Google's advertising technologies, provide advertising choices and identify Mediavine's privacy policy for the advertising service described above.",
        ],
        sources: [
          { label: "Google advertising cookies and technologies", href: "https://policies.google.com/technologies/ads" },
          { label: "Google Ads Settings: manage personalised advertising", href: "https://www.google.com/settings/ads" },
          { label: "WebChoices: opt out for participating advertising companies", href: "https://optout.aboutads.info/" },
          { label: "Mediavine privacy policy", href: "https://www.mediavine.com/privacy-policy/" },
        ],
      },
      {
        heading: "Unsubscribe and preferences",
        paragraphs: [
          "If Freehub sends alerts or marketing emails in future, those messages should include a way to unsubscribe or change preferences.",
          "Freehub may keep limited records needed for security, abuse prevention, consent history, legal compliance or to confirm that a preference change was handled.",
        ],
      },
      {
        heading: "Freehub is not the promoter",
        paragraphs: [
          "Freehub lists public competition information and links users to official promoter pages. The promoter remains responsible for entry forms, eligibility checks, winner selection, prize fulfilment and its own privacy notices.",
        ],
      },
    ],
  },
  {
    slug: "terms-of-use",
    title: "Terms of Use | Freehub",
    description:
      "Read the Freehub terms of use for browsing competition listings, official promoter links, accuracy limits and user responsibility.",
    heading: "Terms of Use",
    intro:
      "These terms explain how to use Freehub as a competition discovery site. By browsing Freehub, you understand that listings are informational and entries happen with the official promoter.",
    sections: [
      {
        heading: "Listings are informational",
        paragraphs: [
          "Freehub aims to present useful competition information, but promoter pages, eligibility rules, entry methods and closing dates can change.",
          "Before entering, check the official promoter page and any terms and conditions linked by the promoter.",
        ],
      },
      {
        heading: "Freehub is not the promoter",
        paragraphs: [
          "Freehub does not run the listed competitions, select winners, verify winner messages, collect entries or manage prize fulfilment.",
          "Questions about entry acceptance, winner selection or prize delivery should be directed to the official promoter.",
        ],
      },
      {
        heading: "Sponsored or affiliate content",
        paragraphs: [
          "Freehub may display third-party advertising and may add clearly labelled sponsored placements or affiliate links. Advertising is separate from competition listings and should not be presented in a way that suggests an advertiser runs, verifies or endorses a listed competition.",
        ],
      },
    ],
  },
  {
    slug: "how-we-verify-competitions",
    title: "How Freehub Checks Competition Listings",
    description:
      "Learn how Freehub reviews competition listings, official sources, dates and entry requirements before publishing.",
    heading: "How We Check Competition Listings",
    intro:
      "Freehub uses a cautious listing process so users can see the source, entry route and basic requirements before they leave the site.",
    sections: [
      {
        heading: "What we check",
        paragraphs: [
          "We look for an official promoter page, a credible brand or retailer source, a closing date, an entry method and enough entry information to help users decide whether to continue.",
          "Listings marked for internal verification should not be published as public competition pages until they are safe to expose.",
        ],
      },
      {
        heading: "What verified means here",
        paragraphs: [
          "A verified listing means Freehub found enough source information to publish the listing. It does not mean Freehub runs the competition or guarantees the prize.",
          "Promoters can update or remove campaigns, so users should still check the official page before entering.",
        ],
      },
    ],
  },
  {
    slug: "how-to-enter-competitions-safely",
    title: "How to Enter Competitions Safely in South Africa",
    description:
      "A practical South African competition safety checklist covering official terms, closing dates, entry costs, till slips, WhatsApp entries and fake winner messages.",
    heading: "How to Enter Competitions Safely",
    intro:
      "Most competition problems start before the entry is submitted: a missed closing time, a wrong product, a fake WhatsApp number or a winner message that asks for money. Use this page as a quick pre-entry check.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-07-07",
    sections: [
      {
        heading: "Do the 60-second source check",
        paragraphs: [
          "Before you enter, open the promoter's own page, app, verified social post, terms PDF or named campaign partner page. You should be able to see who runs the competition, what the prize is, how entries work and when it closes.",
          "Freehub is useful for comparing listings, but it is not the entry form and it is not the promoter. If the official source says something different from a summary, treat the official source as the final word.",
        ],
      },
      {
        heading: "Check the cost before you act",
        paragraphs: [
          "Look for the closing date and, where available, the closing time. Some campaigns close at 23:59, some close during business hours, and some draw from purchases made only inside a specific campaign period.",
          "Then check the entry cost. Free entry is different from purchase required. Purchase required is different from paid entry. USSD, SMS, app sign-in, data, a loyalty card or a receipt upload can all change what the user needs to do.",
        ],
      },
      {
        heading: "Keep proof until the prize is settled",
        paragraphs: [
          "For purchase-required competitions, keep the original till slip, online invoice, product code, app receipt or loyalty-card record. A photo is useful, but some promoters still ask for the original proof.",
          "For WhatsApp, SMS, USSD and form entries, keep confirmation messages or screenshots if the official terms say proof may be needed. Do not throw away packaging or till slips the same day you enter.",
        ],
      },
      {
        heading: "Share less, verify more",
        paragraphs: [
          "An entry form may need a name, contact details, province or proof of purchase. It should not need your banking password, card PIN, one-time PIN, remote-access app code or a photo of unnecessary documents just to enter.",
          "Read consent wording before ticking boxes. If a link came from a comment thread, unknown WhatsApp forward or private message, match it back to the official promoter before typing in personal information.",
        ],
      },
      {
        heading: "Treat surprise winner messages carefully",
        paragraphs: [
          "A fake winner message can use a real brand name and logo. Warning signs include a prize you never entered for, pressure to reply now, requests for release fees, courier fees, banking details, card PINs or one-time PINs.",
          "If you are unsure, do not argue with the message. Check the competition terms for the winner-contact method, then contact the promoter through its official website, app or verified social profile.",
        ],
      },
    ],
    checklistTitle: "Before you enter",
    checklist: [
      "Open the official promoter page, app, verified post or terms PDF.",
      "Check the closing date, closing time, eligibility rules and entry method.",
      "Confirm whether entry is free, purchase required, USSD/SMS linked or paid entry.",
      "Keep till slips, product codes, invoices and entry confirmations where required.",
      "Use only official WhatsApp numbers, USSD codes, forms, apps and payment routes.",
    ],
    avoidTitle: "Stop if you see",
    avoid: [
      "A page or message asks for banking passwords, card PINs or one-time PINs.",
      "A winner message demands release, admin, courier or verification fees.",
      "The WhatsApp number, USSD code or form link cannot be matched to the official promoter.",
      "You are being rushed to pay, send documents or click a link before checking the source.",
    ],
    faq: [
      {
        question: "Is Freehub the promoter of the competitions it lists?",
        answer:
          "No. Freehub is a competition discovery site. Entries, winner selection, prize fulfilment and final terms belong to the official promoter.",
      },
      {
        question: "Should I check the official page if Freehub has already summarised the listing?",
        answer:
          "Yes. Freehub helps users compare competitions, but the promoter's current official page and terms are the source of truth before entering.",
      },
      {
        question: "What proof should I keep after entering?",
        answer:
          "Keep the till slip, invoice, product code, entry confirmation or screenshot named in the official terms until the promoter has finished winner checks.",
      },
      {
        question: "What should I do if a competition message feels suspicious?",
        answer:
          "Do not share sensitive details or pay fees. Check the official terms and contact the promoter through its official website, app or verified social profile.",
      },
    ],
    links: [
      { label: "How to spot a scam competition", href: "/how-to-spot-a-scam-competition/" },
      { label: "Purchase required guide", href: "/purchase-required-competitions-explained/" },
      { label: "Paid entry guide", href: "/paid-entry-competitions-explained/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "All current competitions", href: "/competitions/" },
    ],
  },
  {
    slug: "how-to-spot-a-scam-competition",
    title: "How to Spot a Scam Competition in South Africa | Freehub",
    description:
      "Learn how to check if a South African competition is legitimate, including official-source checks, fake winner messages, payment red flags and safe entry tips.",
    heading: "How to Spot a Scam Competition",
    intro:
      "A scam competition often looks familiar at first glance: a known brand name, a logo, a prize image and a link that feels urgent. The safer move is to slow down and match the claim to an official source.",
    article: true,
    datePublished: "2026-07-07",
    dateModified: "2026-12-08",
    sections: [
      {
        heading: "Pretoria Zoo’s fake 40% ticket sale",
        paragraphs: [
          "On 6 December 2026, the National Zoological Garden warned that a copycat website had copied its branding to advertise a 40% flash sale. The zoo said it was running no such promotion.",
          "For Pretoria Zoo tickets, start at pretoriazoo.org or follow the zoo link from SANBI. If a discount appears in a forwarded message, check the ticket price with the zoo before entering card details.",
        ],
      },
      {
        heading: "Ask: where did this competition come from?",
        paragraphs: [
          "A trustworthy competition should make the promoter easy to identify. Look for the campaign on the brand's official website, app, verified social page, product packaging, receipt, terms PDF or named agency/campaign partner page.",
          "If the only source is a screenshot, comment reply, forwarded WhatsApp message or newly created Facebook page, do not treat it as verified yet. Search for the promoter's official page and compare the link, dates and entry instructions.",
        ],
      },
      {
        heading: "Check WhatsApp and Facebook details",
        paragraphs: [
          "For WhatsApp competitions, the number or click-to-chat link should appear in the promoter's own terms, post, website, pack or receipt. A number pasted into comments is not enough on its own.",
          "For Facebook competitions, inspect the page: when it was created, whether it has normal brand posts, whether it links to the official website, and whether the terms exist outside a private message. Fake pages often push users into inbox conversations quickly.",
        ],
      },
      {
        heading: "Read winner messages like a detective",
        paragraphs: [
          "Check whether you actually entered, whether the message came through the contact method named in the terms, and whether the sender can prove they represent the promoter without asking for unsafe information.",
          "Scam prize claims often ask for a release fee, courier fee, 'SARS clearance', verification payment, banking password, card PIN, one-time PIN or remote-access app. A real prize process should not need those from you.",
        ],
      },
      {
        heading: "Separate entry fees from prize-claim fees",
        paragraphs: [
          "Some competitions are labelled paid entry because the official entry route itself appears to require a ticket or fee. That is different from a message that says you already won but must now pay to release the prize.",
          "Freehub does not process competition payments, sell entries or collect winner fees. If any payment is involved, it should be visible in the official terms before entry, not introduced later by a private message.",
        ],
      },
      {
        heading: "When something feels off",
        paragraphs: [
          "Pause before clicking again. Keep screenshots, copy the URL, and check the official promoter channel separately. Do not use the contact details supplied in the suspicious message as your only verification route.",
          "If you already shared information, stop the conversation, avoid sending money, contact your bank or mobile provider where relevant, and report the fake page or message through the platform and the real brand's support channel.",
        ],
      },
    ],
    checklistTitle: "Scam red flags checklist",
    checklist: [
      "The promoter is hidden, misspelled or only available through a private inbox.",
      "The link comes from a copied comment, unknown WhatsApp message or lookalike Facebook page.",
      "The page has no closing date, terms, entry rules or official website link.",
      "A winner message asks for passwords, card PINs, one-time PINs, remote access or release fees.",
      "The message pressures you to pay or send documents before you can verify the source.",
    ],
    avoidTitle: "Safer checks",
    avoid: [
      "Type the brand's website address yourself or use its verified social profile.",
      "Match the WhatsApp number, USSD code, form link or payment route to official terms.",
      "Check the closing date, draw date and winner-contact method.",
      "Report suspicious Freehub listings through the report page so they can be reviewed.",
    ],
    faq: [
      {
        question: "How do I know if a competition is legitimate?",
        answer:
          "Look for a clear promoter, official source, closing date, entry method, prize details and terms. If those basics are missing, verify the promotion before entering.",
      },
      {
        question: "Can a fake competition use a real brand logo?",
        answer:
          "Yes. Scammers can copy logos, images and names from real brands. Check the official website, app or verified social page rather than trusting the image alone.",
      },
      {
        question: "Should I pay a fee to claim a competition prize?",
        answer:
          "Be very careful. Requests for release, admin, courier or verification fees are common scam warning signs. Verify directly with the official promoter before paying anything.",
      },
      {
        question: "Is a verified badge on social media enough?",
        answer:
          "It helps, but still check the competition terms and official website link. Fake pages can copy real content, and real-looking posts can be shared out of context.",
      },
      {
        question: "What should I do if I receive a suspicious winner message?",
        answer:
          "Do not send sensitive information or payment. Check the competition terms and contact the promoter through its official website, app or verified social profile.",
      },
    ],
    links: [
      { label: "Pretoria Zoo’s official website", href: "https://www.pretoriazoo.org/" },
      { label: "Rekord’s report of the zoo warning", href: "https://www.citizen.co.za/rekord/news-headlines/2026/12/07/scam-alert-fake-pretoria-zoo-website-offers-40-off-tickets/" },
      { label: "Legit competitions guide", href: "/legit-competitions-south-africa/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Purchase required guide", href: "/purchase-required-competitions-explained/" },
      { label: "Paid entry guide", href: "/paid-entry-competitions-explained/" },
      { label: "All current competitions", href: "/competitions/" },
    ],
  },
  {
    slug: "legit-competitions-south-africa",
    title: "Legit Competitions in South Africa | Safety Guide",
    description:
      "A practical guide to spotting legitimate South African competitions and understanding Freehub's role as a listing site.",
    heading: "Legit Competitions in South Africa",
    intro:
      "A legitimate competition should make it possible to identify the promoter, entry method, prize, closing date and important conditions before you enter.",
    sections: [
      {
        heading: "What to look for",
        paragraphs: [
          "Look for a recognisable promoter, a clear source page, understandable entry rules, a closing date and transparent cost information.",
          "Purchase-required competitions should explain the qualifying product, spend, receipt or loyalty-card requirement. Paid-entry competitions should make the ticket cost clear.",
        ],
      },
      {
        heading: "Freehub's role",
        paragraphs: [
          "Freehub helps users discover and compare competitions, but the promoter remains responsible for the competition, entry process, winner selection and prize fulfilment.",
        ],
      },
    ],
  },
  {
    slug: "competition-closing-date-checklist",
    title: "Competition Closing Date Checklist South Africa | Freehub",
    description:
      "Use this checklist to confirm South African competition closing dates, times, eligibility, costs and official source links before entering.",
    heading: "Competition Closing Date Checklist",
    intro:
      "A competition can still be live but close quickly, so it helps to check the deadline details before you spend time entering.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-05-10",
    sections: [
      {
        heading: "Check the closing details",
        paragraphs: [
          "Look for the closing date, closing time and timezone in the promoter's terms. Some campaigns close at midnight, while others close during business hours or after a live event.",
          "If Freehub shows a competition as ending soon, treat it as a prompt to verify the latest deadline on the official source before entering.",
        ],
      },
      {
        heading: "Check eligibility before rushing",
        paragraphs: [
          "Confirm age limits, region limits, account requirements, purchase rules and whether a till slip or proof of purchase is needed.",
          "For car, cash, voucher, holiday and tech prizes, also check winner contact rules so you know how the promoter will reach legitimate winners.",
        ],
      },
      {
        heading: "Use official links only",
        paragraphs: [
          "Do not rely on copied forms, comment threads or screenshots when the deadline is close. Open the official promoter link and follow the current entry instructions there.",
          "Freehub does not accept entries or choose winners; it points users to promoter pages where entries actually happen.",
        ],
      },
    ],
    links: [
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "All current competitions", href: "/competitions/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Report an expired competition", href: "/report-a-competition/" },
    ],
  },
  {
    slug: "competition-entry-cost-labels",
    title: "Competition Entry Cost Labels Explained | Freehub",
    description:
      "Understand Freehub labels such as free entry, purchase required, paid entry, account required, app required and till slip required.",
    heading: "Competition Entry Cost Labels Explained",
    intro:
      "South African competitions use different entry mechanics. These labels help you see the likely cost or action before opening the official promoter page.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-05-10",
    sections: [
      {
        heading: "Free entry, purchase required and paid entry",
        paragraphs: [
          "Free entry means the listing does not show a required product purchase or paid ticket. You may still need internet access, an account or the promoter's entry form.",
          "Purchase required means you may need to buy a qualifying product, meet a minimum spend, swipe a loyalty card or keep proof of purchase. Paid entry means a ticket, raffle entry or similar paid flow appears to be required.",
        ],
      },
      {
        heading: "Account, app and till slip requirements",
        paragraphs: [
          "Account required means the promoter may ask you to sign in or use a loyalty, retailer or platform account before entry.",
          "App required means the promoter routes entries through its official app. Till slip required means you should keep your receipt because it may be needed for entry, validation or claiming a prize.",
        ],
      },
      {
        heading: "Always check the promoter terms",
        paragraphs: [
          "Cost labels are a browsing aid, not a replacement for the promoter's terms. Confirm the latest entry cost, qualifying products, closing date and eligibility rules on the official source.",
          "Freehub does not process payments, sell tickets or collect competition entries.",
        ],
      },
    ],
    links: [
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Paid entry competitions", href: "/paid-entry-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
    ],
  },
  {
    slug: "till-slip-competitions-south-africa",
    title: "Till Slip Competitions South Africa | Freehub",
    description:
      "Learn how till slip competitions work in South Africa, what proof of purchase to keep, and which current listings may require receipts.",
    heading: "Till Slip Competitions in South Africa",
    intro:
      "Many South African retail competitions need a till slip, invoice or receipt before your entry can be accepted or verified.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-05-10",
    sections: [
      {
        heading: "How till slip competitions work",
        paragraphs: [
          "A till slip competition usually asks you to buy a qualifying product or spend a minimum amount at a participating store.",
          "The receipt may contain a reference number, prove that you bought the right product, or confirm that your loyalty card was used before the closing date.",
        ],
      },
      {
        heading: "What to keep",
        paragraphs: [
          "Keep the original till slip, online invoice or app receipt until winners are announced and prizes are awarded.",
          "Check the promoter's terms for product names, pack sizes, participating retailers, minimum spend and whether a copy or photo of the slip is acceptable.",
        ],
      },
      {
        heading: "Before you enter",
        paragraphs: [
          "Make sure the receipt date falls inside the competition period and that the official entry route belongs to the promoter.",
          "Freehub does not collect receipts or validate entries. Always submit proof of purchase only through the official promoter process.",
        ],
      },
    ],
    links: [
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Entry cost labels explained", href: "/competition-entry-cost-labels/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
  },
  {
    slug: "whatsapp-competitions-south-africa",
    title: "WhatsApp Competitions South Africa | Freehub",
    description:
      "Understand WhatsApp competition entries in South Africa, including official numbers, prompts, costs, privacy checks and safe entry habits.",
    heading: "WhatsApp Competitions in South Africa",
    intro:
      "WhatsApp competitions can be quick to enter, but it is important to use the official promoter number and check the full terms first.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-05-10",
    sections: [
      {
        heading: "Use the official number",
        paragraphs: [
          "Only message the WhatsApp number shown on the promoter's official website, pack, receipt, verified social post or terms page.",
          "Avoid numbers copied into comment threads unless you can match them back to the official promoter source.",
        ],
      },
      {
        heading: "Watch the prompts",
        paragraphs: [
          "The promoter may ask for a keyword, product code, till slip reference, name, phone number or consent to terms.",
          "Read each prompt before sending personal information, and stop if the flow asks for banking passwords, card PINs or remote access apps.",
        ],
      },
      {
        heading: "Costs and privacy",
        paragraphs: [
          "WhatsApp entry may use data, require an account or depend on a purchase-linked code. Check the cost label and promoter privacy terms.",
          "Freehub links to promoter sources but does not operate any WhatsApp competition entry line.",
        ],
      },
    ],
    links: [
      { label: "Follow FreeHub’s free WhatsApp channel", href: "/whatsapp-channel/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Report a suspicious listing", href: "/report-a-competition/" },
    ],
  },
  {
    slug: "app-competitions-south-africa",
    title: "App Competitions South Africa | Freehub",
    description:
      "Learn how app competitions work in South Africa, including official app checks, account requirements, purchase rules and safer entry tips.",
    heading: "App Competitions in South Africa",
    intro:
      "Some competitions require an official retailer, bank, telecom or promoter app before you can enter.",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-05-10",
    sections: [
      {
        heading: "Confirm the official app",
        paragraphs: [
          "Install apps from the Apple App Store, Google Play Store or a link from the promoter's official website.",
          "Do not install APK files or unofficial app links sent by unknown accounts pretending to be competition promoters.",
        ],
      },
      {
        heading: "Check the entry requirement",
        paragraphs: [
          "App competitions may require an account, loyalty profile, purchase, recharge, payment, scan, opt-in or in-app form.",
          "Read the terms before entering so you know whether the competition is free entry, purchase required or linked to a paid action.",
        ],
      },
      {
        heading: "Keep your account safe",
        paragraphs: [
          "Never share one-time PINs, app passwords, card PINs or remote access permissions with anyone claiming you have won.",
          "If a winner message arrives, verify it through the app or the promoter's official support channel.",
        ],
      },
    ],
    links: [
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Entry cost labels explained", href: "/competition-entry-cost-labels/" },
      { label: "Fake winner message guide", href: "/fake-competition-winner-messages/" },
      { label: "Tech competitions", href: "/category/tech/" },
    ],
  },
  {
    slug: "fake-competition-winner-messages",
    title: "Is Your Competition Win Real? South Africa Safety Guide | Freehub",
    description:
      "Check a prize call, SMS, WhatsApp or email safely: questions to ask, official verification steps, scam warning signs and what to do if you already acted.",
    heading: "Someone Says You've Won: How to Check Safely",
    intro:
      "Pause before paying, sharing information or following instructions. Check the campaign and the person contacting you through the promoter's independently found official channels.",
    actions: [
      { label: "Check a prize claim", href: "#verify-a-win", className: "btn--primary" },
      { label: "Already shared details or paid?", href: "#already-acted", className: "btn--secondary" },
    ],
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-09-25",
    sections: [
      {
        id: "already-acted",
        heading: "If you have already shared details or paid",
        paragraphs: [
          "Contact your bank immediately if you disclosed banking credentials, shared an OTP, approved an unexpected request or sent money. Use the number on your bank card or its independently opened official website or app. Explain exactly what happened and ask what must be blocked or secured. Do not wait for a Freehub email reply; recovery of money is not guaranteed.",
          "If you installed remote-access software or shared your screen, stop the session and contact your bank from another trusted device. Tell the bank about the access before using the affected device for banking again. Secure affected accounts with help from their official providers.",
          "Keep the original messages, transaction references and call details privately for your bank and, where fraud has occurred, the police. Report the impersonation to the genuine brand and the messaging platform. If your mobile signal unexpectedly disappears or you receive an unexplained SIM-swap alert, contact your network and bank urgently.",
        ],
        sources: [{ label: "SABRIC: banking fraud and account safety", href: "https://www.sabric.co.za/how-to-stay-safe/" }],
      },
      {
        id: "verify-a-win",
        heading: "Five steps to check a prize claim",
        paragraphs: [
          "1. Pause. Do not pay, buy vouchers, share codes, approve transactions or let the caller guide you through your banking app to activate a prize.",
          "2. Note the claimed campaign name, promoter, agency, prize and claim deadline. You do not need to answer personal security questions to write down their claim.",
          "3. End the conversation. Open the promoter's official website or app independently. Do not use the caller's callback number, message link or QR code as your only route to verification.",
          "4. Find the campaign terms and contact the promoter through that independently found channel. Ask it to confirm both the campaign and the agency or person contacting you. A real campaign can still be impersonated.",
          "5. Only follow claim instructions after independent confirmation. Check the exact documents needed, the submission channel and the published deadline. If anything conflicts or remains unclear, pause and ask the promoter to resolve it.",
        ],
      },
      {
        heading: "Questions to ask before you claim",
        paragraphs: [
          "Which competition and draw is this, and where are the official terms? Check that the campaign, prize and dates match the published information.",
          "Which company or agency do you represent? Ask the promoter, through its own official contact route, whether that agency is authorised for this campaign.",
          "How did my entry qualify? Compare the explanation with the entry method, purchase, loyalty or account requirements. Do not volunteer account security information to help a caller construct an answer.",
          "What information do you need, why do you need it and where should it be submitted? Have the independently contacted promoter confirm the requirement and secure channel before sending documents.",
          "What is the deadline, and where is it stated? Verify promptly so that a genuine claim deadline is not missed, without letting pressure replace your checks.",
          "Convincing answers are not proof: scammers can read real campaign terms. These questions gather details for your independent check; they are not a test that authenticates a caller.",
        ],
      },
      {
        heading: "Warning signs across calls, SMS, WhatsApp and social media",
        paragraphs: [
          "Stop if claiming a prize involves a payment, donation, voucher purchase, cash-send transaction, unexplained top-up or an activation, release, insurance or delivery fee. A qualifying purchase made to enter a competition is different from a new payment demanded by someone claiming you have won.",
          "Do not disclose banking passwords, card PINs, OTPs, cash-send PINs or private redemption codes to a caller. Do not approve an unexpected payment or give remote access to your device. Saying 'we will not ask for your PIN' does not make other instructions safe.",
          "Copied logos, a reference number, a familiar-looking sender, a private number or a professional voice cannot settle whether a claim is genuine. Pressure to act immediately or refusal to let you verify independently should make you stop.",
        ],
        sources: [{ label: "Capitec: competition and giveaway scam warning signs", href: "https://www.capitecbank.co.za/fraud-centre/avoid-these-common-scams/" }],
      },
      {
        heading: "What a genuine winner process may involve",
        paragraphs: [
          "A telephone call or a claim deadline is not automatically fraudulent. Genuine campaigns can contact provisional winners by phone and require eligibility or identity checks. The published terms and independently contacted promoter should explain the process.",
          "Do not assume an unfamiliar campaign is genuine just because you are a customer. Equally, not remembering a separate entry form is a reason to check how entry worked, rather than proof of fraud.",
          "For a cash prize, a verified promoter may need payment details; that is different from access to your account. Ask it to confirm the minimum information and secure submission method. Never give the caller your banking login, PIN or OTP. Freehub does not need your identity documents or banking details to review a listing.",
          "A code you enter yourself in an independently verified official claim process is different from a caller asking you to read out an OTP or approve a banking request. If you do not understand what a code or approval authorises, stop and check with the relevant provider.",
        ],
        sources: [{ label: "Example: Vodacom rewards terms include telephone contact and winner checks", href: "https://www.vodacom.co.za/vodacom/terms/vodacom-rewards-programme" }],
      },
      {
        heading: "A safe response to an unexpected prize call",
        paragraphs: [
          "You can say: 'Please tell me the campaign name and the company or agency you represent. I will contact the promoter through its official website to verify the claim before sharing information or taking any action.'",
          "You do not need to stay on the call or argue. A text message, reference number or follow-up email supplied by the same caller is still part of the claim, not independent confirmation.",
        ],
      },
      {
        heading: "Ask Freehub to review campaign information",
        paragraphs: [
          "Email hello@freehub.co.za with the claimed brand and campaign, the Freehub page if there is one, any public official source and a short description of the concern. You may include a redacted screenshot. Remove names, phone numbers, addresses, account details, identity numbers and all private codes first; keep the original privately.",
          "Freehub can review public sources, flag unclear or conflicting terms and correct, hold or remove a listing. We cannot authenticate an individual caller, confirm that you personally won, recover money or resolve a promoter dispute. A listing on Freehub does not authenticate a message using that campaign's name.",
          "Reviews are manual, with no guaranteed response time. For money or account access at risk, contact your bank or provider immediately. Do not send Freehub identity documents, banking details, passwords, OTPs or private redemption codes.",
        ],
      },
      {
        heading: "For companies: make genuine wins easier to verify",
        paragraphs: [
          "Publish the campaign terms, promoter and authorised agency, winner-contact method, claim deadline, required documents and an independent verification contact on your official website. Give support staff a way to route winner enquiries to the right team.",
          "Invite provisional winners to verify through that public route before sharing documents. Explain why each document is needed and provide an appropriate secure submission method. Make any claim deadline clear and allow a practical opportunity to verify.",
          "Companies and agencies can email hello@freehub.co.za with the subject 'Campaign information review', official URLs, business contact details and the published winner-contact process. We can check public information for clarity and consistency and flag gaps. An email alone does not establish authenticity; unresolved contradictions need clarification and corrected public information.",
          "An editorial review is not legal certification, a guarantee of prize delivery or approval of individual winner messages. Please do not send customer lists, entries, winner details or identity documents.",
        ],
        sources: [{ label: "ASA/CAP: clear winner notification and deadlines (UK best-practice reference, not South African law)", href: "https://www.asa.org.uk/advice-online/promotional-marketing-prize-winners.html" }],
      },
      {
        heading: "Sources and review date",
        paragraphs: [
          "Reviewed 25 September 2026 using the official guidance linked above. The guidance applies across brands. Brand examples illustrate published processes and warnings; they do not confirm any individual report or winner claim.",
        ],
        sources: [{ label: "Vodacom: official warnings about prize and promotion scams", href: "https://www.vodacom.co.za/vodacom/help/fraud-scams-and-hoaxes" }],
      },
    ],
    links: [
      { label: "Report a competition", href: "/report-a-competition/" },
      { label: "Email a campaign concern", href: "mailto:hello@freehub.co.za?subject=Suspicious%20competition%20claim" },
      { label: "Company campaign review", href: "/submit-a-competition/" },
      { label: "Privacy policy", href: "/privacy-policy/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Legit competitions guide", href: "/legit-competitions-south-africa/" },
      { label: "All competitions", href: "/competitions/" },
    ],
  },
  {
    slug: "purchase-required-competitions-explained",
    title: "Purchase Required Competitions Explained | South Africa | Freehub",
    description:
      "Understand purchase-required competitions in South Africa, including qualifying products, till slips, loyalty cards, receipt uploads and official terms checks.",
    heading: "Purchase Required Competitions Explained",
    intro:
      "A purchase-required competition can be legitimate and still cost you money. The key question is simple: would you buy the product anyway if there were no prize?",
    article: true,
    datePublished: "2026-05-10",
    dateModified: "2026-07-07",
    sections: [
      {
        heading: "What the label really means",
        paragraphs: [
          "Purchase required means the route to entry starts with a shopping action. It might be a specific product, a minimum basket spend, a recharge, a loyalty-card swipe, an app opt-in, a QR scan or a receipt upload.",
          "There may be no separate ticket fee, but the purchase is still a cost. Freehub labels these separately so they do not get mixed into no-purchase or free-entry pages.",
        ],
      },
      {
        heading: "Check the product before you buy",
        paragraphs: [
          "The small details matter: product name, pack size, flavour, barcode, sticker, participating store, online-only wording, minimum spend, purchase dates and excluded products.",
          "Do the check before you pay. Buying the wrong size, missing the campaign dates or forgetting to swipe a required loyalty card can make an entry invalid even if the prize advert looked clear.",
        ],
      },
      {
        heading: "Receipts are part of the entry",
        paragraphs: [
          "For many retail competitions, the till slip is not paperwork; it is proof that the entry qualifies. Keep the original until the promoter finishes winner checks, even if you upload a photo.",
          "If entry happens after purchase through WhatsApp, SMS, USSD, a website form, an app or a QR code, use only the number or link in the official terms. Check whether data, SMS or USSD charges apply.",
        ],
      },
      {
        heading: "How Freehub handles these listings",
        paragraphs: [
          "Freehub uses purchase-required labels, cost notes and requirement summaries to help users compare competitions before opening the official page.",
          "Those labels are a browsing aid. The official terms still decide whether your product, receipt, purchase date, store and entry method qualify.",
        ],
      },
    ],
    checklistTitle: "Before buying to enter",
    checklist: [
      "Confirm the exact product, pack size, barcode, sticker or minimum spend.",
      "Check whether a loyalty card, app opt-in, payment method or receipt upload is required.",
      "Keep the original till slip, invoice, app receipt, product code or packaging.",
      "Make sure the purchase date falls inside the campaign period.",
      "Use only the official WhatsApp number, USSD code, SMS line, app or upload form.",
    ],
    avoidTitle: "What to avoid",
    avoid: [
      "Buying a product only because of the prize before checking the terms.",
      "Assuming a similar product, size or flavour will qualify.",
      "Throwing away proof of purchase before winners are verified.",
      "Uploading receipts through unofficial links, copied forms or comment-thread instructions.",
    ],
    faq: [
      {
        question: "Is a purchase-required competition free to enter?",
        answer:
          "No. There may be no separate ticket fee, but you still need a qualifying purchase or shopping action before entry.",
      },
      {
        question: "Why should I keep my till slip?",
        answer:
          "Promoters often use receipts, invoices or app records to confirm that the winner made the qualifying purchase during the campaign period.",
      },
      {
        question: "Can I enter if I bought the wrong product?",
        answer:
          "Usually not. Check the official terms for exact qualifying products, pack sizes, stores and purchase dates before entering.",
      },
      {
        question: "Is a loyalty-card competition purchase required?",
        answer:
          "Often yes if you must buy something and swipe or link a loyalty card for the entry to count. Check whether opt-in is required before payment.",
      },
    ],
    links: [
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "How to spot a scam competition", href: "/how-to-spot-a-scam-competition/" },
    ],
  },
  {
    slug: "paid-entry-competitions-explained",
    title: "Paid Entry Competitions Explained | South Africa | Freehub",
    description:
      "Understand how paid-entry competitions work in South Africa, what to check before paying, and how they differ from free-entry and purchase-required competitions.",
    heading: "Paid Entry Competitions Explained",
    intro:
      "Paid-entry competitions need extra caution because the cost is part of the entry itself. This guide is here to help users recognise the category, not to encourage payment.",
    article: true,
    datePublished: "2026-07-07",
    dateModified: "2026-07-07",
    sections: [
      {
        heading: "Know which type of cost you are seeing",
        paragraphs: [
          "Free entry means no required purchase or paid ticket, although normal data or account requirements may still apply. Purchase required means a qualifying shopping action comes first.",
          "Paid entry means the entry route itself appears to require a fee, ticket or similar paid participation. Freehub labels this clearly so users do not confuse it with a free draw.",
        ],
      },
      {
        heading: "Check before paying anything",
        paragraphs: [
          "Before paying, identify the promoter, entry price, payment destination, closing date, draw date, winner-selection method, refund wording and contact details.",
          "Use only official promoter pages or official ticketing/payment routes. Do not pay from a private message, copied banking details or a comment-thread instruction that cannot be matched to the terms.",
        ],
      },
      {
        heading: "Do not confuse paid entry with prize-claim fees",
        paragraphs: [
          "A paid-entry cost should be visible before you enter. A later message claiming you won and must now pay a release, courier, admin or verification fee is a different thing and should be treated as a red flag.",
          "If a prize claim asks for payment after the fact, stop and verify through the promoter's official support channel. Do not use only the phone number or link supplied in the message.",
        ],
      },
      {
        heading: "When to walk away",
        paragraphs: [
          "Walk away if the promoter is unclear, the terms are missing, the payment destination does not match the official source, or the page uses pressure instead of clear rules.",
          "If you prefer not to pay, use Freehub's free-entry hub. It is better to skip a doubtful paid entry than to chase a prize through a payment route you cannot verify.",
        ],
      },
    ],
    checklistTitle: "Before paying to enter",
    checklist: [
      "Identify the promoter, entry price, payment destination and official terms.",
      "Check the closing date, draw date, entry limits and eligibility rules.",
      "Use only the official promoter or official ticketing/payment route.",
      "Look for refund, cancellation or substitution wording before paying.",
      "Compare free-entry alternatives before deciding whether payment is worth it.",
    ],
    avoidTitle: "Do not pay if",
    avoid: [
      "The promoter, terms, payment destination or draw date is missing.",
      "The payment route appears only in a private message or copied comment.",
      "A winner message asks for release, courier, admin or verification fees.",
      "You feel rushed to pay before you can verify the competition.",
    ],
    faq: [
      {
        question: "Does Freehub recommend paid-entry competitions?",
        answer:
          "No. Freehub labels paid-entry competitions so users can identify the cost and check the official terms carefully before deciding what to do.",
      },
      {
        question: "What is the difference between paid entry and purchase required?",
        answer:
          "Purchase required means a qualifying shopping action is needed. Paid entry means the entry itself appears to require a fee, ticket or similar paid participation route.",
      },
      {
        question: "What should I check before paying for an entry?",
        answer:
          "Check the official promoter, terms, entry price, payment destination, closing date, draw date, eligibility rules and winner contact process.",
      },
      {
        question: "Are free-entry competitions safer than paid-entry competitions?",
        answer:
          "They usually carry less direct financial risk because you are not paying to enter, but you should still check the official source, privacy wording and winner-contact rules.",
      },
    ],
    links: [
      { label: "Paid entry competitions", href: "/paid-entry-competitions/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Purchase required guide", href: "/purchase-required-competitions-explained/" },
      { label: "How to spot a scam competition", href: "/how-to-spot-a-scam-competition/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
  },
  {
    slug: "south-african-lottery",
    title: "South African Lottery Guide 2026 | Official Results & Safety",
    description:
      "Use the official South African National Lottery results, understand the current Sizekhaya operator, and check age, cost, scam and responsible-play basics.",
    heading: "South African National Lottery: Official Links and Safety Guide",
    intro:
      "Freehub does not sell lottery tickets, publish live winning numbers or promise better odds. This guide points South Africans to the current official operator and results while keeping paid play, age limits and scam checks clear.",
    eyebrow: "Official-source lottery guide",
    heroClassName: "hero--utility hero--trust",
    article: true,
    adsAllowed: false,
    datePublished: "2026-08-28",
    dateModified: "2026-08-28",
    actions: [
      { label: "Official Lottery Results", href: "https://www.nationallottery.co.za/results", className: "btn--primary" },
      { label: "Paid-entry Safety Guide", href: "/paid-entry-competitions-explained/", className: "btn--secondary" },
    ],
    trustItems: ["18+ only", "No affiliate link", "Use official results"],
    sections: [
      {
        heading: "Who operates the National Lottery now?",
        paragraphs: [
          "Sizekhaya Holdings became South Africa's fourth National Lottery and Sports Pools operator on 1 June 2026. The National Lotteries Commission regulates the National Lottery and also oversees registered society lotteries.",
          "Older Ithuba pages, manuals and search results can still appear online. Check the current National Lottery website and Sizekhaya before relying on an old operator page, draw rule or retailer document.",
        ],
      },
      {
        heading: "Where to check official results",
        paragraphs: [
          "Use the results section on nationallottery.co.za or the current official National Lottery app. Freehub deliberately does not copy live numbers, jackpots or draw countdowns because stale results can cause expensive mistakes.",
          "Keep the original ticket or the ticket record in the official app or bank channel. The operator's official system and game rules remain the source of truth for validation and prize claims.",
        ],
      },
      {
        heading: "Lottery tickets are paid gambling, not free competitions",
        paragraphs: [
          "National Lottery games require a paid wager and are restricted to players aged 18 or older. Buying more tickets increases spending and does not create a guaranteed return or reliable income strategy.",
          "Decide on a firm entertainment budget before playing, never borrow to buy tickets, and stop if play is affecting bills, savings, relationships or wellbeing. Use the official player-protection and support resources when you need help.",
        ],
      },
      {
        heading: "No verified public affiliate programme",
        paragraphs: [
          "As of 28 August 2026, Freehub could not verify a public affiliate or publisher-referral programme on the current Sizekhaya or National Lottery websites. The current retailer portal is for registered retail businesses managing lottery terminals and sites; it is not presented as a normal content-publisher affiliate programme.",
          "Freehub therefore does not use an affiliate link on this page. If the operator launches a documented public partner programme later, it should be reviewed for licence, advertising, age-gating, disclosure and responsible-gambling requirements before any commercial link is added.",
        ],
      },
      {
        heading: "National Lottery versus charity raffles",
        paragraphs: [
          "The National Lottery is different from a charity raffle or society lottery. South African non-profit organisations may run society lotteries, but the National Lotteries Commission says the society and lottery scheme must be registered before tickets are offered for sale.",
          "For a paid charity raffle, look for the organiser, ticket price, NLC reference, closing and draw dates, prize details and official payment route. A charity name by itself is not enough evidence that a raffle is approved or current.",
        ],
      },
      {
        heading: "Avoid fake lottery winner messages",
        paragraphs: [
          "A genuine result does not make an unsolicited message safe. Do not pay a release fee, courier fee, tax clearance fee or verification charge to a person who contacts you on WhatsApp, SMS, email or social media.",
          "Do not share a card PIN, banking password, one-time PIN or remote-access code. Verify any claim through the official operator contact route you found independently, not the number or link inside the winner message.",
        ],
      },
    ],
    checklistTitle: "Before playing or checking a ticket",
    checklist: [
      "Confirm you are using nationallottery.co.za, the current official app, an authorised bank channel or a participating retailer.",
      "Check the game rules, ticket price, sales cut-off and draw date before paying.",
      "Set a spending limit that does not touch bills, debt repayments or savings.",
      "Keep the original or official digital ticket until the result and claim are settled.",
      "Verify prize claims through an independently found official contact route.",
    ],
    avoidTitle: "Lottery red flags",
    avoid: [
      "Guaranteed-win systems, number predictions or claims that a payment improves the draw odds.",
      "Winner messages for a draw you did not enter.",
      "Requests for release, courier, tax or verification fees before a prize is paid.",
      "Old Ithuba pages presented as the current operator without checking the 2026 transition.",
      "A charity raffle that cannot show its organiser, ticket rules, draw date or regulatory basis.",
    ],
    faq: [
      {
        question: "Who runs the South African National Lottery in 2026?",
        answer:
          "Sizekhaya Holdings became the fourth National Lottery and Sports Pools operator on 1 June 2026. The National Lotteries Commission is the regulator.",
      },
      {
        question: "Where should I check South African lottery results?",
        answer:
          "Use the current official National Lottery results page, official app or an authorised ticket channel. Freehub does not republish live numbers or jackpots.",
      },
      {
        question: "Does the South African National Lottery have an affiliate programme?",
        answer:
          "Freehub could not verify a public publisher-affiliate programme as of 28 August 2026. The retailer portal appears to be for registered lottery retail operations, not ordinary referral links.",
      },
      {
        question: "Is a charity raffle the same as the National Lottery?",
        answer:
          "No. A society lottery is a separate fundraising lottery run for a qualifying non-profit purpose and is subject to National Lotteries Commission registration requirements.",
      },
      {
        question: "Can someone under 18 buy a National Lottery ticket?",
        answer:
          "No. The current official National Lottery website states that players must be 18 or older.",
      },
    ],
    links: [
      { label: "Official National Lottery results", href: "https://www.nationallottery.co.za/results" },
      { label: "Current operator: Sizekhaya", href: "https://sizekhaya.co.za/" },
      { label: "NLC society lottery guidance", href: "https://www.nlcsa.org.za/society-lotteries/" },
      { label: "Paid-entry competitions", href: "/paid-entry-competitions/" },
      { label: "Paid-entry safety guide", href: "/paid-entry-competitions-explained/" },
      { label: "SA Guide-Dogs raffle", href: "/competition/sa-guide-dogs-suzuki-across-car-raffle-2026/" },
      { label: "Fake winner message guide", href: "/fake-competition-winner-messages/" },
    ],
  },
  {
    slug: "free-stuff-south-africa",
    title: "Where to Find Free Stuff in South Africa | Legit Freebies",
    description:
      "Find legit free stuff in South Africa through official sources, including free samples, competitions, courses, credit reports and clearly explained sign-up costs.",
    heading: "Where to Find Free Stuff in South Africa",
    intro:
      "Wondering where to find free stuff in South Africa without getting trapped by fake vouchers or hidden costs? Use this guide to compare official-source free competitions, cautious sample routes, learning resources, reading options and credit-report checks before you sign up.",
    article: true,
    datePublished: "2026-05-27",
    dateModified: "2026-11-02",
    resourceCategories: [
      "online-courses",
      ...(FREE_RESOURCES.some((resource) => resource.category === "school-resources") ? ["school-resources"] : []),
      "childrens-books",
      "credit-report",
      "samples",
      "rewards",
      "family-support",
      "consumer-support",
      ...(FREE_RESOURCES.some(resource => resource.category === "entertainment") ? ["entertainment"] : []),
    ],
    resourceTitle: "Best free options right now",
    resourceIntro:
      "Start with resources that have clear ownership, official websites and a realistic explanation of what is actually free.",
    sections: [
      {
        heading: "Quick answer: where to find free stuff",
        paragraphs: [
          "The safest places to find free stuff in South Africa are official websites that explain exactly what is free and what may still cost money. Start with free-entry competitions, public learning platforms, open reading resources, free credit-report tools and carefully checked sample offers.",
          "If you mainly want current prize draws, start with Competitions South Africa on the homepage for broader discovery. If you want product-led offers, compare where to get free samples, free voucher giveaways and free credit report routes before sharing any personal details.",
        ],
      },
      {
        heading: "What counts as useful free stuff?",
        paragraphs: [
          "The best free resources solve a real consumer problem without hiding the cost. Good examples include free-entry competitions, public learning platforms, open children's book libraries, free credit-report tools and product-testing programmes that explain the exchange clearly.",
          "A page is only useful if it tells users what is free, what still costs money, who runs the offer, who it suits and what to check before sharing personal details.",
        ],
      },
      {
        heading: "Choose something useful for your day",
        paragraphs: [
          "For learning, explore online courses or children's stories. For a household task, check consumer support and credit-report routes. Sample and reward programmes have their own eligibility and availability conditions.",
          "Use the Best for, Requirements and Check first notes below to choose a resource that fits. Read the official organisation's current conditions before registering or sharing personal details.",
        ],
      },
      {
        heading: "Quick safety test before you sign up",
        paragraphs: [
          "Before using any freebie, check the official organisation, current terms, eligibility, privacy wording and any cost that may still apply, such as data, delivery, purchase with order, app sign-up or account verification.",
          "Avoid pages that promise free grocery vouchers, instant cash releases or sample boxes while hiding the promoter, asking for card details, or redirecting through unrelated survey domains.",
        ],
      },
    ],
    checklistTitle: "Before you sign up",
    checklist: [
      "Open the official website directly before entering personal details.",
      "Check whether the offer is free forever, a free trial, free with purchase, or free only if you are selected.",
      "Look for South African eligibility, closing dates, stock limits and age restrictions.",
      "Keep normal costs in mind: mobile data, delivery, printing, travel or a qualifying purchase may still apply.",
    ],
    avoidTitle: "What to avoid",
    avoid: [
      "Card PINs, banking passwords or remote-access apps.",
      "Fake voucher pages that say every visitor has already won.",
      "Sample offers that force unrelated survey walls before showing the promoter.",
      "Credit repair promises that ask for upfront fees to remove accurate information.",
    ],
    faq: [
      {
        question: "Where can I find legit free stuff in South Africa?",
        answer:
          "Start with official brand, learning, literacy and credit-bureau websites, then use Freehub for free-entry competitions and safety checks before you click through.",
      },
      {
        question: "What counts as free stuff and not just a competition?",
        answer:
          "Free stuff can include no-purchase competitions, public courses, reading libraries, free credit-report access and some sample programmes. If a page requires a purchase, delivery fee, paid ticket or selected testing panel, it should say so clearly.",
      },
      {
        question: "Is free stuff really free?",
        answer:
          "Sometimes. Some resources are fully free, while others may require data, an account, a purchase, delivery, age verification or selection for a product-testing campaign.",
      },
      {
        question: "What is the safest freebie to claim?",
        answer:
          "Free digital resources from established organisations, such as course platforms, reading libraries and credit-bureau tools, are usually lower risk than anonymous voucher or sample pages.",
      },
    ],
    links: [
      ...getReviewedGuides(LIFECYCLE_REFERENCE_DATE_ISO).filter((guide) => !guide.noindex).map((guide) => ({
        label: guide.heading, href: `/${guide.slug}/`,
      })),
      { label: "September 2026 free park entry dates", href: "/free-parks-entry-south-africa-september-2026/" },
      { label: "Competitions South Africa", href: "/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Free voucher giveaways", href: "/category/vouchers/" },
      { label: "Free online courses", href: "/free-online-courses-south-africa/" },
      { label: "Free children's books", href: "/free-childrens-books-south-africa/" },
      { label: "Free credit report South Africa", href: "/free-credit-report-south-africa/" },
      { label: "Where to get free samples", href: "/free-samples-south-africa/" },
      { label: "Fake winner messages", href: "/fake-competition-winner-messages/" },
    ],
  },
  COURSE_GUIDE,
  CS50_GUIDE,
  {
    slug: "free-childrens-books-south-africa",
    title: "Free Children's Books South Africa | Stories & Reading Resources",
    description:
      "Find free children's books and reading resources in South Africa, including Book Dash, Nal'ibali, FunDza, multilingual stories and safe download checks.",
    heading: "Free Children's Books in South Africa",
    intro:
      "A parent- and teacher-friendly guide to free South African reading resources, with official links, language notes and safety checks for downloads.",
    article: true,
    datePublished: "2026-05-27",
    dateModified: "2026-05-27",
    resourceCategories: ["childrens-books"],
    resourceTitle: "Official free reading websites",
    resourceIntro:
      "These resources are strong starting points for children, classrooms, reading clubs and mobile reading.",
    sections: [
      {
        heading: "Best resources for families and teachers",
        paragraphs: [
          "Free children's book searches need practical answers: where to read now, which ages are served, whether stories are available in South African languages and whether downloads are safe.",
          "Book Dash, Nal'ibali and FunDza are useful because they are ongoing literacy platforms, not short-lived coupon pages.",
        ],
      },
      {
        heading: "Language and age fit",
        paragraphs: [
          "Younger children usually need picture books, read-aloud stories and home-language support. Older children and teens may prefer mobile stories, serial fiction and short reads.",
          "A useful guide should help caregivers pick the right source instead of sending everyone to the same generic ebook page.",
        ],
      },
      {
        heading: "Safe download checks",
        paragraphs: [
          "Use established literacy organisations with clear reading or download terms. Avoid download sites that bundle unrelated software, force browser notifications or ask for adult identity documents for basic reading material.",
          "Normal costs may still apply if a family prints books or uses mobile data, so Freehub should describe digital access honestly.",
        ],
      },
    ],
    checklistTitle: "Before downloading books",
    checklist: [
      "Check age range, language and whether the story can be read online before downloading.",
      "Use official literacy platforms or publisher pages.",
      "Avoid downloads that require card details, unknown browser extensions or software installers.",
      "If printing, check paper and ink costs before promising the book is completely free.",
    ],
    avoidTitle: "Reading-resource red flags",
    avoid: [
      "PDF sites with aggressive pop-ups or fake download buttons.",
      "Books uploaded without permission or unclear copyright terms.",
      "Child-facing pages that ask for unnecessary adult identity details.",
      "Apps that hide subscriptions behind a free-book claim.",
    ],
    faq: [
      {
        question: "Where can I download free children's books in South Africa?",
        answer:
          "Start with official literacy platforms such as Book Dash and Nal'ibali, which provide free reading resources and clear access terms.",
      },
      {
        question: "Are free children's books safe to download?",
        answer:
          "They are safer when downloaded from official literacy organisations or publishers. Avoid mirror sites, forced extensions and pages with fake download buttons.",
      },
      {
        question: "Can teachers use free children's books?",
        answer:
          "Often yes, but teachers should check each provider's terms for classroom use, printing and sharing.",
      },
    ],
    links: [
      { label: "Free stuff guide", href: "/free-stuff-south-africa/" },
      { label: "Free online courses", href: "/free-online-courses-south-africa/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Legit competitions guide", href: "/legit-competitions-south-africa/" },
    ],
  },
  {
    slug: "free-credit-report-south-africa",
    title: "Free Credit Report South Africa | Free Credit Score Checks",
    description:
      "Check free credit report South Africa options, free credit score routes, official bureau sources, identity checks and credit repair red flags.",
    heading: "Free Credit Report South Africa",
    intro:
      "Use this guide to compare free credit report South Africa options before you enter identity details. It explains recognised credit-bureau and consumer-platform routes, what a free credit score can and cannot tell you, and the red flags to avoid before applying for credit.",
    article: true,
    datePublished: "2026-05-27",
    dateModified: "2026-06-25",
    resourceCategories: ["credit-report"],
    resourceTitle: "Official free credit report options",
    resourceIntro:
      "Use recognised credit-bureau or authorised consumer platforms, then read how your data and offers are handled.",
    sections: [
      {
        heading: "Quick answer: free credit report South Africa",
        paragraphs: [
          "South Africans can start with recognised credit-bureau or consumer credit-score services when checking a free credit report or free credit score. Expect identity verification, account creation and privacy terms before the report is shown.",
          "A free credit report helps you review accounts, payment history, defaults, judgments and possible errors. It does not guarantee loan approval, remove accurate negative information or replace advice from the official provider.",
        ],
      },
      {
        heading: "What you can check for free",
        paragraphs: [
          "A free credit report can help you review listed accounts, missed payments, defaults, judgments, account enquiries and possible errors before you apply for new credit.",
          "Experian, TransUnion and ClearScore are useful starting points, but each service has its own sign-up flow, score display, update timing, privacy wording and offer model.",
        ],
      },
      {
        heading: "What to check before signing up",
        paragraphs: [
          "Check who provides the report, whether the service is free forever or a trial, whether card details are required, how your data is used and whether personalised offers are part of the service.",
          "A free credit score is not the same as guaranteed loan approval. Treat personalised offers as advertising or eligibility guidance unless the provider clearly says otherwise.",
        ],
      },
      {
        heading: "When to dispute an error",
        paragraphs: [
          "If a report shows an account, judgment, payment status or personal detail you believe is wrong, use the provider's official dispute or correction process. Keep screenshots, reference numbers and dates for your own records.",
          "Do not pay an anonymous agent to remove accurate information. If the information is wrong, the safer route is the official bureau or provider process, not a WhatsApp-only service.",
        ],
      },
      {
        heading: "Credit repair scam warning",
        paragraphs: [
          "Be wary of credit repair promises, upfront-fee fixes, WhatsApp agents who ask for passwords, and anyone claiming they can delete accurate credit information for a payment.",
          "If you find incorrect information, use the official provider's dispute process or recognised credit-bureau channels instead of paying an anonymous agent.",
        ],
      },
    ],
    checklistTitle: "Before checking your credit report",
    checklist: [
      "Use the official provider website or app.",
      "Confirm whether the report is free, a free annual report, or a free ongoing service.",
      "Read how your data may be used for offers or marketing.",
      "Never share banking passwords, card PINs or remote-access app codes.",
    ],
    avoidTitle: "Credit-report red flags",
    avoid: [
      "Upfront fees to remove accurate information.",
      "WhatsApp-only agents who promise instant credit score fixes.",
      "Sites that ask for card details before explaining the free report.",
      "Loan approval promises tied to a free credit score check.",
    ],
    faq: [
      {
        question: "Can I get a free credit report in South Africa?",
        answer:
          "Yes. South Africans can use recognised credit-bureau or authorised consumer services, including free annual bureau report options and free score/report platforms.",
      },
      {
        question: "Where should I start if I want to check my credit score for free?",
        answer:
          "Start with recognised credit-bureau or consumer credit-score providers and make sure you are on the official website or app before entering identity details.",
      },
      {
        question: "Does checking my own credit report hurt my score?",
        answer:
          "Checking your own report is generally treated differently from a lender application check. Use official provider guidance if you are unsure.",
      },
      {
        question: "Is a free credit score the same as loan approval?",
        answer:
          "No. A score helps you understand your profile, but approval depends on the lender's full assessment and current affordability checks.",
      },
      {
        question: "Should I pay someone to fix my credit report?",
        answer:
          "Be careful. Do not pay upfront fees to remove accurate credit information. If something is wrong, use the official provider or bureau dispute process.",
      },
    ],
    links: [
      { label: "Free stuff guide", href: "/free-stuff-south-africa/" },
      { label: "Where to get free samples", href: "/free-samples-south-africa/" },
      { label: "Free online courses", href: "/free-online-courses-south-africa/" },
      { label: "Fake winner messages", href: "/fake-competition-winner-messages/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Free competitions", href: "/free-competitions/" },
    ],
  },
  {
    slug: "birthday-freebies",
    title: "Birthday Freebies South Africa | Free Meals, Tickets & Experiences",
    description:
      "Find verified birthday freebies in South Africa, including free attraction tickets, meals, movies and experiences with clear app, membership, ID and timing rules.",
    heading: "Birthday Freebies in South Africa",
    intro:
      "Compare recurring South African birthday benefits that Freehub has checked against official provider sources. Every listing explains whether you need an app, club membership, prior activity, identification or advance registration before travelling.",
    article: true,
    datePublished: "2026-08-18",
    dateModified: "2026-10-11",
    sections: [
      {
        heading: "Quick answer: the best birthday freebies",
        paragraphs: [
          "Compare the birthday rewards currently listed below, including food and drink benefits for qualifying app and loyalty members. Check each reward’s validity window: some start on the actual birthday, while others allow later redemption.",
          "A birthday freebie is not automatically no-strings-attached. Freehub keeps advance registration, membership, app, identification, previous transaction and venue-availability requirements visible on every card."
        ]
      },
      {
        heading: "Register before your birthday",
        paragraphs: [
          "Club and app rewards often need a correct date of birth before the birthday. City Sightseeing asks for registration at least two weeks ahead, while the Cape Wheel issues its voucher only to people already registered for the Birthday Club.",
          "Do not create duplicate profiles or change a birth date to trigger a reward. Providers can refuse or cancel benefits where the profile or identification does not match."
        ]
      },
      {
        heading: "Check timing and availability",
        paragraphs: [
          "Birthday month, birthday week and actual-birthday offers are different. Weather, operating schedules, screening availability, tour capacity and participating locations can still affect redemption.",
          "Open the official source shortly before travelling and take the identification, voucher, app or membership details stated by the provider."
        ]
      },
      {
        heading: "Circus Circus: R200 off after qualifying loyalty activity",
        paragraphs: [
          "Circus Circus loyalty customers can get R200 off one bill during their birthday month after their fourth transaction within a year. Previous purchases are required; the reward is a bill reduction, not cash.",
          "Check the loyalty account or app for the reward before visiting. Use it once within the birthday month; it cannot be combined with other discounts. Official provider rules checked on 11 October 2026."
        ],
        sources: [{ label: "Read the Circus Circus loyalty rules", href: "https://www.circuscircus.co.za/loyalty-programme" }]
      }
    ],
    checklistTitle: "Before claiming a birthday freebie",
    checklist: [
      "Confirm whether the benefit is valid on the day, during a week or throughout the birthday month.",
      "Register early enough and enter the correct date of birth.",
      "Take the accepted identification and any printed or in-app voucher.",
      "Check operating hours, weather, capacity and participating locations before travelling."
    ],
    avoidTitle: "Do not rely on",
    avoid: [
      "Old birthday lists that do not link to current provider terms.",
      "A screenshot or forwarded voucher issued to someone else.",
      "Claims that hide a previous-spend or transaction requirement.",
      "A birthday-month description when the official provider says actual birthday only."
    ],
    faq: [
      { question: "Do I need my ID for birthday freebies?", answer: "Many attraction and experience providers require identification showing your birth date. App and loyalty rewards may instead verify the date stored in your profile." },
      { question: "Are birthday freebies completely free?", answer: "Some are completely free, while others require a free membership, an app, advance registration or previous loyalty activity. Freehub labels those conditions separately." },
      { question: "Can I claim a birthday freebie after my birthday?", answer: "Only when the provider gives a wider window. Some offers last 30 days or the full birthday month, while others work only on the actual birth date." }
    ],
    links: [
      { label: "Free stuff South Africa", href: "/free-stuff-south-africa/" },
      { label: "Where to get free samples", href: "/free-samples-south-africa/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "How Freehub checks listings", href: "/how-we-verify-competitions/" }
    ]
  },
  {
    slug: "free-samples-south-africa",
    title: "Where to Get Free Samples in South Africa | Official Sites",
    description:
      "Where to get free samples in South Africa: compare official brand sites, sample offers and product-testing panels, with costs and eligibility explained.",
    heading: "Where to Get Free Samples in South Africa",
    intro:
      "This guide shows where to get free samples in South Africa through current requests, recognised product-testing panels and official brand programmes. Each route explains what is free, who may qualify, what work is required and where your details go.",
    article: true,
    datePublished: "2026-05-27",
    dateModified: "2026-10-02",
    resourceCategories: ["samples"],
    resourceTitle: "Sample and product-testing routes",
    resourceIntro:
      "These are not guaranteed freebies. They are places or methods to check when campaigns are active and terms are clear.",
    sections: [
      {
        heading: "Quick answer: where to get free samples",
        paragraphs: [
          "The safest places to get free samples are official brand campaign pages, retailer sample promotions and product-testing panels that clearly explain who qualifies, whether stock is limited, and whether delivery, a purchase, age checks or feedback tasks apply.",
          "If a page asks for bank-card details, hides the promoter, or promises guaranteed luxury freebies for everyone, treat it as a warning sign instead of a real free-samples South Africa offer.",
          "Use this guide when you want a cautious starting point, then compare broader free stuff South Africa options, free competitions, free vouchers South Africa and free credit report South Africa routes for other no-cost options.",
        ],
      },
      {
        heading: "Types of sample offers",
        paragraphs: [
          "Common free sample routes include official brand request forms, samples included with an order, in-store or kiosk samples, product-testing panels and adult-only product trials with age restrictions.",
          "Some offers are not truly free because they require a paid order, delivery fee, purchase, loyalty account, content task or collection at a specific store.",
        ],
      },
      {
        heading: "Check the source first",
        paragraphs: [
          "A safer sample page should show the official brand, eligibility, collection or delivery method, whether stock is limited, whether age restrictions apply and what personal information is collected.",
          "Avoid sample pages that ask for card details for a free item, send you through unrelated survey walls or claim everyone has already won a high-value voucher.",
        ],
      },
      {
        heading: "How Freehub should talk about samples",
        paragraphs: [
          "Use cautious labels such as sample offer, product testing, with order, limited stock or adult-only where appropriate. Do not label an offer free-entry if it requires a purchase, delivery payment or age-gated product claim.",
          "When in doubt, keep the item as an editorial guide mention instead of publishing it as a competition-style listing.",
        ],
      },
    ],
    checklistTitle: "Before claiming a sample",
    checklist: [
      "Confirm the sample appears on the brand, retailer or testing platform's official website.",
      "Check whether it is free, free with order, selected testers only, or limited to a store event.",
      "Read what feedback, content or review is expected in exchange.",
      "Check delivery, age, stock and purchase conditions before sharing personal details.",
    ],
    avoidTitle: "Sample red flags",
    avoid: [
      "Survey walls that never reveal the brand or product.",
      "Card details for a supposedly free sample.",
      "High-value voucher claims disguised as sample campaigns.",
      "Pages that say every visitor qualifies without any campaign terms.",
    ],
    faq: [
      {
        question: "Where can I get free samples in South Africa?",
        answer:
          "Check official brand campaign pages, retailer sample offers and recognised product-testing platforms. Free samples are often limited, selected, in-store only or linked to a purchase, so read the terms before sharing details.",
      },
      {
        question: "Can I get free samples without buying anything first?",
        answer:
          "Sometimes, yes. Some campaigns are genuinely free, but others are free with order, in-store only, limited to selected testers or linked to a delivery cost. The promoter should explain that before you enter.",
      },
      {
        question: "Are free samples always free?",
        answer:
          "No. Some are free only with an order, delivery fee, loyalty account, store visit or product-testing task.",
      },
      {
        question: "How do I avoid fake sample offers?",
        answer:
          "Use official websites, avoid card requests for free items, and step away from survey pages that hide the promoter or promise everyone a high-value reward.",
      },
    ],
    links: [
      { label: "Free giveaways South Africa", href: "/" },
      { label: "Free stuff guide", href: "/free-stuff-south-africa/" },
      { label: "Free voucher giveaways", href: "/category/vouchers/" },
      { label: "Free credit report guide", href: "/free-credit-report-south-africa/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Report a suspicious listing", href: "/report-a-competition/" },
    ],
  },
  {
    slug: "submit-an-offer",
    requiresOffers: true,
    title: "Submit a Coupon or Deal in South Africa | Freehub",
    description:
      "Send a South African coupon code or deal to Freehub for manual source checking and possible listing. Submission never guarantees publication.",
    heading: "Submit a Coupon or Deal",
    intro:
      "Found a current South African saving? Send the official source and the details you can confirm. Freehub checks every tip manually before deciding whether it belongs in the coupons or deals portal.",
    eyebrow: "Help improve the savings portal",
    heroClassName: "hero--utility hero--offers",
    dateModified: "2026-08-07",
    actions: [
      { label: "Prepare an Offer Email", href: "#offerSubmissionTitle", className: "btn--primary" },
      { label: "Browse Current Offers", href: "/offers/", className: "btn--secondary" },
    ],
    trustItems: ["Manual review", "Official source required", "No automatic publishing"],
    sections: [
      {
        heading: "What makes a useful tip",
        paragraphs: [
          "Start with a public page from the brand, retailer, bank, rewards programme or travel provider. Include the real coupon code when one is required, or explain how a code-free deal is claimed.",
          "Expiry dates, eligibility, account or loyalty requirements, minimum spend and important exclusions help Freehub check the offer without guessing.",
        ],
      },
      {
        heading: "How the handoff works",
        paragraphs: [
          "The form prepares a structured message for your email app. You can review it before sending, and nothing is sent merely by completing the form.",
          "Freehub treats every message as a private review tip. It does not create a public page, mark an offer verified or change the sitemap until the source and terms pass the normal editorial checks.",
        ],
      },
      {
        heading: "Customers, brands and agencies are welcome",
        paragraphs: [
          "Anyone may share public offer information. Brands and agencies should identify their relationship to the offer and provide a public source that confirms the saving.",
          "Do not send customer records, payment information, passwords, one-time PINs, identity documents or private account screenshots.",
        ],
      },
    ],
    checklistTitle: "Details that speed up review",
    checklist: [
      "Official offer or terms URL from the named brand or programme.",
      "Brand name, offer title and whether a coupon code is required.",
      "The exact code, discount or saving shown by the source.",
      "Expiry date or review date where the source provides one.",
      "Minimum spend, account, loyalty, location or payment requirements.",
      "Important exclusions and how the offer is claimed.",
    ],
    avoidTitle: "Tips Freehub cannot publish",
    avoid: [
      "Codes copied from another coupon directory without an official source.",
      "Private, single-use, employee-only or personally issued codes.",
      "Offers that hide payment, subscription, delivery or account requirements.",
      "Expired promotions presented as current savings.",
    ],
    links: [
      { label: "Browse coupons and deals", href: "/offers/" },
      { label: "Coupon codes", href: "/coupons/" },
      { label: "Deals without codes", href: "/deals/" },
      { label: "How Freehub checks listings", href: "/how-we-verify-competitions/" },
      { label: "Privacy policy", href: "/privacy-policy/" },
    ],
  },
  {
    slug: "submit-a-competition",
    dateModified: "2026-10-14",
    title: "Submit a Competition South Africa | Brand Review & Listing | Freehub",
    description:
      "Submit a South African competition, giveaway or prize draw to Freehub for editorial review, validation and a possible SEO-friendly listing with official source links.",
    heading: "Submit a Competition to Freehub",
    intro:
      "Brands, agencies and promoters can submit South African competitions, giveaways and prize draws to Freehub for editorial review. We check the official source, entry requirements, closing date and user safety basics before deciding whether a listing can be published.",
    actions: [
      { label: "Email your competition", href: "mailto:hello@freehub.co.za?subject=Competition%20submission%20for%20Freehub", className: "btn--primary" },
      { label: "Review Criteria", href: "/how-we-verify-competitions/", className: "btn--secondary" },
      { label: "Campaign information review", href: "mailto:hello@freehub.co.za?subject=Campaign%20information%20review", className: "btn--secondary" },
    ],
    trustItems: ["Editorial review", "Official source required", "Dedicated detail pages"],
    service: {
      name: "South African competition review and listing",
      serviceType: "Competition listing review",
      audience: "Brands, agencies, retailers and promoters in South Africa",
    },
    sections: [
      {
        heading: "What Freehub currently offers",
        paragraphs: [
          "Freehub can review public South African competitions, giveaways, prize draws and brand promotions for possible listing on a Freehub competition detail page.",
          "A published listing can include the competition title, promoter or brand, prize, closing date, entry cost label, purchase or app requirement, entry channel, eligibility notes, official terms link and a direct route to the promoter source.",
          "Where there is enough active inventory, competitions may also appear on relevant category, brand, tag and SEO hub pages such as free competitions, purchase-required competitions, WhatsApp competitions, till-slip competitions, voucher competitions or win-a-car pages.",
        ],
      },
      {
        heading: "What to send for review",
        paragraphs: [
          "Email hello@freehub.co.za with the campaign name, promoter or brand, official competition URL, terms and conditions URL, closing date, prize details, entry method, purchase requirements, eligibility limits and any approved campaign image or logo link.",
          "If an agency is submitting on behalf of a brand, include the brand relationship and the public source where users can confirm the competition is official.",
          "Please do not send raw customer data, competition entries, identity documents, till slips or private winner information to Freehub.",
        ],
      },
      {
        heading: "Make winner messages independently verifiable",
        paragraphs: [
          "For a campaign information review, email hello@freehub.co.za with the subject 'Campaign information review'. Include official campaign and terms URLs, your business contact details, promoter and agency relationship, winner-contact methods, claim deadlines, required documents, secure submission route and a public verification contact.",
          "Publish these details on the promoter's official website so consumers can find them independently. Explain how customer support can confirm the campaign and appointed agency, and how a provisional winner can verify the claim before sending documents.",
          "Freehub checks public information for clarity and consistency and may flag gaps or conflicting terms. A company email alone is not proof; the agency relationship and claim process need independent corroboration. Material contradictions remain unresolved until clarified, and consumers need corrected public information.",
          "This is an editorial review, not legal certification, an endorsement of individual callers or a guarantee of prize fulfilment. Reviews are manual with no guaranteed response time. Do not send customer lists, entries, identity documents, banking details, private codes or winner records.",
        ],
        sources: [{ label: "Consumer guide: how to verify a winner message", href: "/fake-competition-winner-messages/" }],
      },
      {
        heading: "Why submit directly",
        paragraphs: [
          "Direct submissions help Freehub validate the official source faster, reduce missing requirement details and avoid publishing copied or incomplete competition information.",
          "A complete submission is more likely to become a useful page for South African users searching for current competitions, brand giveaways, voucher prizes, car competitions, purchase-required promotions or free-entry prize draws.",
        ],
      },
      {
        heading: "How review works",
        paragraphs: [
          "Freehub reviews submissions against the same safety and usefulness checks used for discovered listings. We look for a credible official source, clear entry rules, transparent costs, a closing date and enough detail for users to make an informed click.",
          "Submission does not guarantee publication. Freehub may decline, delay, edit, noindex or remove a listing if the source is unclear, the rules are incomplete, the campaign has ended or the promotion creates avoidable user-risk.",
        ],
      },
      {
        heading: "Useful detail pages for SEO",
        paragraphs: [
          "When a competition is approved, Freehub can create a dedicated detail page designed to help users understand the prize, promoter, closing date, entry method, requirements and official source before leaving Freehub.",
          "Detail pages are written for discovery and trust, not for collecting entries. Users are sent to the official promoter page to enter, and the promoter remains responsible for entry forms, winner selection, privacy notices and prize fulfilment.",
        ],
      },
    ],
    checklistTitle: "What Freehub can validate",
    checklist: [
      "Official promoter page, campaign page, verified social post or terms PDF.",
      "Promoter, brand, agency or campaign partner relationship.",
      "Closing date, draw timing and winner-contact process.",
      "Prize name, prize value where public, number of prizes and important exclusions.",
      "Approved campaign image, product image or logo URL if the promoter wants a richer listing.",
      "Entry method, including online form, app, WhatsApp, SMS, USSD, till slip, purchase, loyalty card or paid ticket.",
      "Eligibility rules such as age, South African residency, region, licence requirements or account requirements.",
      "Entry cost label, including free entry, purchase required, paid entry, data costs or standard network rates.",
    ],
    avoidTitle: "Submissions Freehub may reject",
    avoid: [
      "Competitions without a public official source or clear promoter.",
      "Campaigns that hide costs, terms, eligibility or closing dates.",
      "Pages asking for banking passwords, card PINs, one-time PINs or unofficial winner fees.",
      "Expired campaigns unless the page is useful as an archive and has strong source information.",
      "Submissions that ask Freehub to collect entries, choose winners or validate private user documents.",
    ],
    faq: [
      {
        question: "Can a company submit a competition to Freehub?",
        answer:
          "Yes. Companies, brands, agencies and promoters can email hello@freehub.co.za with public competition details for editorial review and possible listing.",
      },
      {
        question: "Does submitting a competition guarantee a listing?",
        answer:
          "No. Freehub reviews each submission for source quality, clarity, safety and usefulness before deciding whether it can be published.",
      },
      {
        question: "Can Freehub create a detailed SEO page for an approved competition?",
        answer:
          "Yes. Approved competitions can receive a dedicated Freehub detail page with source-backed prize, closing-date, entry-method and requirement information.",
      },
      {
        question: "What helps a submitted competition get reviewed faster?",
        answer:
          "A public official competition URL, clear terms and conditions, prize details, closing date, entry method, eligibility rules and any approved image or logo URL help Freehub review the submission faster.",
      },
      {
        question: "Can agencies submit competitions for brands?",
        answer:
          "Yes. Agencies can submit competitions for brands, but the submission should include a public source or terms page that confirms the promoter, brand relationship and entry process.",
      },
      {
        question: "Will Freehub collect entries for my competition?",
        answer:
          "No. Freehub is a discovery and listing site. Entries, privacy consent, winner selection and prize fulfilment remain with the official promoter.",
      },
    ],
    links: [
      { label: "Email Freehub", href: "mailto:hello@freehub.co.za?subject=Competition%20submission%20for%20Freehub" },
      { label: "How Freehub checks listings", href: "/how-we-verify-competitions/" },
      { label: "Report a competition issue", href: "/report-a-competition/" },
      { label: "Browse current competitions", href: "/competitions/" },
      { label: "Browse competition brands", href: "/brands/" },
      { label: "Entry cost labels", href: "/competition-entry-cost-labels/" },
    ],
  },
  {
    slug: "report-a-competition",
    dateModified: "2026-09-25",
    title: "Report a Competition | Freehub",
    description:
      "Report a broken link, expired listing, suspicious competition, incorrect entry information or brand removal request to Freehub.",
    heading: "Report a Competition",
    intro:
      "Help keep Freehub useful by reporting broken links, expired campaigns, suspicious listings, incorrect details or brand concerns.",
    actions: [
      { label: "Check a winner message safely", href: "/fake-competition-winner-messages/", className: "btn--primary" },
      { label: "Email a report", href: "mailto:hello@freehub.co.za?subject=Suspicious%20competition%20claim", className: "btn--secondary" },
    ],
    sections: [
      {
        heading: "Money or account access at risk?",
        paragraphs: [
          "If you have paid, shared banking credentials or approved an unexpected banking request, contact your bank immediately through its official channel. Do not wait for Freehub's review. Freehub cannot block accounts, recover money or confirm that you personally won.",
        ],
      },
      {
        heading: "What to send",
        paragraphs: [
          "Email hello@freehub.co.za with the Freehub page URL, the official source URL if available, and a short explanation of the issue.",
          "Useful report types include expired listing, broken outbound link, wrong closing date, missing purchase requirement, suspicious promoter page or brand removal request.",
          "For a suspicious winner message, use the subject 'Suspicious competition claim'. Include the claimed brand and campaign, how you were contacted and what you were asked to do. A Freehub listing is not required to send a concern, but our review is limited to public campaign information.",
          "If useful, include a redacted screenshot. Remove names, phone numbers, addresses, identity and account details and all private codes; keep the original privately for your bank or the police. Do not send identity documents, banking details, passwords, OTPs or private redemption codes.",
        ],
      },
      {
        heading: "What happens next",
        paragraphs: [
          "Freehub will review the report and may update, remove or hold the listing for verification. We cannot resolve promoter disputes or confirm winner messages on behalf of brands.",
          "Reviews are manual with no guaranteed response time. A genuine listed campaign can be impersonated, and an unresolved report does not by itself prove fraud. The promoter must confirm an individual claim through its independently found official contact route.",
        ],
      },
    ],
    links: [
      { label: "Winner-message safety guide", href: "/fake-competition-winner-messages/" },
      { label: "Company campaign review", href: "/submit-a-competition/" },
      { label: "Privacy policy", href: "/privacy-policy/" },
    ],
  },
];

const VERTICAL_PAGE_DEFINITIONS = [
  {
    slug: "whatsapp-competitions-south-africa",
    title: "WhatsApp Competitions South Africa | Freehub",
    heading: "WhatsApp Competitions in South Africa",
    description:
      "Browse live South African WhatsApp competitions with official source links, closing dates, entry costs, purchase requirements and safety checks.",
    intro:
      "Find current South African competitions that use WhatsApp as an entry route or verification channel. These listings are generated from active published Freehub data only, so each card links to a Freehub detail page with the official promoter source, closing date, entry cost label and important requirements before you leave the site. WhatsApp competitions often ask for a code, till slip, photo, QR scan, receipt number or prompt response, so always confirm the official number and final terms on the promoter website.",
    support:
      "WhatsApp entry can be convenient, but it also creates room for fake winner messages and copied numbers. Use the official promoter source, check the entry cost label and never send banking passwords, card PINs or unofficial release fees.",
    explainerHeading: "How WhatsApp competitions usually work",
    explainerParagraphs: [
      "South African WhatsApp competitions often appear in retail, FMCG, beverage, beauty and telecom campaigns. A promoter may ask you to buy a qualifying product, scan a QR code, send a keyword, upload a till slip or follow automated prompts from an official WhatsApp number.",
      "The safest way to enter is to open the Freehub detail page, check the official source, then use the WhatsApp number or link confirmed by the promoter. Be careful with screenshots, forwarded messages and comments that publish a different number from the official terms.",
    ],
    checklist: [
      "Official promoter page or terms showing the WhatsApp number.",
      "Closing date, draw date and winner-contact method.",
      "Purchase, till slip, code, QR or product requirements.",
      "Any mobile data, consent or marketing opt-in steps.",
      "Whether Freehub is only summarising the competition.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Are WhatsApp competitions free to enter?",
        answer:
          "Some are free entry, but many require a product purchase, till slip, app step, QR scan or qualifying code. Check the Freehub entry cost label and the official promoter terms before entering.",
      },
      {
        question: "How do I know the WhatsApp number is official?",
        answer:
          "Use the number listed on the promoter's official page, terms PDF or campaign page. Do not trust copied numbers from comments, screenshots or forwarded winner messages.",
      },
      {
        question: "Can a promoter ask for my receipt on WhatsApp?",
        answer:
          "Yes, some purchase-required campaigns ask for a receipt, code or photo through WhatsApp. Confirm the exact proof required and keep the original till slip until winners are confirmed.",
      },
      {
        question: "Does Freehub run WhatsApp competition lines?",
        answer:
          "No. Freehub lists competitions and links to official promoter sources. The promoter runs the WhatsApp flow, accepts entries and chooses winners.",
      },
    ],
    relatedLinks: [
      { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Fake winner messages", href: "/fake-competition-winner-messages/" },
    ],
    getMatchReasons: getWhatsAppVerticalMatchReasons,
  },
  {
    slug: "sms-competitions-south-africa",
    title: "SMS Competitions South Africa | Freehub",
    heading: "SMS Competitions in South Africa",
    description:
      "Check current South African SMS competitions and learn how to verify shortcodes, SMS costs, entry requirements and official sources.",
    intro:
      "SMS competitions can involve a shortcode, keyword, product code or receipt-linked entry. Compare current verified listings below and use the guidance even when no campaigns qualify. SMS verification during account signup is not treated as an SMS competition entry method.",
    support:
      "SMS entry needs extra caution because costs, shortcodes and opt-in wording matter. Check the promoter's terms before sending a message.",
    explainerHeading: "How SMS competitions usually work",
    explainerParagraphs: [
      "A genuine SMS competition should clearly show the shortcode, keyword, charge or standard-rate wording, closing date and promoter terms. Some campaigns also require a product purchase or till slip before the SMS entry is valid.",
      "Only verified listings with SMS as the actual entry mechanic appear here. A security code sent during account registration does not qualify as an SMS-entry competition.",
    ],
    checklist: [
      "Official source showing SMS as the entry method.",
      "Shortcode, keyword and any SMS charge.",
      "Purchase or proof-of-purchase requirements.",
      "Closing date and eligibility.",
      "Privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "What if there are no current SMS competitions?",
        answer:
          "The guide stays available while campaigns change. Freehub shows an honest availability notice and keeps entry advice and alternative browsing links; expired or unverified listings are not added to fill the page.",
      },
      {
        question: "Are SMS competitions always paid?",
        answer:
          "No. Some use standard network rates while others may charge more. The official promoter terms should state the SMS cost before you enter.",
      },
      {
        question: "What should I keep after entering by SMS?",
        answer:
          "Keep the original message, receipt, product code or proof of purchase where the promoter requires it.",
      },
      {
        question: "Does Freehub send SMS competition entries?",
        answer:
          "No. Freehub summarises listings and points users to official promoter sources.",
      },
    ],
    relatedLinks: [
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
    getMatchReasons: getSmsVerticalMatchReasons,
  },
  {
    slug: "till-slip-competitions-south-africa",
    title: "Till Slip Competitions South Africa | Freehub",
    heading: "Till Slip Competitions in South Africa",
    description:
      "Browse live South African till slip competitions with receipt requirements, official source links, closing dates and entry cost labels.",
    intro:
      "Find current South African competitions where a till slip, receipt, invoice, proof of purchase or uploaded purchase proof appears to be part of the entry process. Freehub only uses active published listings for this page, so held, expired and unverified competitions do not appear. Open a listing to compare the promoter, prize, closing date, entry route, qualifying product details and official terms before deciding whether to enter.",
    support:
      "Till slip competitions are usually purchase-required. Keep the original proof of purchase, check that the purchase date falls inside the campaign period and follow the promoter's official upload, WhatsApp, QR, app or in-store entry instructions.",
    explainerHeading: "How till slip competitions usually work",
    explainerParagraphs: [
      "A till slip competition usually asks you to buy a qualifying product or spend a minimum amount at a participating retailer. The receipt may contain a code, barcode, transaction number, date, store name or product line that the promoter uses to validate your entry.",
      "Do not throw the receipt away after submitting. Promoters may ask winners to produce the original till slip before awarding the prize, and entries can be rejected if the purchase falls outside the campaign dates or misses a qualifying product.",
    ],
    checklist: [
      "Official source and terms confirming the receipt requirement.",
      "Qualifying product, store, minimum spend or campaign dates.",
      "Closing date and final submission time.",
      "Upload, WhatsApp, QR, app, SMS or in-store entry route.",
      "Eligibility, privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Are till slip competitions free to enter?",
        answer:
          "Usually no. They normally require a qualifying purchase, even when there is no separate entry fee. Check the Freehub cost label and the official terms.",
      },
      {
        question: "Should I keep my receipt after entering?",
        answer:
          "Yes. Keep the original till slip or invoice until winners are announced and prizes are fulfilled, because promoters often need proof before validating a claim.",
      },
      {
        question: "Can I use an old receipt?",
        answer:
          "Only if the official terms allow it. Most campaigns require the receipt date to fall inside the competition period.",
      },
      {
        question: "Does Freehub validate till slips?",
        answer:
          "No. Freehub does not accept entries or validate receipts. The official promoter handles entry validation and prize fulfilment.",
      },
    ],
    relatedLinks: [
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "WhatsApp competitions", href: "/whatsapp-competitions-south-africa/" },
      { label: "Supermarket competitions", href: "/supermarket-competitions-south-africa/" },
      { label: "Entry cost labels", href: "/competition-entry-cost-labels/" },
    ],
    getMatchReasons: getTillSlipVerticalMatchReasons,
  },
  {
    slug: "online-competitions-south-africa",
    title: "Online Competitions South Africa | Freehub",
    heading: "Online Competitions in South Africa",
    description:
      "Browse live South African online competitions with official website forms, closing dates, entry costs, prizes and source links.",
    intro:
      "Find current South African competitions that can be entered through an online form, website, quiz, campaign page or official digital entry route. This page is built from active published Freehub listings, with each card linking to a Freehub detail page before the promoter site. Compare the brand, prize, closing date, entry cost and eligibility notes, then check the official rules before submitting any personal information.",
    support:
      "Online competitions can be quick to enter, but official URLs, privacy consent and eligibility rules still matter. Avoid cloned forms and always use the promoter source linked from the listing.",
    explainerHeading: "How online competitions usually work",
    explainerParagraphs: [
      "Online competitions can use forms, quizzes, quote requests, account logins, app-linked pages or promoter campaign sites. Some are free entry, while others depend on a purchase, loyalty profile, account action or qualifying transaction.",
      "Before entering, check whether the form belongs to the promoter or a named campaign partner. Read consent wording carefully, especially when the entry form asks for marketing permission, contact details, identity information or proof of purchase.",
    ],
    checklist: [
      "Official website or campaign partner domain.",
      "Closing date and eligibility rules.",
      "Free, purchase-required, account-required or paid-entry label.",
      "Personal information and marketing consent wording.",
      "Prize details, draw timing and winner-contact process.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Are online competitions free to enter?",
        answer:
          "Some are free entry, but online forms can still require an account, quote, purchase, receipt upload or app step. Check the listing label and official terms.",
      },
      {
        question: "How do I avoid fake online entry forms?",
        answer:
          "Use the official promoter source, check the domain, avoid cloned forms from comments or messages and do not share banking passwords or one-time PINs.",
      },
      {
        question: "Can Freehub submit an online entry for me?",
        answer:
          "No. Freehub does not collect entries. Open the detail page, check the official source and enter through the promoter's own process.",
      },
      {
        question: "Why do some online competitions need an account?",
        answer:
          "Some promoters link entries to a loyalty, banking, retail, app or publisher account. The official terms should explain whether account signup is required.",
      },
    ],
    relatedLinks: [
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "New competitions", href: "/new-competitions-south-africa/" },
      { label: "Tech competitions", href: "/category/tech/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
    getMatchReasons: getOnlineVerticalMatchReasons,
  },
  {
    slug: "win-airtime-competitions-south-africa",
    title: "Win Airtime Competitions South Africa | Freehub",
    heading: "Win Airtime Competitions in South Africa",
    description:
      "Browse live South African airtime competitions, recharge-linked prizes and mobile voucher giveaways with official source links.",
    intro:
      "Find current South African competitions where airtime, prepaid recharge value, mobile vouchers or airtime-linked rewards appear in the prize or entry mechanic. Listings are generated from active published Freehub data only, so each card shows the promoter, prize cue, closing date and cost label before you open the official source. Airtime promotions often involve recharges, app accounts, product purchases or retailer payment flows, so read the official terms carefully.",
    support:
      "Airtime competitions can be free, purchase-required, recharge-linked or account-linked. Check whether you must buy airtime, recharge a SIM, use an app or keep proof before entering.",
    explainerHeading: "How airtime competitions usually work",
    explainerParagraphs: [
      "Airtime prize campaigns often come from mobile networks, payment platforms, retailers and FMCG brands. They may offer airtime as the main prize, part of a reward bundle, instant vouchers or weekly draws linked to qualifying purchases.",
      "Check whether the promotion is a real competition rather than a normal deal or discount. Freehub only lists competition-style entries, and the official promoter source remains the final authority on costs, eligibility and prize fulfilment.",
    ],
    checklist: [
      "Official source showing airtime or recharge prize details.",
      "Whether a recharge, product purchase or account is required.",
      "Closing date and reward fulfilment timing.",
      "Network, voucher PIN or mobile-number rules.",
      "Privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Do airtime competitions require a recharge?",
        answer:
          "Some do and some do not. Check the entry cost label, required product notes and official terms before spending money.",
      },
      {
        question: "Are airtime voucher giveaways the same as ordinary deals?",
        answer:
          "No. Freehub should only list competition-style prize draws or reward campaigns, not ordinary airtime specials or discounts.",
      },
      {
        question: "Can I enter with any mobile network?",
        answer:
          "Not always. Some campaigns are limited to a specific network, wallet, retailer, app or recharge route.",
      },
      {
        question: "Does Freehub issue airtime prizes?",
        answer:
          "No. The promoter or campaign partner handles airtime prize fulfilment.",
      },
    ],
    relatedLinks: [
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Online competitions", href: "/online-competitions-south-africa/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
    ],
    getMatchReasons: getAirtimeVerticalMatchReasons,
  },
  {
    slug: "win-data-competitions-south-africa",
    title: "Win Data Competitions South Africa | Freehub",
    heading: "Win Data Competitions in South Africa",
    description:
      "Check current South African mobile data competitions, bundle validity, entry requirements and official sources.",
    intro:
      "Find current South African competitions where mobile data, data bundles, connectivity prizes, SIM-linked rewards or smartphone data bundles are clearly part of the prize. The guide remains available while campaigns change. Each current listing links to a Freehub detail page first, with official source links and cost labels visible before users leave for the promoter site.",
    support:
      "Data competitions should not be confused with ordinary telecom deals. This page only uses records where the active listing supports a competition or prize draw involving data or connectivity rewards.",
    explainerHeading: "How data competitions usually work",
    explainerParagraphs: [
      "Data prize campaigns can come from mobile networks, retailers, app partners, fibre providers or brands bundling smartphone and data rewards. They may require a recharge, app account, product purchase, qualifying transaction or online form.",
      "Because telecom wording can be broad, Freehub applies a stricter match rule here: telecom brand presence alone is not enough. The prize or entry summary must support a data, bundle, SIM, router, fibre or connectivity competition angle.",
    ],
    checklist: [
      "Official source showing data or connectivity prize wording.",
      "Whether a recharge, purchase, SIM or app account is required.",
      "Bundle size, validity period and eligible networks.",
      "Closing date and reward timing.",
      "Privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Why are some telecom competitions not listed here?",
        answer:
          "A telecom brand alone does not make a data competition. The listing must clearly support data, bundle, SIM, router, fibre or connectivity prize intent.",
      },
      {
        question: "Are data competitions free to enter?",
        answer:
          "Some may be free entry, but others require a recharge, purchase, app account or qualifying transaction. Check the cost label and official terms.",
      },
      {
        question: "Can data prizes expire?",
        answer:
          "Yes. Data bundle validity depends on the promoter and network terms, so check expiry and usage rules before entering.",
      },
      {
        question: "Does Freehub provide the data bundle?",
        answer:
          "No. Freehub lists the competition and links to the official promoter source.",
      },
    ],
    relatedLinks: [
      { label: "Airtime competitions", href: "/win-airtime-competitions-south-africa/" },
      { label: "Tech competitions", href: "/category/tech/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Online competitions", href: "/online-competitions-south-africa/" },
    ],
    getMatchReasons: getDataVerticalMatchReasons,
  },
  {
    slug: "win-grocery-vouchers-south-africa",
    title: "Win Grocery Vouchers South Africa | Freehub",
    heading: "Win Grocery Vouchers in South Africa",
    description:
      "Browse live South African grocery voucher competitions with supermarket, basket, trolley and food voucher prizes where inventory qualifies.",
    intro:
      "Find current South African competitions where grocery vouchers, shopping vouchers, food vouchers, supermarket rewards, basket prizes or trolley-style prizes are clearly part of the offer. This page is only published when active verified listings create a useful search page. Freehub keeps the matching stricter than a general voucher category so users looking for grocery value do not land on unrelated voucher promotions.",
    support:
      "Grocery voucher pages need clear supermarket or food-shopping intent. Generic voucher competitions stay on the broader voucher category unless the listing supports grocery wording.",
    explainerHeading: "How grocery voucher competitions usually work",
    explainerParagraphs: [
      "Grocery voucher competitions often run through supermarkets, loyalty programmes, food brands, payment partners and shopping campaigns. Some are free entry, but many require a purchase, rewards-card swipe, app account, till slip or qualifying product.",
      "Check where the voucher can be redeemed, whether exclusions apply, how long it remains valid and whether winners receive a digital voucher, card, account credit or store-specific reward.",
    ],
    checklist: [
      "Official source showing grocery, supermarket or food voucher prize wording.",
      "Voucher value, redemption store and expiry rules.",
      "Purchase, till slip, loyalty-card or app requirements.",
      "Closing date and winner-contact process.",
      "Privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Are grocery voucher competitions different from voucher competitions?",
        answer:
          "Yes. This page focuses on supermarket, grocery, food voucher, basket or trolley prize intent. General voucher prizes remain in the broader voucher category.",
      },
      {
        question: "Do I need a till slip to win grocery vouchers?",
        answer:
          "Sometimes. Many grocery promotions require a qualifying purchase, receipt or loyalty-card swipe, but the official terms decide the entry requirement.",
      },
      {
        question: "Can grocery vouchers expire?",
        answer:
          "Yes. Check voucher validity, exclusions and redemption rules on the official promoter terms.",
      },
      {
        question: "Does Freehub issue grocery vouchers?",
        answer:
          "No. Freehub summarises listings and links to official promoter pages.",
      },
    ],
    relatedLinks: [
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Supermarket competitions", href: "/supermarket-competitions-south-africa/" },
      { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
    ],
    getMatchReasons: getGroceryVoucherVerticalMatchReasons,
  },
  {
    slug: "supermarket-competitions-south-africa",
    title: "Supermarket Competitions South Africa | Freehub",
    heading: "Supermarket Competitions in South Africa",
    description:
      "Browse live South African supermarket competitions from retailers, loyalty programmes and grocery campaigns with source links and cost labels.",
    intro:
      "Find current South African competitions linked to supermarkets, grocery retailers, loyalty programmes and store-based grocery campaigns. This page uses active published Freehub listings only, so users can compare the retailer, prize, closing date, entry route and purchase requirement before opening the official source. Supermarket competitions often involve rewards cards, till slips, qualifying products, app accounts, in-store purchases or digital shopping channels.",
    support:
      "Supermarket competitions can be valuable but often depend on store, product, receipt and loyalty rules. Check the participating retailer and official terms before buying anything to enter.",
    explainerHeading: "How supermarket competitions usually work",
    explainerParagraphs: [
      "Supermarket competitions in South Africa often come from grocery retailers, supplier partnerships, payment partners and loyalty programmes. A campaign may ask shoppers to buy a product, swipe a rewards card, upload a receipt, enter through an app or shop at a participating branch.",
      "Check whether the competition is national or limited to certain stores, provinces, channels or account holders. If a purchase is required, keep your receipt and confirm that the item or basket qualifies before entering.",
    ],
    checklist: [
      "Official retailer, supplier or campaign source.",
      "Participating stores, products, channels or loyalty programme rules.",
      "Purchase, till slip, app or rewards-card requirements.",
      "Closing date, draw date and winner-contact process.",
      "Privacy and marketing consent wording.",
      "Promoter terms, which override Freehub summaries.",
    ],
    faq: [
      {
        question: "Are supermarket competitions usually purchase-required?",
        answer:
          "Many are, but not all. Check the Freehub cost label and the official terms for product, minimum spend, loyalty-card or app requirements.",
      },
      {
        question: "Which supermarkets can appear on this page?",
        answer:
          "This page can include verified active listings linked to retailers such as SPAR, Checkers, Shoprite, Pick n Pay, Boxer, Woolworths, OK Foods, Food Lover's Market and similar grocery campaigns.",
      },
      {
        question: "Should I keep my till slip?",
        answer:
          "Yes, if a purchase or in-store action is involved. Promoters may need the original till slip to validate entries or prizes.",
      },
      {
        question: "Does Freehub run supermarket competitions?",
        answer:
          "No. Freehub lists public competitions and links users to official promoter pages.",
      },
    ],
    relatedLinks: [
      { label: "Grocery voucher competitions", href: "/win-grocery-vouchers-south-africa/" },
      { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
    ],
    getMatchReasons: getSupermarketVerticalMatchReasons,
  },
];

function main() {
  const sourceCompetitions = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  const sourceArchive = fs.existsSync(ARCHIVE_DATA_PATH) ? JSON.parse(fs.readFileSync(ARCHIVE_DATA_PATH, "utf8")) : [];
  [...sourceCompetitions, ...sourceArchive].forEach(shared.validateCompetitionDeadline);
  const browserImages = Object.fromEntries(Object.entries(responsiveImages).map(([source, entry]) =>
    [source, { variants: entry.variants.map(({ src, width, height }) => ({ src, width, height })) }]));
  writeGeneratedFile(path.join(ROOT_DIR, "shared", "responsive-images.js"), `window.FreeHubResponsiveImages = ${JSON.stringify(browserImages)};\n`);
  validateFreeResourceData();
  const unverifiedRegistry = JSON.parse(fs.readFileSync(UNVERIFIED_COMPETITIONS_PATH, "utf8"));
  const unverifiedValidation = unverifiedCompetitionData.validateRegistry(unverifiedRegistry);
  if (!unverifiedValidation.valid) {
    throw new Error(
      `[Unverified competition validation failed]\n${unverifiedValidation.errors.map((error) => `- ${error}`).join("\n")}`
    );
  }
  publicUnderReviewCompetitions = unverifiedCompetitionData.getPublicUnderReview(unverifiedRegistry, {
    asOfDate: LIFECYCLE_REFERENCE_DATE_ISO,
  });
  const offerRegistry = JSON.parse(fs.readFileSync(OFFERS_PATH, "utf8"));
  grocery.validateGroceryData(offerRegistry, listingImages);
  // A regular build must remove any local draft preview left in managed routes.
  if (!GROCERY_PAGES.length) {
    for (const page of grocery.settings.pages) {
      const target = path.resolve(ROOT_DIR, page.slug, "index.html");
      if (!target.startsWith(ROOT_DIR + path.sep)) throw new Error("Invalid grocery output path");
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
  }
  const offerValidation = offerData.validateOfferRegistry(offerRegistry);
  if (!offerValidation.valid) {
    throw new Error(`[Offer validation failed]\n${offerValidation.errors.map((error) => `- ${error}`).join("\n")}`);
  }
  publicOffers = OFFERS_ENABLED
    ? offerRegistry.filter((offer) => offerData.isPublicOffer(offer, { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO }))
    : [];
  const opportunityPublication = loadOpportunityPublicationState();
  activeOpportunityRoutes = opportunityPublication.active;
  approvedPublicOpportunities = activeOpportunityRoutes.map((entry) => entry.opportunity);
  opportunityTombstones = opportunityPublication.tombstones;
  const retirementState = applyCompetitionRetirements(sourceCompetitions, sourceArchive, { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO });
  const rawCompetitions = retirementState.primary;
  validateEditorialPicks(editorialPicks, { competition: rawCompetitions, resource: ALL_FREE_RESOURCES, offer: offerRegistry });
  // Validate the complete legacy manifest against the retained source history,
  // then exclude retired records from publication. Filtering first would make a
  // legitimate retirement look like a missing legacy source record.
  const rawArchiveCompetitions = applyLegacyArchiveCostCompatibility(sourceArchive)
    .filter(entry => !retirementState.retiredIds.has(entry.id));
  console.log(`[generate-pages] Reviewed competition retirements effective: ${retirementState.retiredIds.size}`);
  const validCompetitions = shared.sortCompetitions(
    rawCompetitions.filter((entry, index) => validateCompetition(entry, index))
  );
  const validArchiveCompetitions = shared.sortCompetitions(
    rawArchiveCompetitions.filter((entry, index) => validateCompetition(entry, index))
  );
  runDataSafetyChecks(validCompetitions);
  const activeCompetitions = shared.getPublishedActiveCompetitions(validCompetitions);
  // The browser needs current public records, not the full editorial ledger.
  // Retain every field so filtering, entry labels and account actions are unchanged.
  fs.mkdirSync(path.join(ROOT_DIR, "app-data"), { recursive: true });
  writeGeneratedFile(path.join(ROOT_DIR, "app-data", "browser-competitions.json"), `${JSON.stringify(activeCompetitions)}\n`);
  const coreActiveCompetitions = shared.getPublishedCoreActiveCompetitions(validCompetitions);
  const noindexActiveCompetitions = shared.getNoindexActiveCompetitions(validCompetitions);
  const expiredArchiveCompetitions = uniqueCompetitionsBySlug(
    shared.getExpiredArchiveCompetitions([...validCompetitions, ...validArchiveCompetitions])
  );
  confirmedResultCompetitionsForLinks = expiredArchiveCompetitions.filter(
    shared.isIndexableConfirmedResultCompetition
  );
  closedCompetitionsForLinks = expiredArchiveCompetitions.filter(shared.isIndexableClosedCompetition);
  const expiredLowValueCompetitions = shared.getArchivedLowValueCompetitions(validCompetitions);
  const detailCompetitions = shared.sortCompetitions([
    ...activeCompetitions,
    ...noindexActiveCompetitions,
    ...expiredArchiveCompetitions,
    ...expiredLowValueCompetitions,
  ]);
  brandImageLookup = buildBrandImageLookup(coreActiveCompetitions);
  const validCompetitionSlugs = new Set(detailCompetitions.map((competition) => shared.getCompetitionSlug(competition)));
  // Keep bookmarked detail URLs only while their consolidated listing is publicly accessible.
  const competitionAliases = [
    ["coca-cola-fan-can-be-a-bok-2026", "coca-cola-be-a-bok-voucher-prizes-2026"],
    ["nedbank-appventure-with-us-2026-2027", "nedbank-money-appventure-2026"],
  ].filter(([alias, target]) => !validCompetitionSlugs.has(alias) && validCompetitionSlugs.has(target));
  competitionAliases.forEach(([alias]) => validCompetitionSlugs.add(alias));
  const outCompetitions = [...activeCompetitions, ...noindexActiveCompetitions];
  writeMobileFeed(path.join(ROOT_DIR, "app-data", "competitions.json"), validCompetitions, {
    asOfDate: LIFECYCLE_REFERENCE_DATE_ISO,
    asOfTime: new Date(shared.getReferenceTimestamp()).toISOString(),
  });
  writeMobileCatalog(path.join(ROOT_DIR, "app-data", "catalog.json"), {
    resources: FREE_RESOURCES,
    opportunities: approvedPublicOpportunities,
    offers: publicOffers,
  }, { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO });
  const validOutSlugs = new Set(outCompetitions.map((competition) => shared.getCompetitionSlug(competition)));
  removeStaleCompetitionDirectories(validCompetitionSlugs, validOutSlugs);
  removeStaleOpportunityDirectories(
    new Set([...activeOpportunityRoutes, ...opportunityTombstones].map((entry) => entry.opportunity.slug)),
    new Set(activeOpportunityRoutes.map((entry) => entry.opportunity.slug))
  );
  const generatedBrandPages = shared.getGeneratedBrandPageDefinitions(coreActiveCompetitions);
  const generatedBrandSlugs = generatedBrandPages.map((brandPage) => brandPage.slug);
  const verticalCoverage = getVerticalCoverage(coreActiveCompetitions);
  generatedVerticalPagesForLinks = verticalCoverage
    .filter((entry) => entry.safeToPublish)
    .map((entry) => ({
      ...entry.definition,
      competitionCount: entry.matches.length,
      path: `/${entry.definition.slug}/`,
    }));
  writeVerticalCoverageReport(verticalCoverage);
  const routeContexts = getGeneratedRouteContexts(activeCompetitions, generatedBrandPages);
  removeStaleTagDirectories(routeContexts);
  removeStaleBrandDirectories(generatedBrandPages);
  removeStaleVerticalDirectories(generatedVerticalPagesForLinks);
  removeLegacyHomeDirectory();
  removeLegacyNestedSiteDirectory();
  writeOfferPages(publicOffers);
  writeResourceGuidePages();
  const slangDirectory = path.join(ROOT_DIR, SLANG_SLUG);
  fs.mkdirSync(slangDirectory, { recursive: true });
  writeGeneratedFile(path.join(slangDirectory, "index.html"), renderSlangPage({
    origin: shared.CANONICAL_ORIGIN, stylesheet: getStylesheetHref("/"),
    navigation: renderTopNavigation(), footer: renderSiteFooter(), guestAdsScript: GUEST_ADS_SCRIPT,
    escapeHtml, escapeAttribute, escapeScript,
  }));

  writeGeneratedFile(path.join(ROOT_DIR, "index.html"), renderHomepage(coreActiveCompetitions));
  writeGeneratedFile(path.join(ROOT_DIR, "404.html"), renderNotFoundPage());
  writeUnverifiedCompetitionPage(publicUnderReviewCompetitions);

  routeContexts.filter((routeContext) => routeContext.type !== "home").forEach((routeContext) => {
    const filteredCompetitions = getRouteCompetitions(activeCompetitions, routeContext);
    const html =
      routeContext.type === "brand-index"
        ? renderBrandIndexPage(generatedBrandPages)
        : renderPage(routeContext, filteredCompetitions);
    const outputDirectory = path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""));

    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), html);
  });

  detailCompetitions.forEach((competition) => {
    const html = renderCompetitionPage(competition, coreActiveCompetitions, generatedBrandSlugs);
    const slug = shared.getCompetitionSlug(competition);
    const outputDirectory = path.join(ROOT_DIR, "competition", slug);

    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), html);
  });

  outCompetitions.forEach((competition) => {
    const html = renderOutPage(competition);
    const slug = shared.getCompetitionSlug(competition);
    const outputDirectory = path.join(ROOT_DIR, "out", slug);

    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), html);
  });

  [...activeOpportunityRoutes, ...opportunityTombstones].forEach(({ opportunity, lifecycleState }) => {
    const outputDirectory = path.join(ROOT_DIR, "opportunity", opportunity.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderOpportunityDetailPage(opportunity, lifecycleState));
  });

  activeOpportunityRoutes.forEach(({ opportunity }) => {
    const outputDirectory = path.join(ROOT_DIR, "out", "opportunity", opportunity.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderOpportunityExitPage(opportunity));
  });

  getPublicTrustPageDefinitions().forEach((page) => {
    const outputDirectory = path.join(ROOT_DIR, page.slug);

    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderTrustPage(page));
  });

  removeExpiredVideoPages(path.join(ROOT_DIR, "videos"),
    featuredVideoSlugs([...validCompetitions, ...validArchiveCompetitions]),
    featuredVideoSlugs(activeCompetitions));
  writeVideoPages(activeCompetitions);

  competitionAliases.forEach(([alias, target]) => writeCompetitionRedirect(alias, target));
  for (const slug of promotedDiscoverySlugs(activeCompetitions, expiredArchiveCompetitions)) {
    writeCompetitionRedirect(slug, slug, "unverified-competitions");
  }
  for (const row of [...activeCompetitions, ...expiredArchiveCompetitions]) {
    if (row.previewBeforeOpening === true) {
      const slug = shared.getCompetitionSlug(row);
      writeCompetitionRedirect(slug, slug, "guides");
    }
  }
  writeLegacyRedirectPages();

  writeStudentNoticePages();
  writeContentPages(coreActiveCompetitions);
  writeClubPages(coreActiveCompetitions);
  writeReferAndWinPages();
  writeAdminPages();

  writeGeneratedFile(
    path.join(ROOT_DIR, "sitemap.xml"),
    generateSitemap(
      activeCompetitions,
      routeContexts,
      [...activeCompetitions, ...expiredArchiveCompetitions],
      approvedPublicOpportunities,
      publicOffers
    )
  );
  writeGeneratedFile(path.join(ROOT_DIR, "robots.txt"), renderRobotsTxt());
  runVideoPageStaticChecks(activeCompetitions);
  runLifecycleStaticChecks(
    validCompetitions,
    activeCompetitions,
    noindexActiveCompetitions,
    expiredArchiveCompetitions,
    expiredLowValueCompetitions,
    routeContexts,
    activeOpportunityRoutes,
    opportunityTombstones
  );
  runStaticSeoChecks(routeContexts);
  runCrawlerVisibleTextChecks(routeContexts);
  runGlobalCtaChecks(routeContexts);
  runImageQualityChecks(routeContexts);
}

function loadOpportunityPublicationState() {
  if (!fs.existsSync(OPPORTUNITIES_PATH)) {
    throw new Error("[Opportunity validation failed]\n- data/opportunities.json is missing.");
  }
  if (!fs.existsSync(OPPORTUNITY_SOURCE_EVIDENCE_PATH)) {
    throw new Error("[Opportunity validation failed]\n- data/opportunity-source-evidence.json is missing.");
  }
  const opportunities = JSON.parse(fs.readFileSync(OPPORTUNITIES_PATH, "utf8"));
  const sourceEvidence = JSON.parse(fs.readFileSync(OPPORTUNITY_SOURCE_EVIDENCE_PATH, "utf8"));
  const validation = opportunityData.validateOpportunityRegistry(opportunities);
  const evidenceValidation = opportunityData.validateSourceEvidenceLedger(sourceEvidence);
  const referenceErrors = validateOpportunityEvidenceReferences(opportunities, sourceEvidence);
  const errors = [...validation.errors, ...evidenceValidation.errors, ...referenceErrors];
  if (errors.length > 0) {
    throw new Error(
      `[Opportunity validation failed]\n${errors.map((error) => `- ${error}`).join("\n")}`
    );
  }
  if (!OPPORTUNITIES_ENABLED) return { active: [], tombstones: [] };
  const gateOptions = {
      asOfDate: BUILD_DATE_ISO,
      strictFreeOnly: false,
      allowedSourceHosts: OPPORTUNITY_ALLOWED_SOURCE_HOSTS,
      sourceEvidence,
      requireSourceEvidence: true,
  };
  const classified = opportunities.map((opportunity) => ({
    opportunity,
    lifecycleState: opportunityData.getOpportunityLifecycleState(opportunity, gateOptions),
  }));
  const active = classified.filter(({ opportunity, lifecycleState }) =>
    lifecycleState === "active" && opportunityData.isPublicOpportunity(opportunity, gateOptions)
  );
  const tombstones = classified.filter(({ opportunity, lifecycleState }) =>
    ["verification_due", "expired", "withdrawn"].includes(lifecycleState) &&
    opportunityData.isOpportunityTombstoneAllowed(opportunity, gateOptions)
  );
  console.log(
    `[Opportunity publication] ${opportunities.length} records validated; ${active.length} active; ${tombstones.length} retained tombstones.`
  );
  return { active, tombstones };
}

function validateFreeResourceData() {
  const strictResources = ALL_FREE_RESOURCES.filter((resource) => resource.category === "samples" || resource.detailSlug);
  const legacyResources = ALL_FREE_RESOURCES.filter((resource) => resource.category !== "samples" && !resource.detailSlug);
  const strictValidation = opportunityData.validateFreeResourceRegistry(strictResources);
  const legacyValidation = opportunityData.validateFreeResourceRegistry(legacyResources, { legacy: true });
  const names = ALL_FREE_RESOURCES.map((resource) => String(resource.name || "").trim().toLowerCase()).filter(Boolean);
  const duplicateNames = names.filter((name, index) => names.indexOf(name) !== index);
  const errors = [...strictValidation.errors, ...legacyValidation.errors];
  [...new Set(duplicateNames)].forEach((name) => errors.push(`free resource name is duplicated across validation modes: ${name}`));
  if (errors.length > 0) {
    throw new Error(`[FreeResource validation failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function validateOpportunityEvidenceReferences(opportunities, sourceEvidence) {
  return opportunityData.validateSourceEvidenceReferences(opportunities, sourceEvidence);
}

function uniqueCompetitionsBySlug(competitions) {
  const bySlug = new Map();
  competitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    const existing = bySlug.get(slug);

    if (!existing || (!shared.hasVerifiedCompetitionResult(existing) && shared.hasVerifiedCompetitionResult(competition))) {
      bySlug.set(slug, competition);
    }
  });

  return [...bySlug.values()];
}

function getPublicTrustPageDefinitions() {
  return TRUST_PAGE_DEFINITIONS.filter((page) => (
    !VERTICAL_PAGE_SLUG_SET.has(page.slug)
    && (page.requiresOffers !== true || OFFERS_ENABLED)
  ));
}

function getVerticalCoverage(activeCompetitions) {
  return VERTICAL_PAGE_DEFINITIONS.map((definition) => {
    const matches = shared.sortCompetitions(
      activeCompetitions.filter((competition) => getVerticalMatchReasons(definition, competition).length > 0)
    );
    const minimumLiveCount = definition.minimumLiveCount || MIN_INDEXABLE_VERTICAL_COMPETITIONS;
    // These established guides retain their useful explanations, checklist and
    // FAQs when campaign inventory falls. Listing eligibility stays unchanged.
    const durableGuide = ["sms-competitions-south-africa", "win-airtime-competitions-south-africa", "win-data-competitions-south-africa"].includes(definition.slug);
    const safeToPublish = durableGuide || matches.length >= minimumLiveCount;

    return {
      definition,
      matches,
      minimumLiveCount,
      safeToPublish,
      durableGuide,
      heldReason: safeToPublish
        ? ""
        : `Only ${matches.length} active public match${matches.length === 1 ? "" : "es"}; requires ${minimumLiveCount}.`,
    };
  });
}

function getVerticalMatchReasons(definition, competition) {
  if (!definition || typeof definition.getMatchReasons !== "function") {
    return [];
  }

  return definition.getMatchReasons(competition).filter(Boolean);
}

function getRouteCompetitions(competitions, routeContext) {
  if (routeContext.type === "vertical") {
    return getVerticalPageCompetitions(competitions, routeContext.verticalPage);
  }

  return shared.filterCompetitionsByRoute(competitions, routeContext);
}

function getVerticalPageCompetitions(competitions, verticalPage) {
  return shared.sortCompetitions(
    shared
      .getPublishedActiveCompetitions(competitions)
      .filter((competition) => getVerticalMatchReasons(verticalPage, competition).length > 0)
  );
}

function getRoutePageCopy(routeContext) {
  if (routeContext.type === "vertical") {
    const verticalPage = routeContext.verticalPage;
    return {
      title: verticalPage.title,
      description: verticalPage.description,
      heading: verticalPage.heading,
      intro: verticalPage.intro,
      canonical: `${shared.CANONICAL_ORIGIN}/${verticalPage.slug}/`,
    };
  }

  return shared.getPageCopy(routeContext);
}

function getRouteSupportCopy(routeContext) {
  if (routeContext.type === "vertical") {
    return routeContext.verticalPage.support;
  }

  return shared.getPageSupportCopy(routeContext);
}

function buildRouteStructuredData(competitions, routeContext) {
  if (routeContext.type !== "vertical") {
    return shared.buildStructuredData(competitions, routeContext);
  }

  const pageCopy = getRoutePageCopy(routeContext);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: pageCopy.heading,
    itemListElement: competitions.map((competition, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: shared.getCompetitionAbsoluteUrl(competition),
      name: competition.title,
      description: shared.buildCompetitionDescription(competition),
      image: competition.image || undefined,
    })),
  };
}

function writeVerticalCoverageReport(coverage) {
  const reportPath = path.join(ROOT_DIR, "reports", "vertical-page-coverage-report.md");
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });

  const lines = [
    "# Vertical Page Coverage Report",
    "",
    `Generated: ${BUILD_DATE_ISO}`,
    "",
    "Only active, published, public-safe competitions are counted. Held, unverified, expired and doNotPublish records do not contribute to publication decisions.",
    "",
  ];

  coverage.forEach((entry) => {
    const { definition, matches, minimumLiveCount, safeToPublish, heldReason, durableGuide } = entry;
    lines.push(`## ${definition.heading}`);
    lines.push("");
    lines.push(`- URL: /${definition.slug}/`);
    lines.push(`- Matching active public competitions: ${matches.length}`);
    lines.push(`- Publication threshold: ${durableGuide ? "durable guide; independent of live listing count" : minimumLiveCount}`);
    lines.push(`- Safe to publish: ${safeToPublish ? "yes" : "no"}`);
    lines.push(`- Status: ${safeToPublish ? "indexable vertical page" : `held; ${heldReason}`}`);
    lines.push("");

    if (matches.length === 0) {
      lines.push("No active public matches were found.");
      lines.push("");
    } else {
      lines.push("| Competition | Closing date | Entry cost type | Source | Terms | Match reasons | Data notes |");
      lines.push("|---|---:|---|---|---|---|---|");
      matches.forEach((competition) => {
        const slug = shared.getCompetitionSlug(competition);
        const source = competition.sourceUrl ? "yes" : "missing";
        const terms = competition.termsUrl ? "yes" : "missing";
        const reasons = getVerticalMatchReasons(definition, competition).join("; ");
        const dataNotes = getVerticalDataNotes(definition, competition).join("; ") || "none";
        lines.push(
          `| ${escapeMarkdownTableCell(competition.title)} (${slug}) | ${escapeMarkdownTableCell(
            competition.closingDate || ""
          )} | ${escapeMarkdownTableCell(competition.entryCostType || "")} | ${source} | ${terms} | ${escapeMarkdownTableCell(
            reasons
          )} | ${escapeMarkdownTableCell(dataNotes)} |`
        );
      });
      lines.push("");
    }

    const recommendations = getVerticalRecommendations(definition, matches, safeToPublish);
    lines.push("Recommended normalisation:");
    recommendations.forEach((recommendation) => lines.push(`- ${recommendation}`));
    lines.push("");
  });

  writeGeneratedFile(reportPath, `${lines.join("\n")}\n`);
}

function getVerticalDataNotes(definition, competition) {
  const notes = [];
  const tags = getCompetitionTagSet(competition);
  const slug = definition.slug;

  if (!competition.sourceUrl) {
    notes.push("missing sourceUrl");
  }

  if (!competition.termsUrl) {
    notes.push("missing termsUrl");
  }

  if (slug === "sms-competitions-south-africa" && tags.has("sms-verification") && !tags.has("sms-entry")) {
    notes.push("SMS verification is not SMS entry");
  }

  if (slug === "till-slip-competitions-south-africa" && !hasAnyTag(tags, ["till-slip", "till-slip-required", "receipt"])) {
    notes.push("consider explicit till-slip or receipt tag if terms confirm");
  }

  if (slug === "win-airtime-competitions-south-africa" && !hasAnyTag(tags, ["airtime", "recharge-required"])) {
    notes.push("consider airtime or recharge tag if prize terms confirm");
  }

  if (slug === "win-data-competitions-south-africa" && !hasAnyTag(tags, ["data", "mobile-data", "connectivity"])) {
    notes.push("consider data/connectivity tag only if prize terms confirm");
  }

  if (slug === "win-grocery-vouchers-south-africa" && !hasAnyTag(tags, ["grocery", "groceries", "supermarket"])) {
    notes.push("consider grocery/supermarket tag only if prize terms confirm");
  }

  return notes;
}

function getVerticalRecommendations(definition, matches, safeToPublish) {
  const recommendations = [];
  if (["sms-competitions-south-africa", "win-airtime-competitions-south-africa", "win-data-competitions-south-africa"].includes(definition.slug)) {
    recommendations.push("Preserve the practical guide when inventory falls; show only qualifying live listings and an honest availability notice.");
  }

  if (!safeToPublish) {
    recommendations.push("Do not generate or sitemap this page until active verified inventory improves.");
  }

  if (definition.slug === "sms-competitions-south-africa") {
    recommendations.push("Separate sms-entry from sms-verification so account verification does not inflate SMS-entry inventory.");
  }

  if (definition.slug === "till-slip-competitions-south-africa") {
    recommendations.push("Use explicit till-slip, receipt or proof-of-purchase tags instead of relying on broad purchase-required matching.");
  }

  if (definition.slug === "win-data-competitions-south-africa") {
    recommendations.push("Only tag data when the prize or terms mention data bundles, SIM, fibre, router or connectivity rewards.");
  }

  if (definition.slug === "win-grocery-vouchers-south-africa") {
    recommendations.push("Keep grocery voucher intent separate from generic voucher competitions.");
  }

  if (matches.some((competition) => !competition.termsUrl)) {
    recommendations.push("Add termsUrl where official terms are available.");
  }

  if (recommendations.length === 0) {
    recommendations.push("Inventory is strong enough; keep lastChecked and source/terms links fresh.");
  }

  return recommendations;
}

function escapeMarkdownTableCell(value) {
  return String(value || "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function getCompetitionTagSet(competition) {
  return new Set((competition.tags || []).map((tag) => String(tag).trim().toLowerCase()).filter(Boolean));
}

function getCompetitionVerticalText(competition) {
  return [
    competition.title,
    competition.brand,
    competition.category,
    competition.summary,
    competition.prize,
    competition.prizeName,
    competition.prizeDescription,
    competition.requiredProduct,
    competition.entryType,
    competition.entryChannel,
    competition.entryCostSummary,
    competition.howToEnter,
    competition.eligibilitySummary,
    Array.isArray(competition.entrySteps) ? competition.entrySteps.join(" ") : competition.entrySteps,
    Array.isArray(competition.tags) ? competition.tags.join(" ") : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function getPrizeVerticalText(competition) {
  return [
    competition.title,
    competition.prize,
    competition.prizeName,
    competition.prizeDescription,
    Array.isArray(competition.tags) ? competition.tags.join(" ") : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function hasAnyTag(tags, values) {
  return values.some((value) => tags.has(value));
}

function getWhatsAppVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getCompetitionVerticalText(competition);
  const reasons = [];

  if (hasAnyTag(tags, ["whatsapp-entry", "whatsapp", "whatsapp-entry-method"])) {
    reasons.push("WhatsApp entry tag");
  }

  if (/\bwhats\s*app\b|\bwhatsapp\b/.test(text)) {
    reasons.push("WhatsApp mentioned in entry text");
  }

  return reasons;
}

function getSmsVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getCompetitionVerticalText(competition);
  const reasons = [];

  if (tags.has("sms-verification") && !tags.has("sms-entry")) {
    return [];
  }

  if (tags.has("sms-entry")) {
    reasons.push("SMS entry tag");
  }

  if (hasAnyTag(tags, ["sms", "standard-rates", "shortcode"]) && !tags.has("sms-verification")) {
    reasons.push("SMS or shortcode tag");
  }

  if (/\bsms\b|shortcode|short code/.test(text) && !/sms verification|verification sms|one-time pin|otp/i.test(text)) {
    reasons.push("SMS or shortcode mentioned in entry text");
  }

  return reasons;
}

function getTillSlipVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getCompetitionVerticalText(competition);
  const reasons = [];

  if (hasAnyTag(tags, ["till-slip", "till-slip-required", "receipt", "proof-of-purchase"])) {
    reasons.push("Till slip or receipt tag");
  }

  if (/\btill slip\b|receipt|invoice|proof of purchase|upload (your )?(slip|receipt)|keep (your )?(slip|receipt)/.test(text)) {
    reasons.push("Till slip or receipt mentioned in entry text");
  }

  return reasons;
}

function getOnlineVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getCompetitionVerticalText(competition);
  const positiveEntryText = text.replace(/\bno separate (?:competition )?entry form\b/g, "");
  const reasons = [];

  if (tags.has("online-entry")) {
    reasons.push("Online entry tag");
  }

  if (/\bonline form\b|\bonline entry\b|\bwebsite entry\b|\bweb form\b|\bentry form\b|\bquiz\b|enter online/.test(positiveEntryText)) {
    reasons.push("Online entry mentioned in entry text");
  }

  return reasons;
}

function getAirtimeVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getPrizeVerticalText(competition);
  const reasons = [];

  if (tags.has("airtime")) {
    reasons.push("Airtime tag");
  }

  if (/\bairtime\b|\bprepaid\b|mobile voucher|voucher pin/.test(text)) {
    reasons.push("Airtime prize text");
  }

  return reasons;
}

function getDataVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getPrizeVerticalText(competition);
  const reasons = [];

  if (hasAnyTag(tags, ["data", "mobile-data", "connectivity", "fibre", "router"])) {
    reasons.push("Data or connectivity tag");
  }

  if (/\bmobile data\b|\bdata bundle\b|\bdata bundles\b|\b[0-9]+gb\b|\bgb data\b|\bconnectivity\b|\bsim\b|\bfibre\b|\brouter\b|smartphone with data/.test(text)) {
    reasons.push("Data or connectivity prize text");
  }

  return reasons;
}

function getGroceryVoucherVerticalMatchReasons(competition) {
  // A supermarket purchase does not turn a travel voucher into a grocery prize.
  if (competition.prizeType === "holiday" && !shared.isGroceryPrizeCompetition(competition)) return [];
  const tags = getCompetitionTagSet(competition);
  const text = getPrizeVerticalText(competition);
  const brand = String(competition.brand || "").toLowerCase();
  const hasVoucherIntent = /voucher|vouchers|shopping card|gift card|store card/.test(text);
  const foodRetailBrandPattern = /spar|checkers|shoprite|pick n pay|pnp|boxer|ok foods|food lover|food lovers|food lover's market|sixty60/;
  const hasGroceryIntent =
    hasAnyTag(tags, ["grocery", "groceries", "supermarket"]) ||
    foodRetailBrandPattern.test(brand) ||
    /grocery|groceries|supermarket|food voucher|shopping voucher|(?:grocery|food|shopping)\s+(?:basket|trolley)|(?:basket|trolley)\s+of\s+(?:groceries|food)/.test(text);
  const reasons = [];

  if (hasVoucherIntent && hasGroceryIntent) {
    reasons.push("Grocery or supermarket voucher intent");
  }

  return reasons;
}

function getSupermarketVerticalMatchReasons(competition) {
  const tags = getCompetitionTagSet(competition);
  const text = getCompetitionVerticalText(competition);
  const brand = String(competition.brand || "").toLowerCase();
  const supermarketPattern =
    /spar|checkers|shoprite|pick n pay|pnp|boxer|woolworths|ok foods|food lover|food lovers|food lover's market|sixty60/;
  const reasons = [];

  if (supermarketPattern.test(brand)) {
    reasons.push("Supermarket brand or retail partner");
  }

  if (hasAnyTag(tags, ["supermarket", "grocery", "groceries"])) {
    reasons.push("Supermarket or grocery tag");
  }

  if (/supermarket|grocery|groceries|(?:grocery|food|shopping)\s+(?:basket|trolley)|(?:basket|trolley)\s+of\s+(?:groceries|food)|xtra savings|smart shopper|spar rewards|boxer rewards|sixty60/.test(text)) {
    reasons.push("Supermarket or grocery entry text");
  }

  return reasons;
}

function getGeneratedRouteContexts(competitions, generatedBrandPages = []) {
  const categoryRouteContexts = shared.CATEGORY_SLUGS.map((slug) => ({
    type: "category",
    slug,
    path: `/category/${slug}/`,
    noindex: slug === "cars",
  }));
  const activeTagRouteContexts = shared.TAG_SLUGS
    .filter((slug) => shared.getTagFilteredCompetitions(competitions, slug).length > 0)
    .map((slug) => {
      const path = `/tag/${slug}/`;
      const competitionCount = shared.getTagFilteredCompetitions(competitions, slug).length;
      const canonicalPath = DUPLICATE_TAG_CANONICAL_PATHS[slug] || path;

      return {
        type: "tag",
        slug,
        path,
        noindex: canonicalPath !== path || competitionCount < MIN_INDEXABLE_COLLECTION_COMPETITIONS,
        canonicalOverride: `${shared.CANONICAL_ORIGIN}${canonicalPath}`,
      };
    });
  const hubRouteContexts = shared.HUB_SLUGS.map((slug) => ({
    type: "hub",
    slug,
    path: `/${slug}/`,
    noindex:
      !EVERGREEN_HUB_SLUGS.has(slug) &&
      shared.getHubFilteredCompetitions(competitions, slug).length < MIN_INDEXABLE_COLLECTION_COMPETITIONS,
  }));
  const brandRouteContexts = generatedBrandPages.map((brandPage) => ({
    type: "brand",
    slug: brandPage.slug,
    path: brandPage.path,
  }));
  const verticalRouteContexts = generatedVerticalPagesForLinks.map((verticalPage) => ({
    type: "vertical",
    slug: verticalPage.slug,
    path: verticalPage.path,
    verticalPage,
  }));
  const brandIndexRouteContext = {
    type: "brand-index",
    slug: "brands",
    path: "/brands/",
    noindex: generatedBrandPages.length === 0,
  };

  return [
    { type: "home", slug: "", path: "/" },
    ...categoryRouteContexts,
    ...activeTagRouteContexts,
    ...hubRouteContexts,
    ...verticalRouteContexts,
    brandIndexRouteContext,
    ...brandRouteContexts,
  ];
}

function renderSiteFooter(options = {}) {
  const { includeAuthPanel = true } = options;
  const prizeLinksMarkup = EVERGREEN_PRIZE_LINKS.map(
    (link) => `<a href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
  ).join("\n              ");
  const evergreenPrizePaths = new Set(EVERGREEN_PRIZE_LINKS.map((link) => link.href));
  const verticalLinksMarkup = generatedVerticalPagesForLinks
    .filter((page) => !evergreenPrizePaths.has(page.path))
    .slice(0, 6)
    .map(
      (page) =>
        `<a href="${escapeAttribute(page.path)}">${escapeHtml(page.heading.replace(" in South Africa", ""))}</a>`
    )
    .join("\n              ");

  return `<footer class="site-footer" aria-label="Site footer">
        <div class="site-footer__grid">
          <div>
            <p class="site-footer__title">Freehub</p>
            <p class="site-footer__text">
              Freehub helps South Africans find free resources, rewards, savings and competitions, with links to official sources. FreeHub runs Airtime Dash. Other listed competitions and benefits are provided by their named promoters.
            </p>
          </div>
          <div>
            <p class="site-footer__title">Trust &amp; Safety</p>
            <nav class="site-footer__links" aria-label="Trust and safety links">
              <a href="/how-we-verify-competitions/">How we check listings</a>
              <a href="/how-to-enter-competitions-safely/">Enter safely</a>
              <a href="/how-to-spot-a-scam-competition/">Spot scam competitions</a>
              <a href="/legit-competitions-south-africa/">Legit competition guide</a>
              <a href="/competition-closing-date-checklist/">Closing date checklist</a>
              <a href="/competition-entry-cost-labels/">Entry cost labels</a>
              <a href="/app-competitions-south-africa/">App competitions</a>
              <a href="/fake-competition-winner-messages/">Fake winner messages</a>
              <a href="/purchase-required-competitions-explained/">Purchase required guide</a>
              <a href="/paid-entry-competitions-explained/">Paid entry guide</a>
              <a href="/south-african-lottery/">National Lottery guide</a>
              <a href="/free-stuff-south-africa/">Free stuff guide</a>
              <a href="/free-online-courses-south-africa/">Free online courses</a>
              <a href="/free-childrens-books-south-africa/">Free children's books</a>
              <a href="/free-credit-report-south-africa/">Free credit report</a>${OFFERS_ENABLED ? '\n              <a href="/offers/">Coupons &amp; Deals</a>\n              <a href="/coupons/">Coupon codes</a>\n              <a href="/deals/">Deals</a>\n              <a href="/submit-an-offer/">Submit an offer</a>' : ""}
              <a href="/submit-a-competition/">Submit a competition</a>
              <a href="/report-a-competition/">Report a competition</a>
              <a href="/club/">My competitions</a>
              <a href="/refer-and-win/">Refer &amp; Win</a>
            </nav>
          </div>
          <div>
            <p class="site-footer__title">Explore Competitions</p>
            <nav class="site-footer__links" aria-label="Explore competition hubs">
              <a href="/competitions/">All competitions</a>
              <a href="/new-competitions-south-africa/">New competitions</a>
              ${prizeLinksMarkup}
              <a href="/free-competitions/">Free competitions</a>
              <a href="/competitions-ending-soon/">Ending soon</a>
              <a href="/purchase-required-competitions/">Purchase required</a>
              ${verticalLinksMarkup}
              <a href="/whatsapp-channel/">Free WhatsApp competition updates</a>
              <a href="${escapeAttribute(FACEBOOK_PAGE_URL)}" target="_blank" rel="noopener noreferrer">Facebook page</a>
              <a href="/brands/">Browse by brand</a>
            </nav>
          </div>
          <div>
            <p class="site-footer__title">Site</p>
            <nav class="site-footer__links" aria-label="Site links">
              <a href="/about/">About Freehub</a>
              <a href="/contact/">Contact</a>
              <a href="/privacy-policy/">Privacy policy</a>
              <a href="/terms-of-use/">Terms of use</a>
              <a href="${escapeAttribute(DATACOST_URL)}" target="_blank" rel="noopener noreferrer sponsored">DataCost.co.za</a>
            </nav>
            ${includeAuthPanel ? renderGlobalAuthPanel({ id: "footer", compact: true }) : ""}
          </div>
        </div>
      </footer>`;
}

const MIN_INDEXABLE_UNVERIFIED_COMPETITIONS = 3;

function getUnverifiedPageLastmod(records) {
  return records.map((record) => record.lastChecked).sort().pop() || BUILD_DATE_ISO;
}

function renderUnderReviewCallout() {
  const count = publicUnderReviewCompetitions.length;
  return `<aside class="under-review-callout" aria-labelledby="under-review-callout-title">
          <div>
            <p class="under-review-callout__eyebrow">Separate from verified listings</p>
            <h2 id="under-review-callout-title">Explore competitions pending verification</h2>
            <p>${count} current lead${count === 1 ? " has" : "s have"} not passed FreeHub's verification checks. Read what remains unconfirmed before visiting a promoter. Inclusion does not mean endorsement or guarantee approval.</p>
          </div>
          <a class="under-review-callout__link" href="${unverifiedCompetitionData.PUBLIC_PATH}">Pending Verification Competitions</a>
        </aside>`;
}

function renderUnverifiedCompetitionCard(record, { detail = false } = {}) {
  if (!detail) {
    const detailPath = unverifiedCompetitionData.getDetailPath(record);
    const closingDate = record.closingDateText || (record.closingDate ? shared.formatDate(record.closingDate) : "Not confirmed");
    return `<article class="competition-card unverified-preview" id="review-${escapeAttribute(record.id)}" data-review-id="${escapeAttribute(record.id)}">
            <div class="competition-card__media">
              ${record.image ? `<img src="${escapeAttribute(record.image)}" alt="${escapeAttribute(record.imageAlt || record.title)}" loading="lazy" decoding="async" />` : `<div class="competition-card__placeholder">Campaign artwork not available</div>`}
              <div class="competition-card__badges"><span class="badge unverified-card__status">Not verified</span></div>
            </div>
            <div class="competition-card__body">
              <p class="unverified-card__brand">${escapeHtml(record.brand)}</p>
              ${record.image ? `<p class="competition-card__summary">${record.imageReviewStatus === "editorial-generated" ? "FreeHub editorial illustration" : "Promoter artwork — claims unverified"}</p>` : ""}
              <h2 class="competition-card__title">${escapeHtml(record.title)}</h2>
              <p class="competition-card__summary"><strong>${record.listingType === "reward" ? "Reward reported" : "Prize reported"}:</strong> ${escapeHtml(record.prize)}</p>
              <p class="competition-card__summary"><strong>Closing date reported:</strong> ${escapeHtml(closingDate)}</p>
              ${record.startDate ? `<p class="competition-card__summary"><strong>Opening date reported:</strong> ${escapeHtml(shared.formatDate(record.startDate))}</p>` : ""}
              <p class="competition-card__summary"><strong>Costs:</strong> ${escapeHtml(record.costSummary)}</p>
              <div class="unverified-card__gap"><strong>Unresolved checks</strong><p class="competition-card__summary">${escapeHtml(record.reviewGap)}</p></div>
              ${!record.officialSourceUrl ? `<p class="unverified-card__brand">Official campaign source not located.</p>` : ""}
              <span class="competition-card__cta">View details</span>
            </div>
          <a class="competition-card__overlay-link" href="${escapeAttribute(detailPath)}" aria-label="${escapeAttribute(`View details and unresolved checks for ${record.title}`)}"><span class="visually-hidden">View details for ${escapeHtml(record.title)}</span></a>
        </article>`;
  }
  const sourceHost = getSafeHostname(record.officialSourceUrl);
  return `<article class="unverified-card" id="review-${escapeAttribute(record.id)}" data-review-id="${escapeAttribute(record.id)}">
          <div class="unverified-card__heading">
            <div>
              <p class="unverified-card__brand">${escapeHtml(record.brand)}</p>
              <h2>${detail ? "Campaign details" : `<a href="${escapeAttribute(unverifiedCompetitionData.getDetailPath(record))}">${escapeHtml(record.title)}</a>`}</h2>
            </div>
            <span class="unverified-card__status">Not verified</span>
          </div>
          ${record.image ? `<figure class="unverified-card__art${detail ? " unverified-card__art--detail" : ""}"><img src="${escapeAttribute(record.image)}" alt="${escapeAttribute(record.imageAlt || record.title)}" loading="${detail ? "eager" : "lazy"}" decoding="async" /><figcaption>${record.imageReviewStatus === "editorial-generated" ? "FreeHub editorial illustration — not promoter artwork or a depiction of a confirmed prize." : "Promoter artwork. The claims shown remain subject to the unresolved checks below."}</figcaption></figure>` : renderListingHeroImage(record)}
          <dl class="unverified-card__facts">
            <div><dt>${record.listingType === "reward" ? "Reward described" : "Prize shown"}</dt><dd>${escapeHtml(record.prize)}</dd></div>
            <div><dt>Closing date shown</dt><dd>${escapeHtml(record.closingDateText || (record.closingDate ? shared.formatDate(record.closingDate) : "Not confirmed"))}</dd></div>
            ${record.startDate ? `<div><dt>Opening date reported</dt><dd>${escapeHtml(shared.formatDate(record.startDate))}</dd></div>` : ""}
            ${record.eligibility ? `<div><dt>Eligibility reported</dt><dd>${escapeHtml(record.eligibility)}</dd></div>` : ""}
            <div><dt>How it appears to work</dt><dd>${escapeHtml(record.entrySummary)}</dd></div>
            <div><dt>Cost to consider</dt><dd>${escapeHtml(record.costSummary)}</dd></div>
          </dl>
          <div class="unverified-card__gap">
            <p class="unverified-card__gap-label">Why Freehub has not verified it</p>
            <p>${escapeHtml(record.reviewGap)}</p>
          </div>
          <div class="unverified-card__footer">
            <p>${record.sourceCheckStatus === "not-located" ? "Source search attempted" : record.sourceCheckStatus === "unavailable" ? "Source access attempted" : "Reviewed"} ${escapeHtml(shared.formatDate(record.lastChecked))}</p>
            ${record.officialSourceUrl ? `<a href="${escapeAttribute(record.officialSourceUrl)}" target="_blank" rel="nofollow noopener noreferrer">Open source on ${escapeHtml(sourceHost)}</a>` : `<p><strong>Official campaign source not located.</strong> ${escapeHtml(record.sourceNote)}</p>`}
            ${record.termsUrl && record.termsUrl !== record.officialSourceUrl ? `<a href="${escapeAttribute(record.termsUrl)}" target="_blank" rel="nofollow noopener noreferrer">Read promoter terms</a>` : ""}
          </div>
        </article>`;
}

function renderUnverifiedCompetitionPage(records, detailRecord = null) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}${detailRecord ? unverifiedCompetitionData.getDetailPath(detailRecord) : unverifiedCompetitionData.PUBLIC_PATH}`;
  const indexable = Boolean(detailRecord) || records.length >= MIN_INDEXABLE_UNVERIFIED_COMPETITIONS;
  const title = detailRecord ? `${detailRecord.title} — Unverified | Freehub` : "Unverified Competitions South Africa | Check Before Entering";
  const heading = detailRecord ? `${detailRecord.title}: under review` : "Competitions under review in South Africa";
  const description = (detailRecord ? `${detailRecord.title}: not yet verified. ${detailRecord.reviewGap}` : "See South African competition leads Freehub has not verified, with the missing evidence, possible costs, dates and direct promoter-source links clearly disclosed.").replace(/\s+/g, " ").trim();
  const pageData = {
    "@context": "https://schema.org",
    "@type": detailRecord ? "WebPage" : "CollectionPage",
    name: heading,
    description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    dateModified: getUnverifiedPageLastmod(records),
    isPartOf: { "@type": "WebSite", name: "Freehub", url: `${shared.CANONICAL_ORIGIN}/` },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "Competitions", item: `${shared.CANONICAL_ORIGIN}/competitions/` },
      { "@type": "ListItem", position: 3, name: "Competitions under review", item: `${shared.CANONICAL_ORIGIN}${unverifiedCompetitionData.PUBLIC_PATH}` },
      ...(detailRecord ? [{ "@type": "ListItem", position: 4, name: detailRecord.title, item: canonicalUrl }] : []),
    ],
  };
  const listMarkup = records.length > 0
    ? `<div class="unverified-list${detailRecord ? " unverified-list--detail" : " competition-grid unverified-list--previews"}">${records.map((record) => renderUnverifiedCompetitionCard(record, { detail: Boolean(detailRecord) })).join("\n")}</div>`
    : `<section class="state-card"><p class="state-card__title">No current leads under review</p><p class="state-card__text">We remove entries once the stated closing date passes. Browse verified competitions while we review new sources.</p><a href="/competitions/">Browse verified competitions</a></section>`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="${indexable ? "index, follow, max-image-preview:large" : "noindex, follow"}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(title)}" />
    <meta property="og:description" content="${escapeAttribute(description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(title)}" />
    <meta name="twitter:description" content="${escapeAttribute(description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-collectionpage" type="application/ld+json">${escapeScript(JSON.stringify(pageData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${indexable ? GUEST_ADS_SCRIPT : ""}
    ${renderGoogleTagManagerHead("{ page_type: 'unverified_competitions' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "competitions" })}
      ${renderModernHero({
        className: "hero--utility hero--under-review",
        mascotPose: detailRecord ? undefined : (records.length ? "browse" : "recover"),
        eyebrow: "Discovery with disclosure",
        heading,
        intro: detailRecord?.listingType === "reward" ? "This reward or promotion has not passed Freehub's verification checks. Read the unresolved checks below and confirm the benefit with the provider before making plans." : "These competition leads have not passed Freehub's verification checks. We show what is reported, what is still missing and an official source where one has been located.",
        actions: [
          ...(detailRecord ? [{ label: "All competitions under review", href: unverifiedCompetitionData.PUBLIC_PATH, className: "btn--secondary" }] : []),
          { label: "Browse verified competitions", href: "/competitions/", className: "btn--primary" },
          { label: "How Freehub verifies", href: "/how-we-verify-competitions/", className: "btn--secondary" },
        ],
        trustItems: ["Not endorsed by Freehub", "Evidence gaps disclosed", "Missing sources labelled"],
      })}
      <main id="main-content" class="main-content unverified-page">
        <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/competitions/">Competitions</a><span aria-hidden="true">/</span><span aria-current="page">Under review</span></nav>
        <section class="unverified-disclosure" aria-labelledby="unverified-disclosure-title">
          <p class="unverified-disclosure__eyebrow">Important</p>
          <h2 id="unverified-disclosure-title">Use these leads for discovery, not as a Freehub recommendation</h2>
          <p>Freehub has not confirmed every material term for the competitions below. A listing here does not mean the competition is legitimate, complete, safe or suitable for you, and Freehub does not run it or collect entries.</p>
          <ul>
            <li>Check that the web address and social account belong to the named promoter.</li>
            <li>Read the full terms for eligibility, costs, renewal clauses, privacy and closing dates.</li>
            <li>Never pay an unexpected fee to claim a prize or share banking passwords or one-time PINs.</li>
          </ul>
        </section>
        <section class="unverified-page__intro" aria-labelledby="under-review-list-title">
          <div><p class="unverified-page__kicker">${detailRecord ? "Not yet verified" : "Competition watchlist"}</p><h2 id="under-review-list-title">${detailRecord ? "What is known and what remains uncertain" : `${records.length} leads with unresolved checks`}</h2></div>
          <p>A reported date is not confirmation that entries are open. Leads with unknown or conflicting deadlines are labelled explicitly and reviewed again before their review window expires.</p>
        </section>
        ${listMarkup}
        <section class="unverified-method" aria-labelledby="unverified-method-title">
          <h2 id="unverified-method-title">What “not verified” means here</h2>
          <p>These leads come from promoter material or research reports. We could not confirm one or more important facts such as the official campaign source, full terms, entry route, eligibility, cost or consistent dates. Each page explains its own uncertainty. Where no official source has been located, we provide no entry link. This is not a verified badge or confirmation that entries are open.</p>
          <a href="/report-a-competition/">Report a concern or send better source evidence</a>
        </section>
      </main>
      ${renderSiteFooter()}
    </div>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>`;
}

function writeUnverifiedCompetitionPage(records) {
  const outputDirectory = path.join(ROOT_DIR, unverifiedCompetitionData.PUBLIC_PATH.replace(/^\//, "").replace(/\/$/, ""));
  fs.mkdirSync(outputDirectory, { recursive: true });
  writeGeneratedFile(path.join(outputDirectory, "index.html"), renderUnverifiedCompetitionPage(records));
  const currentIds = new Set(records.map((record) => record.id));
  // This directory owns only generated under-review detail pages. Remove stale
  // files, not arbitrary directories, so closed/promoted leads cannot linger.
  for (const entry of fs.readdirSync(outputDirectory, { withFileTypes: true })) {
    if (!entry.isDirectory() || currentIds.has(entry.name)) continue;
    const staleFile = path.join(outputDirectory, entry.name, "index.html");
    if (fs.existsSync(staleFile) && fs.readFileSync(staleFile, "utf8").includes('data-under-review-detail="true"')) fs.unlinkSync(staleFile);
  }
  records.forEach((record) => {
    const detailDirectory = path.join(outputDirectory, record.id);
    fs.mkdirSync(detailDirectory, { recursive: true });
    writeGeneratedFile(path.join(detailDirectory, "index.html"), renderUnverifiedCompetitionPage([record], record).replace('<body>', '<body data-under-review-detail="true">'));
  });
}

function renderTopNavigation(options = {}) {
  const { active = "" } = options;
  const links = [
    { key: "home", label: "Home", href: "/" },
    { key: "competitions", label: "Competitions", href: "/competitions/" },
    { key: "paid-entry", label: "Paid Entry", href: "/paid-entry-competitions/" },
    { key: "free-stuff", label: "Free Stuff", href: "/free-stuff-south-africa/" },
    ...(OFFERS_ENABLED ? [{ key: "offers", label: "Coupons & Deals", href: "/offers/" }] : []),
    { key: "ending", label: "Ending soon", href: "/competitions-ending-soon/" },
    { key: "whatsapp", label: "WhatsApp alerts", href: WHATSAPP_CHANNEL_URL, target: "_blank", rel: "noopener noreferrer" },
    ...(airtimeDashSettings.enabled ? [{ key: "play", label: "Airtime Dash", href: "/play/airtime-dash/" }] : []),
    { key: "club", label: "My competitions", href: "/club/" },
  ];

  return `<a class="skip-link" href="#main-content">Skip to content</a>
      <header class="site-topbar" aria-label="Freehub navigation">
        <a class="site-topbar__brand" href="/" aria-label="Freehub home">
          <span class="site-topbar__mark" aria-hidden="true">FH</span>
          <span class="site-topbar__name">Freehub</span>
        </a>
        <button class="site-topbar__menu" type="button" aria-expanded="false" aria-controls="primary-navigation">Menu</button>
        <nav id="primary-navigation" class="site-topbar__nav" aria-label="Primary navigation">
          ${links
            .map((link) => {
              const className = [
                "site-topbar__link",
                link.key === "whatsapp" ? "site-topbar__link--whatsapp" : "",
                link.key === active ? "is-active" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const current = link.key === active ? ` aria-current="page"` : "";
              const target = link.target ? ` target="${escapeAttribute(link.target)}"` : "";
              const rel = link.rel ? ` rel="${escapeAttribute(link.rel)}"` : "";
              const promotion = link.key === "play" ? ' data-airtime-dash-placement="navigation"' : link.key === "whatsapp" ? ' data-whatsapp-placement="navigation"' : "";
              return `<a class="${className}" href="${escapeAttribute(link.href)}"${current}${target}${rel}${promotion}>${escapeHtml(link.label)}</a>`;
            })
            .join("\n          ")}
        </nav>
        <a class="site-topbar__account" href="/club/dashboard/" aria-label="Open Freehub account">
          <span class="site-topbar__account-icon" aria-hidden="true">FH</span>
          <span>Account</span>
        </a>
      </header>`;
}

function renderStatusPlaceholders() {
  return `<section id="loadingState" class="state-card state-card--hidden" aria-live="polite"></section>

        <section
          id="errorState"
          class="state-card state-card--hidden state-card--error"
          aria-live="assertive"
        >${renderMascot("recover", { animate: false })}</section>`;
}

const OFFER_CATEGORY_DEFINITIONS = offerData.CATEGORY_DEFINITIONS;
const MIN_INDEXABLE_OFFER_LANDING_SIZE = 2;

function getOfferCategoryDefinition(category) {
  return OFFER_CATEGORY_DEFINITIONS[category] || OFFER_CATEGORY_DEFINITIONS.other;
}

function getOfferCategoryLabel(category) {
  return getOfferCategoryDefinition(category).label;
}

function isIndexableOfferLanding(offers, options = {}) {
  const { category = "", brandSlug = "" } = options;
  if (offers.length === 0) return false;
  if (category && getOfferCategoryDefinition(category).indexable === false) return false;
  if ((category || brandSlug) && offers.length < MIN_INDEXABLE_OFFER_LANDING_SIZE) return false;
  return true;
}

function writeOfferPages(offers) {
  const managedRoots = [["offers"], ["coupons"], ["deals"], ["coupon"], ["deal"], ["out", "coupon"], ["out", "deal"], ["submit-an-offer"]];
  managedRoots.forEach((segments) => {
    const target = path.join(ROOT_DIR, ...segments);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
  });
  if (!OFFERS_ENABLED) return;

  const offersDirectory = path.join(ROOT_DIR, "offers");
  fs.mkdirSync(offersDirectory, { recursive: true });
  writeGeneratedFile(path.join(offersDirectory, "index.html"), renderOfferCollectionPage({ type: "all", offers }));

  ["coupon", "deal"].forEach((type) => {
    const typedOffers = offers.filter((offer) => offer.type === type);
    const hubSlug = type === "coupon" ? "coupons" : "deals";
    const hubDirectory = path.join(ROOT_DIR, hubSlug);
    fs.mkdirSync(hubDirectory, { recursive: true });
    writeGeneratedFile(path.join(hubDirectory, "index.html"), renderOfferCollectionPage({ type, offers: typedOffers }));
  });

  [...new Set(offers.map((offer) => offer.category))].sort().forEach((category) => {
    const categoryDirectory = path.join(offersDirectory, "category", category);
    fs.mkdirSync(categoryDirectory, { recursive: true });
    writeGeneratedFile(path.join(categoryDirectory, "index.html"), renderOfferCollectionPage({
      type: "all", offers: offers.filter((offer) => offer.category === category), category,
    }));
  });
  [...new Set(offers.map((offer) => offer.brandSlug))].sort().forEach((brandSlug) => {
    const brandOffers = offers.filter((offer) => offer.brandSlug === brandSlug);
    const brandDirectory = path.join(offersDirectory, "brand", brandSlug);
    fs.mkdirSync(brandDirectory, { recursive: true });
    writeGeneratedFile(path.join(brandDirectory, "index.html"), renderOfferCollectionPage({
      type: "all", offers: brandOffers, brandSlug, brand: brandOffers[0].brand,
    }));
  });

  offers.forEach((offer) => {
    const detailDirectory = path.join(ROOT_DIR, offer.type, offer.slug);
    const exitDirectory = path.join(ROOT_DIR, "out", offer.type, offer.slug);
    fs.mkdirSync(detailDirectory, { recursive: true });
    fs.mkdirSync(exitDirectory, { recursive: true });
    writeGeneratedFile(path.join(detailDirectory, "index.html"), renderOfferDetailPage(offer));
    writeGeneratedFile(path.join(exitDirectory, "index.html"), renderOfferExitPage(offer));
  });
}

function getOfferCollectionPath({ type, category, brandSlug }) {
  if (category) return `/offers/category/${category}/`;
  if (brandSlug) return `/offers/brand/${brandSlug}/`;
  if (type === "coupon") return "/coupons/";
  if (type === "deal") return "/deals/";
  return "/offers/";
}

function renderOfferCard(offer) {
  const detailPath = offerData.getOfferPath(offer);
  const disclosure = offer.sponsored ? "Paid placement" : offer.affiliate ? "Affiliate link" : "Not sponsored";
  return `<article class="offer-card">
            <div class="offer-card__topline">
              <span class="badge badge--verified">Verified</span>
              <span>${escapeHtml(disclosure)}</span>
            </div>
            <p class="offer-card__brand">${escapeHtml(offer.brand)}</p>
            <h2 class="offer-card__title"><a href="${escapeAttribute(detailPath)}">${escapeHtml(offer.title)}</a></h2>
            <p class="offer-card__summary">${escapeHtml(offer.summary)}</p>
            ${offer.type === "coupon" ? `<p class="offer-card__code"><span>${offer.couponCode ? "Coupon code" : "Personal coupon"}</span><strong>${escapeHtml(offer.couponCode || offer.couponInstructions)}</strong></p>` : '<p class="offer-card__code offer-card__code--deal"><span>No coupon code needed</span><strong>Deal</strong></p>'}
            <dl class="offer-card__facts">
              <div><dt>Category</dt><dd><a href="${escapeAttribute(getOfferCollectionPath({ category: offer.category }))}">${escapeHtml(getOfferCategoryLabel(offer.category))}</a></dd></div>
              <div><dt>${offer.expiresAt ? "Expires" : "Last checked"}</dt><dd>${escapeHtml(shared.formatDate(offer.expiresAt || offer.lastChecked))}</dd></div>
            </dl>
            <a class="offer-card__cta" href="${escapeAttribute(detailPath)}">View ${offer.type === "coupon" ? "coupon" : "deal"} details</a>
          </article>`;
}

function buildOfferItemList(offers, name) {
  if (offers.length === 0) return null;
  return {
    "@context": "https://schema.org", "@type": "ItemList", name,
    numberOfItems: offers.length,
    itemListElement: offers.map((offer, index) => ({
      "@type": "ListItem", position: index + 1, name: offer.title,
      url: `${shared.CANONICAL_ORIGIN}${offerData.getOfferPath(offer)}`,
    })),
  };
}

function renderOfferCollectionPage({ type, offers, category = "", brandSlug = "", brand = "" }) {
  const isTypedHub = type === "coupon" || type === "deal";
  const noun = type === "coupon" ? "Coupon Codes" : type === "deal" ? "Deals" : "Coupons and Deals";
  const pathName = getOfferCollectionPath({ type, category, brandSlug });
  const categoryDefinition = category ? getOfferCategoryDefinition(category) : null;
  const qualifier = brand || (categoryDefinition ? categoryDefinition.label : "");
  const heading = qualifier ? `${qualifier} Coupons and Deals` : `${noun} in South Africa`;
  const description = categoryDefinition
    ? `${categoryDefinition.description} Browse checked coupon codes and deals with clear terms, expiry dates and direct links to the source.`
    : brand
      ? `Browse checked ${brand} coupon codes and deals for South Africa, with clear terms, expiry dates and direct links to the source.`
      : `Browse checked ${noun.toLowerCase()} for South Africa, with clear terms, expiry dates and direct links to the source.`;
  const canonical = `${shared.CANONICAL_ORIGIN}${pathName}`;
  const indexable = isIndexableOfferLanding(offers, { category, brandSlug });
  const itemList = buildOfferItemList(offers, heading);
  const collection = { "@context": "https://schema.org", "@type": "CollectionPage", name: heading, description, url: canonical, inLanguage: "en-ZA", isPartOf: { "@type": "WebSite", name: "Freehub", url: `${shared.CANONICAL_ORIGIN}/` } };
  const breadcrumbItems = [
    { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
    ...(category || brand ? [{ "@type": "ListItem", position: 2, name: "Offers", item: `${shared.CANONICAL_ORIGIN}/offers/` }] : []),
    { "@type": "ListItem", position: category || brand ? 3 : 2, name: qualifier || noun, item: canonical },
  ];
  const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: breadcrumbItems };
  const heroActions = type === "coupon"
    ? [{ label: "Browse all offers", href: "/offers/", className: "btn--secondary" }, { label: "Deals without codes", href: "/deals/", className: "btn--secondary" }]
    : type === "deal"
      ? [{ label: "Browse all offers", href: "/offers/", className: "btn--secondary" }, { label: "Coupon codes", href: "/coupons/", className: "btn--secondary" }]
      : [{ label: "Coupon codes", href: "/coupons/", className: "btn--secondary" }, { label: "Deals without codes", href: "/deals/", className: "btn--secondary" }];
  const resultLabel = isTypedHub ? (type === "coupon" ? "coupon code" : "deal") : "offer";
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(heading)} | Freehub</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="${indexable ? "index, follow, max-image-preview:large" : "noindex, follow"}" />
    <link rel="canonical" href="${escapeAttribute(canonical)}" /><link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" /><meta property="og:title" content="${escapeAttribute(heading)}" /><meta property="og:description" content="${escapeAttribute(description)}" /><meta property="og:url" content="${escapeAttribute(canonical)}" />
    <script type="application/ld+json">${escapeScript(JSON.stringify(collection))}</script>
    <script type="application/ld+json">${escapeScript(JSON.stringify(breadcrumb))}</script>
    ${itemList ? `<script type="application/ld+json">${escapeScript(JSON.stringify(itemList))}</script>` : ""}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />${indexable ? GUEST_ADS_SCRIPT : ""}
    ${renderGoogleTagManagerHead(`{ page_type: 'offer_collection', offer_type: '${type}' }`)}${renderMetaPixelHead()}
  </head>
  <body>${renderGoogleTagManagerNoScript()}${renderMetaPixelNoScript()}<div class="site-shell">
    ${renderTopNavigation({ active: "offers" })}
    ${renderModernHero({ className: "hero--utility hero--offers", mascotPose: "browse", mascotHidden: offers.length === 0, eyebrow: type === "coupon" ? "Verified coupon codes" : type === "deal" ? "Checked deals" : "South African savings portal", heading, intro: description, actions: heroActions, trustItems: ["South Africa focused", "Checked regularly", "Clear link disclosures"] })}
    <main id="main-content" class="main-content offer-page">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span>${category || brand ? '<a href="/offers/">Offers</a><span aria-hidden="true">/</span>' : ""}<span aria-current="page">${escapeHtml(qualifier || noun)}</span></nav>
      <section class="offer-trust" aria-label="How coupons and deals are organised"><strong>Coupons use codes; deals do not.</strong> We separate code-based coupons from ordinary promotions, then link you to the source to check the final price and terms.</section>
      ${GROCERY_PAGES.length && !brand && (!category || category === "groceries") ? '<section class="offer-trust"><strong>Plan a cheaper grocery shop.</strong> <a href="/grocery-savings/">Explore Grocery Savings: store guides and price-checked finds →</a></section>' : ""}
      ${offers.length ? `<p class="offer-results">Showing ${offers.length} verified ${offers.length === 1 ? resultLabel : `${resultLabel}s`}</p><div class="offer-grid">${offers.map(renderOfferCard).join("\n")}</div>` : `<section class="state-card">${renderMascot("recover")}<p class="state-card__title">No verified ${noun.toLowerCase()} listed yet</p><p class="state-card__text">No offer is published until its source, terms and coupon code, when needed, have been checked.</p></section>`}
      ${!category && !brand ? renderOfferTaxonomyLinks(offers) : ""}
      ${!category && !brand ? renderOfferContributionPanel() : ""}
    </main>${renderSiteFooter()}</div><script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>`;
}

function renderOfferTaxonomyLinks(offers) {
  const categories = [...new Set(offers.map((offer) => offer.category))].sort();
  const brands = [...new Map(offers.map((offer) => [offer.brandSlug, offer.brand])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  if (categories.length === 0 && brands.length === 0) return "";
  return `<section class="offer-taxonomy" aria-label="Browse offers"><div><h2>Browse by category</h2>${categories.map((category) => `<a href="${escapeAttribute(getOfferCollectionPath({ category }))}">${escapeHtml(getOfferCategoryLabel(category))}</a>`).join("")}</div><div><h2>Browse by brand</h2>${brands.map(([brandSlug, brand]) => `<a href="${escapeAttribute(getOfferCollectionPath({ brandSlug }))}">${escapeHtml(brand)}</a>`).join("")}</div></section>`;
}

function renderOfferContributionPanel() {
  return `<section class="offer-contribute" aria-labelledby="offerContributeTitle">
            <div>
              <p class="section-kicker">Help keep Freehub current</p>
              <h2 id="offerContributeTitle">Found a coupon or deal we should check?</h2>
              <p>Send the official source and key conditions. Every tip stays private until Freehub has reviewed it.</p>
            </div>
            <a class="btn btn--primary" href="/submit-an-offer/">Submit an offer for review</a>
          </section>`;
}

function renderOfferFeedbackPanel(offer) {
  const prompt = offer.type === "coupon" ? "Did this coupon work?" : "Was this deal still available?";
  const fallbackSubject = encodeURIComponent(`Offer report: ${offer.brand} - ${offer.title}`);
  const fallbackBody = encodeURIComponent(`Offer: ${offer.title}\nFreehub page: ${shared.CANONICAL_ORIGIN}${offerData.getOfferPath(offer)}\n\nWhat changed:\n`);
  return `<section class="offer-feedback" data-offer-feedback data-offer-id="${escapeAttribute(offer.id)}" data-offer-type="${escapeAttribute(offer.type)}" data-offer-brand="${escapeAttribute(offer.brand)}" data-offer-title="${escapeAttribute(offer.title)}" aria-labelledby="offerFeedbackTitle">
            <div class="offer-feedback__intro">
              <p class="section-kicker">Community check</p>
              <h2 id="offerFeedbackTitle">${escapeHtml(prompt)}</h2>
              <p>Your answer helps Freehub decide what to recheck. It does not change the public verification status automatically.</p>
            </div>
            <div class="offer-feedback__controls">
              <div class="offer-feedback__votes" role="group" aria-label="${escapeAttribute(prompt)}">
                <button class="btn btn--secondary offer-feedback__vote" type="button" data-offer-feedback-result="worked" aria-pressed="false">Yes, it worked</button>
                <button class="btn btn--secondary offer-feedback__vote" type="button" data-offer-feedback-result="changed" aria-pressed="false">No, something changed</button>
              </div>
              <p class="submission-form__status" data-offer-feedback-status aria-live="polite"></p>
              <details class="offer-feedback__report" data-offer-report>
                <summary>Report a problem with this offer</summary>
                <div class="offer-feedback__report-body">
                  <form class="submission-form" data-offer-report-form>
                    <label>
                      <span>What changed?</span>
                      <select name="issueType" required>
                        <option value="">Select one</option>
                        <option value="code-rejected">Coupon code was rejected</option>
                        <option value="offer-ended">Offer appears to have ended</option>
                        <option value="discount-changed">Discount or price changed</option>
                        <option value="requirements-changed">Requirements or exclusions changed</option>
                        <option value="broken-link">Official link is broken</option>
                        <option value="other">Something else</option>
                      </select>
                    </label>
                    <label>
                      <span>What did you notice? <small>(optional)</small></span>
                      <textarea name="details" rows="3" maxlength="800" placeholder="Please do not include account, payment or personal information."></textarea>
                    </label>
                    <div class="submission-form__actions">
                      <button class="btn btn--primary" type="submit">Prepare Email Report</button>
                      <p class="submission-form__status" data-contribution-status aria-live="polite"></p>
                    </div>
                  </form>
                  <div class="offer-email-actions" data-email-actions hidden>
                    <a class="btn btn--primary" data-email-draft href="mailto:hello@freehub.co.za">Open Email Draft</a>
                    <button class="btn btn--secondary" type="button" data-copy-contribution>Copy Report</button>
                    <label data-copy-fallback hidden>
                      <span>Copy these report details</span>
                      <textarea data-copy-text rows="8" readonly></textarea>
                    </label>
                  </div>
                  <p class="offer-feedback__privacy">The report is prepared on your device and is sent only if you choose Send in your email app. <a href="mailto:hello@freehub.co.za?subject=${fallbackSubject}&amp;body=${fallbackBody}">Email Freehub directly</a>.</p>
                </div>
              </details>
            </div>
          </section>`;
}

function writeResourceGuidePages() {
  const slugs = new Set(RESOURCE_GUIDES.map(({ resource }) => resource.detailSlug));
  removeStaleSlugDirectories(path.join(ROOT_DIR, "resources"), slugs, "resource detail");
  removeStaleSlugDirectories(path.join(ROOT_DIR, "out", "resources"), slugs, "resource exit");
  const renderer = createResourceGuideRenderer({
    escapeHtml, escapeAttribute, escapeScript, formatDate: shared.formatDate,
    canonicalOrigin: shared.CANONICAL_ORIGIN, defaultSocialImage: shared.DEFAULT_OG_IMAGE,
    images: listingImages, stylesheetHref: getStylesheetHref("/"),
    guestAdsScript: GUEST_ADS_SCRIPT, outboundHandoffScript: OUTBOUND_HANDOFF_SCRIPT,
    renderTopNavigation, renderModernHero, renderSiteFooter, renderDatacostPromo,
    renderHeroImage: resource => renderListingHeroImage(resource).replace(">Image source<", ">Provider information<"), renderFaq: renderTrustFaqSection,
    renderAnalyticsHead: (pageType, resource) => renderGoogleTagManagerHead(`{ page_type: ${escapeScript(JSON.stringify(pageType))}, content_id: ${escapeScript(JSON.stringify(resource.id))} }`) + renderMetaPixelHead(),
    renderAnalyticsBody: () => renderGoogleTagManagerNoScript() + renderMetaPixelNoScript(),
  });
  for (const guide of RESOURCE_GUIDES) {
    for (const [route, html] of [[getResourceDetailPath(guide.resource), renderer.renderDetail(guide)], [getResourceExitPath(guide.resource), renderer.renderExit(guide)]]) {
      const directory = path.join(ROOT_DIR, route);
      fs.mkdirSync(directory, { recursive: true });
      writeGeneratedFile(path.join(directory, "index.html"), html);
    }
  }
}

function renderListingHeroImage(listing) {
  const image = listingImages[listing.id];
  if (!image) return "";
  return `<figure class="listing-hero-image"><img src="${escapeAttribute(image.src)}" width="${image.width}" height="${image.height}" alt="${escapeAttribute(image.alt)}" loading="lazy" decoding="async" /><figcaption>${escapeHtml(image.caption)}${image.sourcePage ? ` <a href="${escapeAttribute(image.sourcePage)}" target="_blank" rel="noopener noreferrer">Image source</a>` : ""}</figcaption></figure>`;
}

function renderOfferDetailPage(offer) {
  const groceryPrice = grocery.getGroceryPrices([offer], { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO })[0];
  if (GROCERY_PAGES.length && groceryPrice) return getGroceryRenderer().renderOffer(groceryPrice);
  const detailPath = offerData.getOfferPath(offer);
  const canonical = `${shared.CANONICAL_ORIGIN}${detailPath}`;
  const noun = offer.type === "coupon" ? "Coupon" : "Deal";
  const disclosure = offer.sponsored ? "Paid placement" : offer.affiliate ? "Affiliate link" : "Not sponsored";
  const pageSchema = { "@context": "https://schema.org", "@type": "WebPage", name: offer.title, description: offer.summary, url: canonical, inLanguage: "en-ZA", dateModified: offer.updatedAt, isPartOf: { "@type": "WebSite", name: "Freehub", url: `${shared.CANONICAL_ORIGIN}/` }, about: { "@type": "Thing", name: `${offer.brand} ${noun.toLowerCase()}` } };
  const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
    { "@type": "ListItem", position: 2, name: `${noun}s`, item: `${shared.CANONICAL_ORIGIN}/${offer.type === "coupon" ? "coupons" : "deals"}/` },
    { "@type": "ListItem", position: 3, name: offer.title, item: canonical },
  ] };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(offer.title)} | Freehub</title><meta name="description" content="${escapeAttribute(offer.summary)}" /><meta name="robots" content="index, follow, max-image-preview:large" /><link rel="canonical" href="${escapeAttribute(canonical)}" /><link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" /><meta property="og:title" content="${escapeAttribute(offer.title)}" /><meta property="og:description" content="${escapeAttribute(offer.summary)}" /><meta property="og:url" content="${escapeAttribute(canonical)}" />
    ${listingImages[offer.id] ? `<meta property="og:image" content="${escapeAttribute(shared.CANONICAL_ORIGIN + listingImages[offer.id].src)}" /><meta name="twitter:card" content="summary_large_image" /><meta name="twitter:image" content="${escapeAttribute(shared.CANONICAL_ORIGIN + listingImages[offer.id].src)}" />` : ""}
    <script type="application/ld+json">${escapeScript(JSON.stringify(pageSchema))}</script><script type="application/ld+json">${escapeScript(JSON.stringify(breadcrumb))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />${GUEST_ADS_SCRIPT}${renderGoogleTagManagerHead(`{ page_type: 'offer_detail', offer_type: '${offer.type}', offer_id: ${escapeScript(JSON.stringify(offer.id))} }`)}${renderMetaPixelHead()}</head>
    <body>${renderGoogleTagManagerNoScript()}${renderMetaPixelNoScript()}<div class="site-shell">${renderTopNavigation({ active: "offers" })}
    ${renderModernHero({ className: "hero--utility hero--offers", eyebrow: `${offer.brand} ${noun.toLowerCase()}`, heading: offer.title, intro: offer.summary, trustItems: ["Source checked", `Checked ${shared.formatDate(offer.lastChecked)}`, disclosure] })}
    <main id="main-content" class="main-content offer-page"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/${offer.type === "coupon" ? "coupons" : "deals"}/">${noun}s</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(offer.title)}</span></nav>
      ${renderListingHeroImage(offer)}
      <article class="offer-detail"><div class="offer-detail__main"><p class="offer-card__brand">${escapeHtml(offer.brand)}</p><h2>${escapeHtml(offer.title)}</h2>${offer.type === "coupon" ? `<div class="offer-detail__code"><span>${offer.couponCode ? "Coupon code" : "Personal coupon"}</span><strong>${escapeHtml(offer.couponCode || offer.couponInstructions)}</strong></div>` : '<div class="offer-detail__code offer-detail__code--deal"><span>How to claim</span><strong>No coupon code needed</strong></div>'}<p>${escapeHtml(offer.summary)}</p>${editorialSections.renderListingDetails(listingEditorialDetails[offer.id])}<h2>Terms to check</h2><p>${escapeHtml(offer.terms)}</p><p><a href="${escapeAttribute(offer.termsUrl || offer.sourceUrl)}" target="_blank" rel="noopener noreferrer">Read the verified source${offer.termsUrl ? " and full terms" : ""}</a></p><a class="competition-detail__cta" href="${escapeAttribute(offerData.getOfferExitPath(offer))}" target="_blank" rel="noopener noreferrer">Go to ${escapeHtml(offer.brand)}</a><p class="competition-detail__cta-note">You will leave Freehub. Confirm eligibility, availability and terms before claiming or buying.</p></div>
      <aside class="offer-detail__facts"><h2>Offer details</h2><dl><div><dt>Type</dt><dd>${noun}</dd></div><div><dt>Category</dt><dd><a href="${escapeAttribute(getOfferCollectionPath({ category: offer.category }))}">${escapeHtml(getOfferCategoryLabel(offer.category))}</a></dd></div><div><dt>Last checked</dt><dd>${escapeHtml(shared.formatDate(offer.lastChecked))}</dd></div>${offer.expiresAt ? `<div><dt>Expires</dt><dd>${escapeHtml(shared.formatDate(offer.expiresAt))}</dd></div>` : ""}<div><dt>Link disclosure</dt><dd>${offer.sponsored ? "Paid placement" : offer.affiliate ? "Affiliate link" : "Not sponsored or affiliate"}</dd></div></dl></aside></article>
      ${renderOfferFeedbackPanel(offer)}
      <section class="offer-trust"><strong>Last checked ${escapeHtml(shared.formatDate(offer.lastChecked))}.</strong> This offer linked to ${escapeHtml(offer.brand)}'s source when reviewed. Eligibility, prices where applicable, availability and terms can change, so confirm them at the provider.</section>
    </main>${renderSiteFooter()}</div><script type="module" src="/shared/offer-contribution-ui.js"></script><script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script></body></html>`;
}

function renderOfferExitPage(offer) {
  const destination = offer.destinationUrl;
  const sourceDomain = getSafeHostname(destination);
  const rel = `noopener noreferrer${offer.affiliate || offer.sponsored ? " sponsored" : ""}`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Continue to ${escapeHtml(offer.brand)} | Freehub</title><meta name="robots" content="noindex, nofollow" /><link rel="canonical" href="${escapeAttribute(`${shared.CANONICAL_ORIGIN}${offerData.getOfferExitPath(offer)}`)}" /><link rel="icon" type="image/svg+xml" href="/favicon.svg" /><link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />${GUEST_ADS_SCRIPT}${OUTBOUND_HANDOFF_SCRIPT}</head><body><div class="site-shell">${renderTopNavigation()}<main id="main-content" class="main-content"><section class="state-card offer-exit">${renderMascot("direct")}<p class="state-card__title">You are leaving Freehub</p><p class="state-card__text">Continue to ${escapeHtml(sourceDomain)} to check current eligibility, availability and terms.${offer.affiliate ? " Freehub may earn a commission if you buy, at no extra cost to you." : ""}</p><a class="competition-detail__cta" href="${escapeAttribute(destination)}" rel="${rel}" data-offer-destination>Continue to ${escapeHtml(offer.brand)}</a><a href="${escapeAttribute(offerData.getOfferPath(offer))}">Back to offer details</a></section></main>${renderSiteFooter({ includeAuthPanel: false })}</div><script>window.FreeHubOutboundHandoff.afterGuestAdDecision(function(){var link=document.querySelector('[data-offer-destination]');if(link) window.location.replace(link.href);});</script></body></html>`;
}

function renderRelatedOffersForCompetition(competition) {
  if (!OFFERS_ENABLED || publicOffers.length === 0) return "";
  const brandSlug = shared.getBrandSlugForCompetition(competition);
  const categoryMap = { Groceries: "groceries", Tech: "electronics-appliances", Holidays: "travel" };
  const offerCategory = categoryMap[competition.category];
  const matches = publicOffers
    .filter((offer) => (brandSlug && offer.brandSlug === brandSlug) || (offerCategory && offer.category === offerCategory))
    .slice(0, 3);
  if (matches.length === 0) return "";
  return `<section class="internal-links" aria-label="Related coupons and deals">
          <p class="internal-links__title">Current coupons and deals you may find useful</p>
          <div class="internal-links__list">${matches.map((offer) => `<a class="internal-links__link" href="${escapeAttribute(offerData.getOfferPath(offer))}">${escapeHtml(offer.brand)}: ${escapeHtml(offer.title)}</a>`).join("\n")}</div>
        </section>`;
}

function writeClubPages(activeCompetitions = []) {
  writeGeneratedFile(path.join(ROOT_DIR, "shared", "airtime-dash-engine.js"), fs.readFileSync(path.join(ROOT_DIR, "functions", "airtime-dash", "engine.js"), "utf8"));
  [
    { slug: "club", html: renderClubLandingPage() },
    { slug: path.join("play", "airtime-dash"), html: renderAirtimeDash(renderClubShell) },
    { slug: path.join("club", "dashboard"), html: renderClubDashboardPage(activeCompetitions) },
    { slug: path.join("club", "account"), html: renderClubAccountPage() },
  ].forEach((page) => {
    const outputDirectory = path.join(ROOT_DIR, page.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), page.html);
  });
}

function writeAdminPages() {
  [
    { slug: path.join("admin", "referrals"), html: renderReferralAdminPage() },
    { slug: path.join("admin", "airtime-dash"), html: renderAirtimeDashAdmin(renderClubShell) },
  ].forEach((page) => {
    const outputDirectory = path.join(ROOT_DIR, page.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), page.html);
  });
}

function writeReferAndWinPages() {
  [
    { slug: "refer-and-win", html: renderReferAndWinPage() },
    { slug: path.join("refer-and-win", "terms"), html: renderReferAndWinTermsPage() },
  ].forEach((page) => {
    const outputDirectory = path.join(ROOT_DIR, page.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), page.html);
  });
}

function getStylesheetHref(assetPath = "/") {
  return `${assetPath}styles.css?v=${CSS_ASSET_VERSION}`;
}

function renderGoogleTagManagerHead(contextExpression = "{}") {
  return `<!-- Google Tag Manager -->
    <script>
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(${contextExpression});
      function gtag(){dataLayer.push(arguments);}
      // Separate New York reporting property for Journey; retain existing GTM analytics.
      gtag('js', new Date());
      gtag('config', '${JOURNEY_GA4_MEASUREMENT_ID}');
      (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
      new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
      j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
      'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
      })(window,document,'script','dataLayer','${GOOGLE_TAG_MANAGER_ID}');
    </script>
    <!-- End Google Tag Manager -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=${JOURNEY_GA4_MEASUREMENT_ID}"></script>`;
}

function renderGoogleTagManagerNoScript() {
  return `<!-- Google Tag Manager (noscript) -->
    <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${GOOGLE_TAG_MANAGER_ID}"
    height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
    <!-- End Google Tag Manager (noscript) -->`;
}

function renderMetaPixelHead() {
  return `<!-- Facebook Pixel Code -->
    <script>
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)}(window, document,'script','https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', '${META_PIXEL_ID}');
      fbq('track', 'PageView');
    </script>
    <!-- End Facebook Pixel Code -->`;
}

function renderMetaPixelNoScript() {
  return `<!-- Facebook Pixel Code (noscript) -->
    <noscript><img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1" alt="" /></noscript>
    <!-- End Facebook Pixel Code (noscript) -->`;
}

const CATEGORY_FALLBACK_STYLES = {
  Cash: { start: "#0f766e", end: "#14b8a6", accent: "#99f6e4" },
  Cars: { start: "#1d4ed8", end: "#60a5fa", accent: "#dbeafe" },
  Holidays: { start: "#c2410c", end: "#fb923c", accent: "#ffedd5" },
  Tech: { start: "#4338ca", end: "#818cf8", accent: "#e0e7ff" },
  Vouchers: { start: "#be123c", end: "#fb7185", accent: "#ffe4e6" },
  Groceries: { start: "#166534", end: "#4ade80", accent: "#dcfce7" },
  Experiences: { start: "#7c3aed", end: "#c084fc", accent: "#f3e8ff" },
  Sports: { start: "#047857", end: "#34d399", accent: "#d1fae5" },
  Lifestyle: { start: "#7c2d12", end: "#fb923c", accent: "#ffedd5" },
};
const CATEGORY_FALLBACK_IMAGES = {
  Cars: "https://images.unsplash.com/photo-1493238792000-8113da705763?auto=format&fit=crop&w=1600&q=80",
  Cash: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1600&q=80",
  Holidays: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80",
  Tech: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1600&q=80",
  Vouchers: "https://images.unsplash.com/photo-1607082349566-187342175e2f?auto=format&fit=crop&w=1600&q=80",
  Groceries: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1600&q=80",
  Experiences: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1600&q=80",
  Sports: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1600&q=80",
  Lifestyle: "https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?auto=format&fit=crop&w=1600&q=80",
};

function getCompetitionImageUrl(competition) {
  if (competition && competition.image) {
    return competition.image;
  }

  if (competition && competition.imageFallback) {
    return competition.imageFallback;
  }

  return getBrandAssociatedImage(competition) || buildBrandFallbackImage(competition || {});
}

function getMetadataImageUrl(competition) {
  if (competition && competition.image) {
    return competition.image;
  }

  if (competition && competition.imageFallback) {
    return competition.imageFallback;
  }

  const brandImage = getBrandAssociatedImage(competition);
  return brandImage || buildBrandFallbackImage(competition || {});
}

function getCollectionMetadataImageUrl(competitions) {
  const firstCompetitionWithImage = competitions.find((competition) => competition.image);
  return getMetadataImageUrl(firstCompetitionWithImage);
}

function buildBrandFallbackImage(competition) {
  const category = competition.category || "Competition";
  return CATEGORY_FALLBACK_IMAGES[category] || shared.DEFAULT_OG_IMAGE;
}

function splitBrandLines(brand) {
  const words = brand.split(/\s+/).filter(Boolean);

  if (words.length <= 2) {
    return [brand, ""];
  }

  const midpoint = Math.ceil(words.length / 2);
  return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
}

function buildBrandImageLookup(competitions) {
  const lookup = new Map();

  competitions.forEach((competition) => {
    if (!competition || !competition.image) {
      return;
    }

    const sourceDomainKey = normalizeImageLookupKey(competition.sourceDomain);
    const brandKey = normalizeImageLookupKey(competition.brand);

    if (sourceDomainKey && !lookup.has(sourceDomainKey)) {
      lookup.set(sourceDomainKey, competition.image);
    }

    if (brandKey && !lookup.has(brandKey)) {
      lookup.set(brandKey, competition.image);
    }
  });

  return lookup;
}

function getBrandAssociatedImage(competition) {
  if (!competition) {
    return "";
  }

  const sourceDomainKey = normalizeImageLookupKey(competition.sourceDomain);
  if (sourceDomainKey && brandImageLookup.has(sourceDomainKey)) {
    return brandImageLookup.get(sourceDomainKey);
  }

  const brandKey = normalizeImageLookupKey(competition.brand);
  if (brandKey && brandImageLookup.has(brandKey)) {
    return brandImageLookup.get(brandKey);
  }

  return "";
}

function normalizeImageLookupKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

function isEndingSoonHub(routeContext) {
  return routeContext.type === "hub" && routeContext.slug === "competitions-ending-soon";
}

function isWinACarHub(routeContext) {
  return routeContext.type === "hub" && routeContext.slug === "win-a-car";
}

function isFreeCompetitionsHub(routeContext) {
  return routeContext.type === "hub" && routeContext.slug === "free-competitions";
}

function isFlagshipSeoHub(routeContext) {
  return isEndingSoonHub(routeContext) || isWinACarHub(routeContext);
}

function renderUpdatedNotice() {
  return `<p class="hero__updated">Compiled ${escapeHtml(shared.formatDate(BUILD_DATE_ISO))} · South African dates. Source checks are shown on each listing.</p>`;
}

function renderStudentAdBreak() {
  // Mediavine manages placements; previous provider containers are retired.
  return "";
}

function renderEditorialBanner() {
  // Mediavine manages placements; previous provider containers are retired.
  return "";
}

function renderEditorialAdStyles(slug) {
  return EDITORIAL_BANNER_GUIDES.has(slug) ? '<link rel="stylesheet" href="/assets/editorial-guide-ads.css?v=20260907" />' : "";
}

function renderGuestAdSlot() {
  // Mediavine manages placements; previous provider containers are retired.
  return "";
}

function renderHeroActions(actions = []) {
  if (!Array.isArray(actions) || actions.length === 0) {
    return "";
  }

  const normalizedActions = actions.some((action) => action.href === WHATSAPP_CHANNEL_URL)
    ? actions
    : [
        ...actions,
        {
          label: "Follow FreeHub on WhatsApp",
          href: WHATSAPP_CHANNEL_URL,
          className: "btn--whatsapp",
          target: "_blank",
          rel: "noopener noreferrer",
          attributes: 'data-whatsapp-placement="hero"',
        },
      ];

  return `<div class="hero__actions">
              ${normalizedActions
                .map((action) => {
                  const className = action.className || "btn--secondary";
                  const target = action.target ? ` target="${escapeAttribute(action.target)}"` : "";
                  const rel = action.rel ? ` rel="${escapeAttribute(action.rel)}"` : "";
                  const extraAttributes = action.attributes ? ` ${action.attributes}` : "";

                  const href = action.href == null ? "" : ` href="${escapeAttribute(action.href)}"`;
                  return `<a class="btn ${escapeAttribute(className)}"${href}${target}${rel}${extraAttributes}>${escapeHtml(action.label)}</a>`;
                })
                .join("\n              ")}
            </div>`;
}

function renderTrustRow(items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    return "";
  }

  return `<div class="trust-row" aria-label="Trust signals">
              ${items.map((item) => `<span class="trust-row__item">${escapeHtml(item)}</span>`).join("\n              ")}
            </div>`;
}

function renderModernHero({
  className = "",
  eyebrow = "Freehub discovery",
  heading,
  intro,
  headingId = "",
  introId = "",
  updatedMarkup = "",
  actions = [],
  trustItems = [],
  previewMarkup = "",
  mascotPose = "",
  mascotHidden = false,
  mascotAlt = "",
  mascotCaption = "",
}) {
  const headingAttribute = headingId ? ` id="${escapeAttribute(headingId)}"` : "";
  const introAttribute = introId ? ` id="${escapeAttribute(introId)}"` : "";
  const safeClassName = className ? ` ${className}` : "";
  const updatedSection = updatedMarkup ? `\n            ${updatedMarkup}` : "";
  const actionsMarkup = renderHeroActions(actions);
  const actionsSection = actionsMarkup ? `\n            ${actionsMarkup}` : "";
  const trustMarkup = renderTrustRow(trustItems);
  const trustSection = trustMarkup ? `\n            ${trustMarkup}` : "";
  const previewSection = previewMarkup ? `\n          ${previewMarkup}` : "";

  return `<header class="hero hero--collection hero--modern${safeClassName}">
        <div class="hero__layout">
          <div class="hero__copy${mascotPose ? " mascot-intro" : ""}">
            ${mascotPose ? renderMascot(mascotPose, { heading: true, hidden: mascotHidden, alt: mascotAlt }) : ""}
            <p class="eyebrow">${escapeHtml(eyebrow)}</p>
            <h1${headingAttribute}>${escapeHtml(heading)}</h1>
            <p class="hero__text"${introAttribute}>${escapeHtml(intro)}</p>${mascotCaption ? `<p class="hero__text">${escapeHtml(mascotCaption)}</p>` : ""}${updatedSection}${actionsSection}${trustSection}
          </div>${previewSection}
        </div>
      </header>`;
}

function renderCollectionHero(routeContext, pageCopy, competitions) {
  if (promotions.replacesLegacy(routeContext.path)) {
    return `<header class="hero hero--catalogue mascot-intro fh-competition-hero">${renderMascot("browse", { heading: true, hidden: competitions.length === 0 })}<h1 id="pageTitle">${escapeHtml(pageCopy.heading)}</h1><p id="pageIntro">Compare prizes, entry costs and deadlines. Open a listing for the official entry rules.</p>${renderUpdatedNotice()}<details class="fh-competition-context"><summary>About these competitions</summary><p>${escapeHtml(pageCopy.intro)}</p><p><a href="/competitions/">All competitions</a> · <a href="/competition-entry-cost-labels/">Entry cost guide</a></p></details></header>`;
  }
  if (routeContext.type === "category" || (routeContext.type === "hub" && routeContext.slug === "competitions")) {
    return `<header class="hero hero--catalogue mascot-intro">${renderMascot("browse", { heading: true, hidden: competitions.length === 0 })}<h1 id="pageTitle">${escapeHtml(pageCopy.heading)}</h1><p id="pageIntro">Compare prizes, costs and deadlines, then check the official entry rules.</p>${renderUpdatedNotice()}</header>`;
  }
  const flagship = isFlagshipSeoHub(routeContext);
  const actions = flagship ? getFlagshipHeroActions(routeContext) : getCollectionHeroActions(routeContext);
  const trustItems = flagship ? getFlagshipTrustItems(routeContext) : getCollectionTrustItems(routeContext, competitions);
  const previewCopy = getCollectionPreviewCopy(routeContext, pageCopy);
  const previewCompetitions =
    routeContext.type === "category" && routeContext.slug === "vouchers"
      ? competitions.filter((competition) => shared.getEntryCostLabel(competition) !== "Entry requirements unclear")
      : competitions;
  const previewMarkup = renderHeroPreviewPanel(previewCompetitions, {
    title: previewCopy.title,
    intro: previewCopy.intro,
    className: "hero-preview-panel--collection",
  });
  const className = [
    flagship ? "hero--flagship" : "hero--standard",
    previewMarkup ? "hero--with-preview" : "hero--no-preview",
    routeContext.slug ? `hero--${routeContext.slug}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return renderModernHero({
    className,
    mascotPose: "browse",
    mascotHidden: competitions.length === 0,
    eyebrow: "Freehub discovery",
    heading: pageCopy.heading,
    intro: pageCopy.intro,
    headingId: "pageTitle",
    introId: "pageIntro",
    updatedMarkup: renderUpdatedNotice(),
    actions,
    trustItems,
    previewMarkup,
  });
}

function getCollectionHeroActions(routeContext) {
  if (routeContext.type === "category" && routeContext.slug === "vouchers") {
    const actions = [];
    if (getCurrentVoucherResources().length > 0) {
      actions.push({ label: "Current Voucher Offers", href: "#current-voucher-offers", className: "btn--primary" });
    }
    actions.push(
      { label: "Free-entry Prize Draws", href: "#free-entry-vouchers", className: actions.length ? "btn--secondary" : "btn--primary" },
      { label: "All Voucher Listings", href: "#competitionsGrid", className: "btn--secondary" }
    );
    return actions;
  }

  const actions = [{ label: "View Listings", href: "#competitionsGrid", className: "btn--primary" }];

  if (routeContext.type !== "hub" || routeContext.slug !== "competitions") {
    actions.push({ label: "All Competitions", href: "/competitions/", className: "btn--secondary" });
  }

  if (routeContext.type === "category") {
    actions.push({ label: "Ending Soon", href: "/competitions-ending-soon/", className: "btn--secondary" });
  }

  if (routeContext.type === "brand") {
    actions.push({ label: "Browse Brands", href: "/brands/", className: "btn--secondary" });
  }

  if (routeContext.type === "vertical") {
    actions.push({ label: "Entry Cost Guide", href: "/competition-entry-cost-labels/", className: "btn--secondary" });
  }

  return actions.slice(0, 3);
}

function getCollectionTrustItems(routeContext, competitions = []) {
  if (routeContext.type === "vertical") {
    return [`${competitions.length} live competitions`, "Official source links", "Freehub is not the promoter"];
  }

  if (routeContext.type === "brand") {
    return ["Active brand page", "Official source links", "Freehub is not the promoter"];
  }

  if (routeContext.type === "category") {
    if (routeContext.slug === "vouchers") {
      const freeEntryCount = competitions.filter(
        (competition) => shared.getEntryCostLabel(competition) === "Free entry"
      ).length;
      const accountLinkedNoPurchaseCount = competitions.filter(
        (competition) =>
          shared.getEntryCostLabel(competition) === "Account required" && competition.purchaseRequired === false
      ).length;
      const voucherResourceCount = getCurrentVoucherResources().length;
      return [
        `${voucherResourceCount} checked reward routes`,
        `${freeEntryCount} unrestricted free-entry draws`,
        `${accountLinkedNoPurchaseCount} no-purchase, account-linked draws`,
        `${competitions.length} current voucher competitions`,
      ];
    }

    return ["Published listings", "Official source links", "Freehub is not the promoter"];
  }

  if (routeContext.type === "tag") {
    return ["Filtered active listings", "Official source links", "Freehub does not collect entries"];
  }

  return ["Published competitions", "Official source links", "Freehub is not the promoter"];
}

function getCollectionPreviewCopy(routeContext, pageCopy) {
  if (isWinACarHub(routeContext)) {
    return {
      title: "Vehicle Prize Watch",
      intro: "Published car and vehicle prizes with official entry routes.",
    };
  }

  if (isEndingSoonHub(routeContext)) {
    return {
      title: "Closing Soon Watch",
      intro: "Nearest active deadlines from the current Freehub data.",
    };
  }

  if (routeContext.type === "category") {
    return {
      title: `${pageCopy.heading} Watch`,
      intro: "Active listings from this category with prize, deadline and entry cues.",
    };
  }

  if (routeContext.type === "brand") {
    return {
      title: "Brand Prize Watch",
      intro: "Current published competitions from this brand or promoter.",
    };
  }

  if (routeContext.type === "vertical") {
    return {
      title: "Live Listings Watch",
      intro: "Current matches from active published Freehub data.",
    };
  }

  return {
    title: "Prize Watch",
    intro: "Active listings worth checking before you click through.",
  };
}

function getFlagshipHeroActions(routeContext) {
  if (isWinACarHub(routeContext)) {
    return [
      { label: "View Car Competitions", href: "#competitionsGrid", className: "btn--primary" },
      { label: "Free Entry Picks", href: "/free-competitions/", className: "btn--secondary" },
    ];
  }

  return [
    { label: "View Closing Soon", href: "#competitionsGrid", className: "btn--primary" },
    { label: "All Competitions", href: "/competitions/", className: "btn--secondary" },
  ];
}

function getFlagshipTrustItems(routeContext) {
  if (isWinACarHub(routeContext)) {
    return ["Published listings", "Vehicle prize focus", "Freehub is not the promoter"];
  }

  return ["Active listings only", "Sorted by closing date", "Official source links"];
}

function renderHubIntroEditorial(routeContext) {
  if (isEndingSoonHub(routeContext)) {
    return `<section class="seo-copy-block seo-copy-block--intro" aria-label="About competitions ending this week">
          <h2 class="seo-copy-block__title">Current competitions ending this week</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              <p>This page is built for South African competitions with near deadlines. Listings are sorted by closing date so the most urgent opportunities appear first.</p>
              <p>Freehub sources listing details from official promoter pages where available, including the entry route, closing date, prize type and any visible cost signal. Freehub does not run the competitions, collect entries, choose winners or process payments.</p>
              <p>Some competitions may require purchases, receipts, app installs, paid tickets, accounts, loyalty cards or other qualifying actions. Needs-verification and expired listings are kept out of this page, but you should still confirm the full terms on the official promoter source before entering.</p>
            </section>
          </div>
        </section>`;
  }

  if (isWinACarHub(routeContext)) {
    return `<section class="seo-copy-block seo-copy-block--intro" aria-label="About win a car competitions">
          <h2 class="seo-copy-block__title">Current South African vehicle giveaways in one place</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              <p>This hub lists current South African car competitions, vehicle giveaways and win-a-car promotions from official promoter sources. Only active published listings are shown here, sorted by closing date so nearer deadlines are easier to spot.</p>
              <p>Freehub is not the promoter and does not collect entries, sell tickets, choose winners or handle prize delivery. We organise the listing details and link you to the official promoter so you can check the vehicle model, entry method, cost, draw rules and closing date before entering.</p>
            </section>
          </div>
        </section>`;
  }

  if (isFreeCompetitionsHub(routeContext)) {
    return `<section class="seo-copy-block seo-copy-block--intro" aria-label="About free competitions">
          <h2 class="seo-copy-block__title">No-purchase competitions from official sources</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              <p>This page is for current South African competitions and giveaways that do not require a product purchase, minimum spend or paid ticket to enter. Listings must pass Freehub's strict free-entry filter before appearing here.</p>
              <p>Some free competitions still use an online form, WhatsApp message, social media action, radio entry, survey, quote request or account sign-in where the official terms allow it. Freehub does not run these competitions or collect entries; use the official promoter link on each listing to enter.</p>
            </section>
          </div>
        </section>`;
  }

  return "";
}

function renderVerticalEditorial(routeContext) {
  if (routeContext.type !== "vertical") {
    return "";
  }

  const verticalPage = routeContext.verticalPage;
  const paragraphs = Array.isArray(verticalPage.explainerParagraphs) ? verticalPage.explainerParagraphs : [];

  return `<section class="seo-copy-block seo-copy-block--intro" aria-label="${escapeAttribute(verticalPage.explainerHeading)}">
          <h2 class="seo-copy-block__title">${escapeHtml(verticalPage.explainerHeading)}</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              ${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n              ")}
              ${GROCERY_PAGES.length && ["win-grocery-vouchers-south-africa", "supermarket-competitions-south-africa"].includes(verticalPage.slug) ? '<p>Looking to reduce your shopping bill? <a href="/grocery-savings/">Explore Grocery Savings</a> for discount stores, checked pack prices and delivery information.</p>\n              ' : ""}<p>Freehub summarises competitions and links to official promoter pages. Always confirm the final rules on the promoter's website.</p>
            </section>
          </div>
        </section>`;
}

function renderVerticalChecklist(routeContext) {
  if (routeContext.type !== "vertical") {
    return "";
  }

  const checklist = Array.isArray(routeContext.verticalPage.checklist) ? routeContext.verticalPage.checklist : [];

  if (checklist.length === 0) {
    return "";
  }

  return `<section class="seo-copy-block seo-copy-block--hub" aria-label="What to check before entering">
          <h2 class="seo-copy-block__title">What to check before entering</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              <ul class="hub-editorial__list">
                ${checklist.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n                ")}
              </ul>
            </section>
          </div>
        </section>`;
}

function renderEndingSoonEditorial(routeContext) {
  if (!isEndingSoonHub(routeContext)) {
    return "";
  }

  return `<section class="seo-copy-block seo-copy-block--hub" aria-label="Guide to competitions ending soon">
          <h2 class="seo-copy-block__title">How to use competitions ending this week</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section">
              <h3>Why ending-soon competitions matter</h3>
              <p>Competition entry forms often close at a fixed date and time, and some promoters remove the form as soon as the deadline passes. Checking closing-soon listings first helps you avoid missing current competitions while they are still open.</p>
              <p>This page keeps the focus on published, non-expired listings. For the full active index, browse the wider <a href="/competitions/">competitions</a> hub.</p>
              <p>If you want a narrower starting point, compare <a href="/free-competitions/">free competitions</a>, <a href="/purchase-required-competitions/">purchase required competitions</a>, <a href="/win-a-car/">win-a-car competitions</a>, or category pages for <a href="/category/cash/">cash</a>, <a href="/category/vouchers/">vouchers</a>, <a href="/category/holidays/">holidays</a> and <a href="/category/tech/">tech</a>.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>What to check before entering</h3>
              <ul class="hub-editorial__list">
                <li>Confirm the closing date, closing time and timezone on the official promoter page.</li>
                <li>Check eligibility, age limits, regional limits, purchase rules and how winners are contacted.</li>
                <li>Use the official promoter link from each Freehub listing instead of unofficial social comments or copied forms.</li>
                <li>Use the <a href="/competition-closing-date-checklist/">competition closing date checklist</a> when a deadline is close.</li>
              </ul>
            </section>
            <section class="hub-editorial__section">
              <h3>Understanding entry labels</h3>
              <ul class="hub-editorial__list">
                <li><strong>Free entry:</strong> no required product purchase or paid ticket is shown in the listing.</li>
                <li><strong>Purchase required:</strong> you may need a qualifying product, minimum spend, receipt or proof of purchase.</li>
                <li><strong>Paid entry:</strong> the promotion appears to require a paid ticket, raffle entry or similar paid participation.</li>
                <li><strong>App required:</strong> entry is completed through the promoter's official app or app-linked flow.</li>
                <li><strong>Till slip required:</strong> keep the receipt because it may be needed for entry validation or prize claims.</li>
                <li><strong>Account required:</strong> you may need a promoter, retailer, loyalty or platform account before entry.</li>
              </ul>
              <p>For a fuller breakdown, read the <a href="/competition-entry-cost-labels/">competition entry cost labels guide</a>.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>How Freehub verifies competitions</h3>
              <p>Freehub checks that a listing has enough source information to publish, including a promoter source, closing date, prize cue and entry method where available. Listings that are unclear can be held for verification instead of appearing on public hub pages.</p>
              <p>Verification does not mean Freehub runs the competition or guarantees the prize. The official promoter remains responsible for entries, winner selection and prize fulfilment. Read more about <a href="/how-we-verify-competitions/">how Freehub checks listings</a>.</p>
            </section>
          </div>
        </section>`;
}

function renderWinACarEditorial(routeContext) {
  if (!isWinACarHub(routeContext)) {
    return "";
  }

  return `<section class="seo-copy-block seo-copy-block--hub" aria-label="Guide to win a car competitions">
          <h2 class="seo-copy-block__title">How to compare car competitions</h2>
          <div class="seo-copy-block__content hub-editorial hub-editorial--split">
            <section class="hub-editorial__section">
              <h3>How car competitions usually work</h3>
              <p>Vehicle giveaways attract strong interest because the prize is practical, high value and easy to understand. South African car competitions can include hatchbacks, SUVs, bakkies, luxury vehicles, fuel-linked prizes or cash alternatives.</p>
              <p>Promoters often use online forms, till-slip uploads, unique codes, loyalty-card swipes, finance applications, charity tickets, app tasks, social entries, WhatsApp flows or in-store product purchases. The official terms explain which entries qualify.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>Free, purchase-required and paid-entry mechanics</h3>
              <p>Free-entry car competitions usually involve an online form, account action, loyalty-card step or brand promotion. Purchase-required competitions may need a qualifying product, minimum spend, till slip, invoice or rewards-card swipe. Paid-entry competitions may use tickets, raffle-style entries or a paid campaign platform.</p>
              <p>Compare free listings with <a href="/free-competitions/">free competitions</a>, purchase mechanics with <a href="/purchase-required-competitions/">purchase required competitions</a>, or ticket mechanics with <a href="/paid-entry-competitions/">paid entry competitions</a>.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>What to check before entering</h3>
              <ul class="hub-editorial__list">
                <li>The exact vehicle model, derivative, colour, year and whether a cash alternative is offered.</li>
                <li>Whether you need a purchase, till slip, account, rewards card, app install, SMS, WhatsApp entry or paid ticket.</li>
                <li>The closing date, draw date, winner notification method and how long the promoter gives winners to respond.</li>
                <li>Whether you need a valid driver's licence, South African ID, proof of residence or a specific province or store purchase.</li>
                <li>Whether registration, licensing, insurance, delivery, collection, transfer fees, roadworthy costs, fuel or taxes are included.</li>
              </ul>
            </section>
            <section class="hub-editorial__section">
              <h3>Keep proof and read the official terms</h3>
              <p>If a car competition needs a purchase, keep the original till slip, invoice, code or app receipt until winners are announced and prizes are awarded. Promoters may reject entries if proof is missing, dated outside the campaign period or does not match the qualifying products.</p>
              <p>Read the official terms before entering because car prizes often have extra eligibility rules, including South African residency, age limits, driver's licence requirements, insurance conditions or nominated-driver rules.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>Avoid unofficial winner fees</h3>
              <p>Be careful with messages that ask for unofficial release fees, banking passwords, card PINs, remote access apps or payment to claim a car prize. If you receive a winner message, verify it through the promoter's official website or support channel before responding.</p>
              <p>You can also compare urgent vehicle listings on <a href="/competitions-ending-soon/">competitions ending soon</a>, browse all <a href="/competitions/">current competitions</a>, or use related prize categories such as <a href="/win-a-car/">cars</a>, <a href="/category/cash/">cash</a> and <a href="/category/vouchers/">vouchers</a>.</p>
            </section>
          </div>
        </section>`;
}

function renderFreeCompetitionsEditorial(routeContext) {
  if (!isFreeCompetitionsHub(routeContext)) {
    return "";
  }

  return `<section class="seo-copy-block seo-copy-block--hub" aria-label="Guide to free competitions">
          <h2 class="seo-copy-block__title">How to compare free competitions</h2>
          <div class="seo-copy-block__content hub-editorial hub-editorial--split">
            <section class="hub-editorial__section">
              <h3>What free to enter means on Freehub</h3>
              <p>Looking beyond South Africa? Browse <a href="/international-competitions/">international competitions open to South Africans</a> for verified free submission routes and their eligibility requirements.</p>
              <p>Freehub treats a free competition as a listing where the available source information shows no required product purchase, paid ticket, minimum spend, till slip, subscription billing, SMS or USSD cost to enter.</p>
              <p>If the cost route is unclear, the listing should not appear on this page. Browse the homepage for broader <a href="/">free giveaways South Africa</a> intent when you want to compare free-entry, purchase-required and account-linked promotions together.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>Free entry vs purchase required</h3>
              <p>A purchase-required competition can still be legitimate, but it belongs on a different page because users must buy something, keep proof of purchase, swipe a loyalty card or meet a spend threshold. Free-entry listings should not require those actions.</p>
              <p>Compare purchase mechanics separately on <a href="/purchase-required-competitions/">purchase required competitions</a>, scan urgent deadlines on <a href="/competitions-ending-soon/">competitions ending soon</a>, or return to <a href="/">all giveaways and competitions</a> when you are not filtering by entry cost.</p>
            </section>
            <section class="hub-editorial__section">
              <h3>Common free-entry methods</h3>
              <ul class="hub-editorial__list">
                <li>Online forms on the promoter's official website.</li>
                <li>WhatsApp prompts or social media actions where the official source confirms the route.</li>
                <li>Radio entries, surveys, quote requests or skill entries that do not require a purchase.</li>
                <li>App or account forms only where the entry is clearly free and not materially conditional or unclear.</li>
              </ul>
            </section>
            <section class="hub-editorial__section">
              <h3>What to check before entering</h3>
              <ul class="hub-editorial__list">
                <li>Confirm the promoter, prize, closing date, winner contact method and eligibility rules.</li>
                <li>Check whether standard data, platform access, age, region, account or privacy terms apply.</li>
                <li>Use the official promoter link rather than copied forms, comment threads or unofficial messages.</li>
                <li>Read the official terms even when the listing is marked free entry.</li>
              </ul>
            </section>
            <section class="hub-editorial__section">
              <h3>Avoid unofficial winner fees</h3>
              <p>A free competition should not require unofficial release fees, banking passwords, card PINs or remote access apps to claim a prize. Verify any winner message through the promoter's official website or support channel before responding.</p>
              <p>Freehub does not collect entries, choose winners or manage prize fulfilment. You can also browse related prize categories such as <a href="/category/cash/">cash</a>, <a href="/category/vouchers/">vouchers</a>, <a href="/category/tech/">tech</a> and <a href="/category/holidays/">holidays</a>.</p>
            </section>
          </div>
        </section>`;
}

function renderDeadlineBuckets(routeContext, competitions) {
  if (!isEndingSoonHub(routeContext)) {
    return "";
  }

  const bucketDefinitions = [
    {
      title: "Closing today",
      description: "Last-day competitions to check first.",
      filter: (competition) => getBuildDaysUntilClosing(competition.closingDate) === 0,
    },
    {
      title: "Closing tomorrow",
      description: "Near-deadline competitions with one more day to review.",
      filter: (competition) => getBuildDaysUntilClosing(competition.closingDate) === 1,
    },
    {
      title: "Closing this weekend",
      description: "Weekend deadlines can be easy to miss.",
      filter: (competition) => {
        const daysUntilClosing = getBuildDaysUntilClosing(competition.closingDate);
        return daysUntilClosing >= 0 && daysUntilClosing <= 7 && isWeekendDate(competition.closingDate);
      },
    },
    {
      title: "Closing in the next 7 days",
      description: "A quick scan of competitions with the most urgent deadlines.",
      filter: (competition) => {
        const daysUntilClosing = getBuildDaysUntilClosing(competition.closingDate);
        return daysUntilClosing >= 0 && daysUntilClosing <= 7;
      },
    },
  ];

  const bucketMarkup = bucketDefinitions
    .map((bucket) => {
      const matches = competitions.filter(bucket.filter).slice(0, 5);

      if (matches.length === 0) {
        return "";
      }

      return `<div class="deadline-buckets__group">
              <p class="deadline-buckets__heading">${escapeHtml(bucket.title)}</p>
              <p class="deadline-buckets__text">${escapeHtml(bucket.description)}</p>
              <div class="internal-links__list">
                ${matches
                  .map(
                    (competition) =>
                      `<a class="internal-links__link" href="${escapeAttribute(shared.getCompetitionPath(competition))}">${escapeHtml(
                        shared.getCardHeadline(competition)
                      )}</a>`
                  )
                  .join("\n                ")}
              </div>
            </div>`;
    })
    .filter(Boolean)
    .join("\n            ");

  if (!bucketMarkup) {
    return "";
  }

  return `<section class="internal-links deadline-buckets" aria-label="Competitions by closing window">
          <p class="internal-links__title">Quick Deadline Paths</p>
          <div class="deadline-buckets__grid">
            ${bucketMarkup}
          </div>
        </section>`;
}

function renderCategoryEditorial(routeContext, competitions) {
  if (routeContext.type !== "category") {
    return "";
  }

  const editorial = getCategoryEditorial(routeContext.slug, competitions);

  if (!editorial) {
    return "";
  }

  return `<section class="seo-copy-block seo-copy-block--category" aria-label="${escapeAttribute(editorial.ariaLabel)}">
          <h2 class="seo-copy-block__title">${escapeHtml(editorial.title)}</h2>
          <div class="seo-copy-block__content hub-editorial">
            ${editorial.sections
              .map(
                (section) => `<section class="hub-editorial__section">
              <h3>${escapeHtml(section.heading)}</h3>
              ${section.paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join("\n              ")}
            </section>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function getCurrentVoucherResources() {
  return FREE_RESOURCES.filter((resource) => {
    const reviewDueAt = normalizeIsoDateString(resource.reviewDueAt);
    let officialHost = "";
    let officialPath = "";

    try {
      const official = new URL(resource.officialUrl);
      officialHost = official.hostname.toLowerCase();
      officialPath = official.pathname;
    } catch {
      return false;
    }

    return (
      VOUCHER_DISCOVERY_RESOURCE_IDS.includes(resource.id) &&
      (officialHost === VOUCHER_DISCOVERY_RESOURCE_HOSTS[resource.id] ||
        (resource.id === "spur-r50-birthday-voucher" && officialHost === "res.cloudinary.com" &&
          officialPath.startsWith("/spur-group/image/upload/uploads/documents/policies/"))) &&
      resource.verificationStatus === "verified" &&
      ["active", "manual_check"].includes(resource.availability) &&
      reviewDueAt &&
      reviewDueAt >= BUILD_DATE_ISO
    );
  }).sort((a, b) => {
    const reviewedDelta = String(b.lastReviewed || "").localeCompare(String(a.lastReviewed || ""));
    return reviewedDelta || String(a.name).localeCompare(String(b.name));
  });
}

function getCurrentVoucherOpportunities() {
  return approvedPublicOpportunities.filter((opportunity) => {
    if (opportunity.type !== "product_testing") return false;
    const categories = Array.isArray(opportunity.categories) ? opportunity.categories : [];
    const tags = Array.isArray(opportunity.tags) ? opportunity.tags : [];
    const searchText = [opportunity.title, opportunity.summary, ...categories, ...tags]
      .map((value) => String(value || "").toLowerCase())
      .join(" ");

    return categories.includes("vouchers") || tags.includes("voucher-trade") || /\bvouchers?\b/.test(searchText);
  });
}

function renderVoucherIntentSection(routeContext, competitions) {
  if (routeContext.type !== "category" || routeContext.slug !== "vouchers") {
    return "";
  }

  const lower = (value) => String(value || "").toLowerCase();
  const haystack = (competition) =>
    [
      competition.title,
      competition.brand,
      competition.summary,
      competition.prizeName,
      competition.prizeContext,
      competition.seoContext,
      Array.isArray(competition.tags) ? competition.tags.join(" ") : "",
    ]
      .map(lower)
      .join(" ");
  const countMatching = (patterns) =>
    competitions.filter((competition) => patterns.some((pattern) => pattern.test(haystack(competition)))).length;
  const getTags = (competition) => Array.isArray(competition.tags) ? competition.tags.map(lower) : [];
  const voucherCompetitions = competitions.filter(shared.isVoucherPrizeCompetition);
  const voucherResources = getCurrentVoucherResources();
  const voucherOpportunities = getCurrentVoucherOpportunities();
  const freeEntryPicks = getFreeEntryPicks(voucherCompetitions, 6);
  const freeEntryCount = voucherCompetitions.filter(
    (competition) => shared.getEntryCostLabel(competition) === "Free entry"
  ).length;
  const accountLinkedCompetitions = voucherCompetitions.filter(
    (competition) =>
      shared.getEntryCostLabel(competition) === "Account required" && competition.purchaseRequired === false
  );
  const accountLinkedPicks = accountLinkedCompetitions.slice(0, 6);
  const purchaseRequiredCount = competitions.filter((competition) => {
    const entryCostType = lower(competition.entryCostType);
    const tags = getTags(competition);
    return competition.purchaseRequired === true || entryCostType === "purchase-required" || tags.includes("purchase-required");
  }).length;
  const endingSoonCount = competitions.filter((competition) => {
    const daysUntilClosing = shared.getDaysUntilClosing(competition.closingDate);
    return Number.isFinite(daysUntilClosing) && daysUntilClosing >= 0 && daysUntilClosing <= shared.ENDING_SOON_TAG_DAYS;
  }).length;
  const shortcutLinks = [
    { label: "Grocery voucher competitions", href: "/win-grocery-vouchers-south-africa/", count: countMatching([/grocery|groceries|supermarket|shoprite|checkers|spar|basket|trolley/]) },
    { label: "Airtime voucher competitions", href: "/win-airtime-competitions-south-africa/", count: countMatching([/airtime|recharge|prepaid/]) },
    { label: "Data voucher competitions", href: "/win-data-competitions-south-africa/", count: countMatching([/\bdata\b|bundle|mobile data/]) },
    { label: "Unrestricted free-entry vouchers", href: "#free-entry-vouchers", count: freeEntryCount },
    ...(accountLinkedCompetitions.length > 0
      ? [{ label: "Account-linked voucher draws", href: "#account-linked-vouchers", count: accountLinkedCompetitions.length }]
      : []),
    { label: "Purchase-required voucher listings", href: "/purchase-required-competitions/", count: purchaseRequiredCount },
    { label: "Ending-soon voucher prizes", href: "/competitions-ending-soon/", count: endingSoonCount },
  ];
  const typeCards = [
    {
      title: "Direct rewards and support vouchers",
      text: "Check who qualifies, which app or account is required, where the reward can be used and when it expires.",
    },
    {
      title: "Free-entry voucher competitions",
      text: "Unrestricted free entry has no purchase, account, app or membership requirement. Account-linked draws are listed separately.",
    },
    {
      title: "Purchase and account promotions",
      text: "Confirm the qualifying spend, product, app, loyalty card or account action before treating the promotion as worthwhile.",
    },
    {
      title: "Fuel, airtime and data vouchers",
      text: "Confirm the network, redemption channel, mobile-number rules and whether standard SMS, USSD or data costs apply.",
    },
  ];
  const routeLinks = [
    ...(voucherResources.length > 0
      ? [{ href: "#current-voucher-offers", count: voucherResources.length, label: "Current rewards", text: "Official reward and public-service voucher routes." }]
      : []),
    { href: "#free-entry-vouchers", count: freeEntryCount, label: "Unrestricted free entry", text: "No purchase, account, app or membership requirement." },
    ...(accountLinkedCompetitions.length > 0
      ? [{ href: "#account-linked-vouchers", count: accountLinkedCompetitions.length, label: "Account-linked draws", text: "No purchase stated, but an eligible account is required." }]
      : []),
    ...(voucherOpportunities.length > 0
      ? [{ href: "#creator-voucher-exchanges", count: voucherOpportunities.length, label: "Creator exchanges", text: "Selected campaigns with content work required." }]
      : []),
    { href: "#competitionsGrid", count: voucherCompetitions.length, label: "All voucher listings", text: "Every current voucher, gift-card or cashback competition and cost label." },
  ];

  return `<section class="seo-copy-block seo-copy-block--category voucher-answer" aria-label="Free voucher finder">
          <h2 class="seo-copy-block__title">Free vouchers in South Africa: what is available now?</h2>
          <div class="seo-copy-block__content hub-editorial">
            <section class="hub-editorial__section voucher-answer__quick">
              <p class="section-kicker">Quick answer</p>
              <h3>Choose the route before you give anyone your details</h3>
              <p>There is no universal Freehub voucher code. We currently separate ${escapeHtml(String(voucherResources.length))} checked reward or public-service voucher routes, ${escapeHtml(String(freeEntryCount))} unrestricted free-entry voucher draws, ${escapeHtml(String(accountLinkedCompetitions.length))} no-purchase draws that require an eligible account and ${escapeHtml(String(voucherOpportunities.length))} selected creator exchanges. A direct reward, a competition and a product trade are different offers, so the requirement appears before the link.</p>
              <nav class="voucher-route-grid" aria-label="Choose a voucher route">
                ${routeLinks
                  .map(
                    (route) => `<a class="voucher-route-link" href="${escapeAttribute(route.href)}">
                  <strong>${escapeHtml(String(route.count))}</strong>
                  <span>${escapeHtml(route.label)}</span>
                  <small>${escapeHtml(route.text)}</small>
                </a>`
                  )
                  .join("\n                ")}
              </nav>
            </section>
            ${voucherResources.length > 0
              ? `<div class="anchor-target" id="current-voucher-offers">
            ${freeResourceRenderer.renderFreeResourceSection({
              resources: voucherResources,
              heading: "Current voucher and reward routes",
              description: "These are checked official routes, not universal coupon codes. Eligibility, app or account steps, location limits and expiry rules still apply.",
              pageType: "voucher_hub",
              kicker: "Checked official sources",
            })}
            </div>`
              : ""}
            <section class="hub-editorial__section voucher-free-picks" id="free-entry-vouchers">
              <div class="voucher-free-picks__header">
                <div>
                  <p class="section-kicker">Chance to win &middot; no purchase or account required</p>
                  <h3>Current unrestricted free-entry voucher prize draws</h3>
                </div>
                <a href="#competitionsGrid">See all ${escapeHtml(String(voucherCompetitions.length))} voucher competitions</a>
              </div>
              ${freeEntryPicks.length > 0
                ? `<div class="voucher-free-picks__grid">
                ${freeEntryPicks
                  .map(
                    (competition) => `<a class="voucher-free-pick" ${renderCurrentCompetitionAttributes(competition)} href="${escapeAttribute(shared.getCompetitionPath(competition))}">
                  <span class="voucher-free-pick__label">Free entry</span>
                  <strong>${escapeHtml(shared.getCardHeadline(competition))}</strong>
                  <span>${escapeHtml(competition.brand || "Verified promoter")}</span>
                  <span class="voucher-free-pick__date">Closes ${escapeHtml(shared.formatDate(competition.closingDate))}</span>
                </a>`
                  )
                  .join("\n                ")}
              </div>`
                : `<p class="voucher-free-picks__empty">No verified unrestricted free-entry voucher, gift-card or cashback prize is available today. Account-linked draws appear separately below, and we will not substitute hamper competitions for this shortlist.</p>`}
            </section>
            ${accountLinkedPicks.length > 0
              ? `<section class="hub-editorial__section voucher-free-picks" id="account-linked-vouchers">
              <div class="voucher-free-picks__header">
                <div>
                  <p class="section-kicker">Chance to win &middot; eligible account required</p>
                  <h3>Current no-purchase, account-linked voucher draws</h3>
                </div>
              </div>
              <div class="voucher-free-picks__grid">
                ${accountLinkedPicks
                  .map(
                    (competition) => `<a class="voucher-free-pick" ${renderCurrentCompetitionAttributes(competition)} href="${escapeAttribute(shared.getCompetitionPath(competition))}">
                  <span class="voucher-free-pick__label">Account required</span>
                  <strong>${escapeHtml(shared.getCardHeadline(competition))}</strong>
                  <span>${escapeHtml(competition.brand || "Verified promoter")}</span>
                  <span class="voucher-free-pick__date">Closes ${escapeHtml(shared.formatDate(competition.closingDate))}</span>
                </a>`
                  )
                  .join("\n                ")}
              </div>
            </section>`
              : ""}
            ${voucherOpportunities.length > 0
              ? `<div class="anchor-target" id="creator-voucher-exchanges">
            ${opportunityRenderer.renderOpportunitySection({
              opportunities: voucherOpportunities,
              heading: "Current creator voucher exchanges",
              pageType: "voucher_hub",
              cardVariant: "compact",
              kicker: "Selection and content work required",
              description: "These are applications for selected creators, not no-strings-attached vouchers. Open an offer to check the account threshold and content work before applying.",
            })}
            </div>`
              : ""}
            <section class="hub-editorial__section">
              <h3>Voucher shortcuts</h3>
              <p>Use these routes to narrow grocery vouchers, fuel rewards, airtime or data prizes, no-purchase draws and purchase-required campaigns before opening a listing.</p>
              <div class="popular-searches__links">
                ${filterPublishedInternalLinks(shortcutLinks)
                  .map(
                    (link) => `<a class="popular-searches__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}${link.count ? ` (${link.count})` : ""}</a>`
                  )
                  .join("\n                ")}
              </div>
            </section>
            <section class="hub-editorial__section">
              <h3>Voucher prize types to compare</h3>
              <div class="info-strip info-strip--inline">
                ${typeCards
                  .map(
                    (card) => `<div>
                  <p class="info-strip__label">${escapeHtml(card.title)}</p>
                  <p class="info-strip__text">${escapeHtml(card.text)}</p>
                </div>`
                  )
                  .join("\n                ")}
              </div>
            </section>
          </div>
        </section>`;
}

function getCategoryEditorial(slug, competitions) {
  const categoryName = shared.CATEGORY_COPY[slug] ? shared.CATEGORY_COPY[slug].category : "Competition";
  const liveCount = competitions.length;
  const liveCopy = liveCount === 1 ? "1 live listing" : `${liveCount} live listings`;
  const supermarketCompetitionsHref = generatedVerticalPagesForLinks.some(
    (page) => page.slug === "supermarket-competitions-south-africa"
  )
    ? "/supermarket-competitions-south-africa/"
    : "/competitions/";
  const editorials = {
    cars: {
      ariaLabel: "Guide to car competitions in South Africa",
      title: "How to choose a car competition in South Africa",
      sections: [
        {
          heading: "Why car competitions get so much search demand",
          paragraphs: [
            `Car giveaways are high-value, practical prizes, so they attract heavy interest from South African searchers. This page currently groups ${escapeHtml(liveCopy)} with visible closing dates, source links and entry-cost labels.`,
            `If you only want vehicle listings, compare this category with the dedicated <a href="/win-a-car/">win-a-car competitions</a> hub and the <a href="/competitions-ending-soon/">ending-soon competitions</a> page.`,
          ],
        },
        {
          heading: "What to check before entering",
          paragraphs: [
            "Read the promoter terms for the exact vehicle model, prize value, draw date, qualifying product, store list, rewards-card rule, licence requirement and handover conditions.",
            `If a campaign needs proof of purchase, keep the receipt and use the <a href="/till-slip-competitions-south-africa/">till slip competitions guide</a> before entering.`,
          ],
        },
        {
          heading: "Freehub's role",
          paragraphs: [
            "Freehub does not run the car competitions or choose winners. We help you compare the listings and then send you to the official promoter source.",
          ],
        },
      ],
    },
    cash: {
      ariaLabel: "Guide to cash competitions in South Africa",
      title: "How to compare cash competitions",
      sections: [
        {
          heading: "What cash competitions are",
          paragraphs: [
            `Cash competitions are prize draws, giveaways or promotions where the reward is money, a cash voucher, an instant cash reward or a cash-style payout. This page currently groups ${escapeHtml(liveCopy)} from the active published Freehub data with visible closing dates, entry labels and official promoter links.`,
            "Common cash prize formats include once-off cash prizes, weekly cash draws, instant cash rewards, grand-prize cash draws and campaign-linked money giveaways.",
          ],
        },
        {
          heading: "Free entry and purchase-required cash prizes",
          paragraphs: [
            "Not every cash competition is free. Some use a free online form, social action or account flow, while others require a qualifying purchase, receipt, rewards-card swipe, app action, USSD session, WhatsApp entry, paid ticket or minimum spend.",
            `Use the labels on each listing to separate free entry from purchase-required or paid-entry mechanics. You can also compare <a href="/free-competitions/">free competitions</a> and <a href="/purchase-required-competitions/">purchase required competitions</a> separately.`,
          ],
        },
        {
          heading: "Entry methods to check",
          paragraphs: [
            "Cash promotions can use WhatsApp, USSD, online forms, app flows, account dashboards, till-slip uploads, in-store entry boxes or automatic loyalty-card entries. Check whether the promoter requires an official app, account, rewards card, receipt or specific product before entering.",
            "If a till slip or proof of purchase is required, keep the original receipt until the draw and prize-claim process are finished. Promoters may ask for it to verify that the purchase happened during the campaign period.",
          ],
        },
        {
          heading: "Official terms and cash prize safety",
          paragraphs: [
            "Read the official terms for the prize amount, draw date, tax or banking requirements, eligibility, winner-contact process, payment method and whether the cash prize can be substituted or split.",
            `Do not pay unofficial winner fees, release fees, admin fees, courier fees or delivery fees to claim a cash prize. For safer entry habits, read the <a href="/fake-competition-winner-messages/">fake winner message guide</a> before responding to any prize claim.`,
          ],
        },
        {
          heading: "Freehub's role",
          paragraphs: [
            `Freehub does not run cash competitions, collect entries, choose winners, contact winners or pay prizes. We organise active published listings and link to official promoter sources; you can also browse <a href="/competitions/">all current competitions</a>, <a href="/competitions-ending-soon/">competitions ending soon</a>, <a href="/win-a-car/">win-a-car competitions</a>, <a href="/category/vouchers/">voucher competitions</a>, <a href="/category/tech/">tech competitions</a> and <a href="/category/holidays/">holiday competitions</a>.`,
          ],
        },
      ],
    },
    holidays: {
      ariaLabel: "Guide to holiday competitions in South Africa",
      title: "How to compare holiday competitions",
      sections: [
        {
          heading: "What counts as a holiday competition?",
          paragraphs: [
            `Holiday competitions are prize draws, giveaways or promotions where the reward is travel or accommodation-led. This page currently groups ${escapeHtml(liveCopy)} from the active published Freehub data with visible closing dates, entry labels and official promoter links.`,
            "Common holiday prize types include local holidays, weekend getaways, hotel stays, resort breaks, accommodation vouchers, flights or travel packages, travel spending money and experience-based trips.",
          ],
        },
        {
          heading: "What to check before entering",
          paragraphs: [
            "Read the promoter terms for the closing date, eligibility rules, fixed travel dates, departure city, booking process, companion rules and whether the prize is transferable.",
            "Check whether flights are included, whether the prize is accommodation-only, whether meals, transfers, spending money, taxes, visas or resort fees are excluded, and whether a purchase, booking, receipt, loyalty account or app download is required.",
            `If you only want no-cost routes, compare <a href="/free-competitions/">free competitions</a>. If a listing needs a qualifying purchase, booking, receipt or minimum spend, compare it with <a href="/purchase-required-competitions/">purchase required competitions</a>.`,
          ],
        },
        {
          heading: "Freehub's role",
          paragraphs: [
            `Freehub does not run holiday competitions, collect entries, choose winners, book travel or manage prize fulfilment. We organise active published listings and link to official promoter sources; you can also browse <a href="/competitions/">all current competitions</a>, <a href="/competitions-ending-soon/">competitions ending soon</a>, <a href="/win-a-car/">car competitions</a>, <a href="/category/cash/">cash competitions</a>, <a href="/category/vouchers/">voucher competitions</a> and <a href="/category/tech/">tech competitions</a>.`,
            "Always enter through the official promoter link and read the full terms before submitting details. Prize details can change, and travel prizes often include date, availability, route, partner or redemption conditions.",
          ],
        },
      ],
    },
    tech: {
      ariaLabel: "Guide to tech competitions in South Africa",
      title: "How to compare tech competitions",
      sections: [
        {
          heading: "What tech competitions are",
          paragraphs: [
            `Tech competitions are prize draws, giveaways or promotions where the reward is technology-led, such as a device, electronics bundle, home entertainment prize or tech voucher. This page currently groups ${escapeHtml(liveCopy)} from the active published Freehub data with visible closing dates, entry labels and official promoter links.`,
            "Common tech prizes include phones, smartphones, TVs, gaming consoles, laptops, tablets, gadgets, electronics vouchers, appliances where the prize is electronics-led, and home entertainment bundles where the active listing supports that prize type.",
          ],
        },
        {
          heading: "Free entry and purchase-required tech prizes",
          paragraphs: [
            "Not every tech competition is free. Some use a free online form, social entry or account action, while others require a qualifying purchase, till slip, recharge, rewards-card swipe, app task, USSD session, WhatsApp entry, paid ticket or minimum spend.",
            `Use the label on each listing to separate free entry, purchase required, paid entry, account required, app required, rewards card required, till slip required, WhatsApp entry, USSD entry, online entry and in-store entry routes. You can also compare <a href="/free-competitions/">free competitions</a> and <a href="/purchase-required-competitions/">purchase required competitions</a> separately.`,
          ],
        },
        {
          heading: "Entry methods to check",
          paragraphs: [
            "Tech giveaways can use online forms, app flows, account dashboards, rewards-card profiles, WhatsApp prompts, USSD menus, till-slip uploads, in-store entries, social tasks or automatic qualifying-purchase entries. Check the official source before sharing personal details or installing an app.",
            `If an app is required, use the <a href="/app-competitions-south-africa/">app competitions guide</a> to check that you are using the official promoter app. If a purchase or receipt is required, keep the original proof until the draw and claim process are complete.`,
          ],
        },
        {
          heading: "Official terms and prize details",
          paragraphs: [
            "Read the official terms for the exact model, colour, storage size, bundle contents, voucher value, delivery method, warranty position, draw date, winner-contact process and whether the promoter may substitute the prize.",
            "Model details and substitution rules matter because a phone, TV, console or electronics bundle can vary widely by version, size, network status, accessories and availability.",
          ],
        },
        {
          heading: "Tech prize safety",
          paragraphs: [
            "Do not pay unofficial winner fees, delivery fees, release fees or admin fees to claim a gadget, phone, TV or electronics prize. Verify winner messages through the promoter's official website, app, social page or support channel before responding.",
            `Freehub does not run tech competitions, collect entries, choose winners, supply prizes or manage prize delivery. We organise active published listings and link to official promoter sources; you can also browse <a href="/competitions/">all current competitions</a>, <a href="/competitions-ending-soon/">competitions ending soon</a>, <a href="/win-a-car/">win-a-car competitions</a>, <a href="/category/cash/">cash competitions</a>, <a href="/category/vouchers/">voucher competitions</a> and <a href="/category/holidays/">holiday competitions</a>.`,
          ],
        },
      ],
    },
    groceries: {
      ariaLabel: "Guide to grocery competitions in South Africa",
      title: "How to compare grocery prizes and vouchers",
      sections: [
        {
          heading: "What belongs on this page",
          paragraphs: [
            `This page currently groups ${escapeHtml(liveCopy)} where the published prize clearly includes groceries, a grocery or supermarket voucher, a food-shopping gift card, a basket or a trolley-style reward. A competition is not included merely because entry requires buying something at a supermarket.`,
            `For broader store promotions where the prize may be a car, cash or another item, use <a href="${supermarketCompetitionsHref}">supermarket competitions</a>. For every type of voucher, use <a href="/category/vouchers/">voucher competitions</a>.`,
          ],
        },
        {
          heading: "Check the real grocery value",
          paragraphs: [
            "Read the official terms for the voucher amount, eligible retailer, participating branches, product exclusions, expiry date and whether the prize arrives as a digital code, store card, account credit, basket or physical hamper.",
            "If entry requires a purchase, loyalty-card swipe or receipt, confirm the qualifying product and campaign dates before spending money. Keep the original proof of purchase until the promoter has completed winner verification.",
          ],
        },
        {
          heading: "When there are no live grocery prizes",
          paragraphs: [
            `This guide stays available when the live count reaches zero, but an empty results section means Freehub has no active published match to recommend today. Browse <a href="/competitions/">all current competitions</a> or <a href="/competitions-ending-soon/">competitions ending soon</a> instead of relying on an expired offer.`,
            "Freehub does not issue vouchers, fill baskets, accept entries or choose winners. The named promoter's current terms and contact channels control entry and prize fulfilment.",
          ],
        },
      ],
    },
    experiences: {
      ariaLabel: "Guide to experience competitions in South Africa",
      title: "How to compare experience competitions",
      sections: [
        {
          heading: "What counts as an experience prize",
          paragraphs: [
            `This page currently groups ${escapeHtml(liveCopy)} where the main prize is an activity or occasion, such as event tickets, a sporting experience, meet-and-greet, hosted day out or adventure. Physical products and ordinary shopping vouchers stay in their own categories.`,
            `Travel-led prizes with flights or accommodation may also appear on <a href="/category/holidays/">holiday and travel competitions</a>; this page focuses on what the winner gets to attend or do.`,
          ],
        },
        {
          heading: "Dates, guests and travel costs matter",
          paragraphs: [
            "Check whether the event date is fixed, how many guests are included, whether tickets are transferable, where the experience takes place and what identification or age rules apply.",
            "Do not assume transport, accommodation, meals, parking, insurance or spending money are included. The official prize description should state what the promoter covers and what the winner must arrange.",
          ],
        },
        {
          heading: "Use current listings only",
          paragraphs: [
            `Experience dates can pass quickly. Freehub removes expired matches from this live collection, while the evergreen guide and safety checks remain available. You can also compare <a href="/free-competitions/">free-entry competitions</a> and <a href="/purchase-required-competitions/">purchase-required competitions</a>.`,
            "Freehub does not host events, sell tickets, accept entries or select winners. Enter through the official promoter route and use the promoter's terms to confirm the final itinerary and claim process.",
          ],
        },
      ],
    },
    vouchers: {
      ariaLabel: "Guide to voucher competitions in South Africa",
      title: "How to compare free voucher giveaways",
      sections: [
        {
          heading: "What voucher giveaways are",
          paragraphs: [
            `Voucher competitions are prize draws or giveaways where the reward is a voucher, gift card, credit, store spend, airtime, data, fuel value or similar redeemable reward. This page currently groups ${escapeHtml(liveCopy)} for users searching voucher competitions South Africa, free voucher giveaway and free vouchers South Africa intent.`,
            "Common voucher prize types include grocery vouchers, supermarket vouchers, online shopping vouchers, retail gift cards, beauty vouchers, restaurant or food vouchers, fuel vouchers and airtime or data vouchers where the active listing supports that prize type.",
            `If you want broader giveaway discovery first, compare the <a href="/">Freehub homepage</a>. If you want a tighter voucher-only route, stay on this hub, use the voucher shortcuts above and open verified listing cards below.`,
          ],
        },
        {
          heading: "Free entry and purchase-required entries",
          paragraphs: [
            "Voucher giveaways can be free entry, purchase required, paid entry, account required, app required, rewards card required, till slip required, WhatsApp entry, online entry or in-store entry. Check the label on each card before opening the promoter page.",
            `If you only want no-cost routes, compare <a href="/free-competitions/">free competitions</a>. If a listing needs a qualifying product, receipt, rewards-card swipe, app action or minimum spend, compare it with <a href="/purchase-required-competitions/">purchase required competitions</a>.`,
          ],
        },
        {
          heading: "Voucher value and redemption rules",
          paragraphs: [
            "Read the official terms for the voucher value, expiry date, redemption rules, participating stores, exclusions, delivery method, draw date, winner-contact process and whether the voucher can be split, transferred or converted to cash.",
            "For grocery, fuel, airtime and data vouchers, check whether the reward is a physical card, digital voucher, account credit, app reward, recharge PIN or network-specific bundle before entering.",
          ],
        },
        {
          heading: "Retail and online voucher wording",
          paragraphs: [
            "Where an active verified partner campaign offers a named retail or online-shopping voucher, Freehub describes the prize and keeps the promoter separate. Held, unverified or unclear voucher records should not be used to target generic voucher searches.",
            `For urgent options, also compare <a href="/competitions-ending-soon/">competitions ending soon</a>, <a href="/competitions/">all current competitions</a>, <a href="/win-a-car/">win-a-car competitions</a>, <a href="/category/cash/">cash competitions</a>, <a href="/category/tech/">tech competitions</a> and <a href="/category/holidays/">holiday competitions</a>.`,
          ],
        },
        {
          heading: "Voucher giveaway safety",
          paragraphs: [
            "Do not pay unofficial winner, courier, delivery, admin or release fees to claim a voucher prize. Verify prize messages through the promoter's official website, social page, app or support channel before sharing personal information.",
            "Be careful with copied social posts, survey-wall pages and messages that claim every visitor has already won a voucher. A real Freehub listing should point back to an official promoter source or clear terms.",
          ],
        },
        {
          heading: "Freehub's role",
          paragraphs: [
            "Freehub does not run voucher competitions, collect entries, choose winners or manage voucher fulfilment. Each listing points you to the official promoter source, where the entry must be completed and the current terms apply.",
          ],
        },
      ],
    },
  };

  return (
    editorials[slug] || {
      ariaLabel: `Guide to ${categoryName.toLowerCase()} competitions`,
      title: `How to compare ${categoryName.toLowerCase()} competitions`,
      sections: [
        {
          heading: "Check the basics first",
          paragraphs: [
            `This page currently groups ${escapeHtml(liveCopy)} with closing dates, entry methods and official source links where available.`,
          ],
        },
      ],
    }
  );
}

function getBuildDaysUntilClosing(dateString) { return shared.getDaysUntilClosing(dateString); }

function isWeekendDate(dateString) {
  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) {
    return false;
  }

  const day = date.getDay();
  return day === 0 || day === 6;
}

function getCollectionFaqItems(routeContext) {
  if (routeContext.type === "vertical") {
    return Array.isArray(routeContext.verticalPage.faq) ? routeContext.verticalPage.faq : [];
  }

  if (isEndingSoonHub(routeContext)) {
    return [
      {
        question: "Are these competitions free to enter?",
        answer:
          "Not always. Some competitions are free entry, while others require a purchase, paid entry, an account, an app or a till slip. Check the cost label on Freehub and confirm the full terms on the official promoter page.",
      },
      {
        question: "How often is this page updated?",
        answer:
          "Freehub updates competition listings regularly and regenerates this page during site updates. The updated date near the top shows when the page was last built.",
      },
      {
        question: "Does Freehub run these competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and handles prize fulfilment.",
      },
      {
        question: "What should I check before entering?",
        answer:
          "Check the closing date and time, eligibility rules, entry cost, purchase or till slip requirements, official terms, privacy requirements and the promoter's real entry link.",
      },
      {
        question: "What happens when a competition expires?",
        answer:
          "Expired competitions are removed from live competition hub pages and should no longer appear as current opportunities. Maintenance may archive or mark listings as closed depending on the data state.",
      },
    ];
  }

  if (isWinACarHub(routeContext)) {
    return [
      {
        question: "Are car competitions free to enter?",
        answer:
          "Some car competitions are free to enter, but others require a qualifying purchase, loyalty-card action, app step, paid ticket or proof of purchase. Check the Freehub cost label and confirm the latest terms on the official promoter page.",
      },
      {
        question: "Do I need to buy something to win a car?",
        answer:
          "Not always. Some vehicle giveaways use free online forms, while purchase-required campaigns may need a specific product, minimum spend, till slip, invoice or rewards-card swipe. The promoter terms are the source of truth.",
      },
      {
        question: "Does Freehub run these car competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and handles prize fulfilment. Use the official promoter link on each listing to enter.",
      },
      {
        question: "What should I check before entering a car competition?",
        answer:
          "Check the closing date, vehicle model, entry method, cost, purchase or paid-ticket requirement, eligibility rules, licence or insurance conditions, winner contact process and whether registration, delivery or transfer costs are included.",
      },
      {
        question: "What happens when a car competition expires?",
        answer:
          "Expired car competitions are removed from active hub listings and should no longer appear as current opportunities. Freehub may archive or mark expired listings as inactive so users focus on live competitions.",
      },
    ];
  }

  if (isFreeCompetitionsHub(routeContext)) {
    return [
      {
        question: "Are these competitions really free to enter?",
        answer:
          "These listings pass Freehub's strict free-entry filter, which excludes purchase-required, paid-entry, paid-ticket, till-slip, SMS, USSD and unclear-cost competitions. Always confirm the latest terms on the official promoter page.",
      },
      {
        question: "What does no purchase required mean?",
        answer:
          "No purchase required means the available source information does not show a required product purchase, minimum spend, receipt, invoice, loyalty-card purchase or paid ticket before entry.",
      },
      {
        question: "Can a free competition still require a WhatsApp message or online form?",
        answer:
          "Yes. A competition can be free to enter and still use an official online form, WhatsApp prompt, social media action, radio entry, survey or similar no-purchase route.",
      },
      {
        question: "Does Freehub run these competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and handles prize fulfilment. Use the official promoter link on each listing to enter.",
      },
      {
        question: "What should I check before entering a free competition?",
        answer:
          "Check the promoter name, closing date, prize, entry method, eligibility rules, privacy terms, winner contact process and whether any account, app, data or platform requirements apply.",
      },
    ];
  }

  if (routeContext.type === "hub" && routeContext.slug === "new-competitions-south-africa") {
    return [
      {
        question: "Are these all brand-new competitions?",
        answer:
          "This page highlights competitions that were recently checked or newly surfaced on Freehub. Always open the listing and official source to confirm the current entry period.",
      },
      {
        question: "How are new competitions sorted?",
        answer:
          "Freehub prioritises recently checked listings first, then uses closing dates to keep urgent opportunities visible.",
      },
      {
        question: "Can a new competition also be ending soon?",
        answer:
          "Yes. A competition can be newly checked and still close soon, especially when a promoter publishes a short campaign or Freehub discovers it close to the deadline.",
      },
      {
        question: "Does Freehub run these competitions?",
        answer:
          "No. Freehub lists competitions and links to official promoter pages. The promoter manages entries, winner selection and prize fulfilment.",
      },
    ];
  }

  if (routeContext.type !== "category") {
    return [];
  }

  const faqByCategory = {
    cars: [
      {
        question: "Are car competitions in South Africa free to enter?",
        answer:
          "Some car competitions are free entry, but many require a product purchase, till slip, rewards card, app action or paid ticket. Check the cost label and official terms before entering.",
      },
      {
        question: "What should I check before entering a win-a-car competition?",
        answer:
          "Check the closing date, promoter name, vehicle model, entry method, purchase rules, driver's licence requirements, delivery or registration conditions and the official source link.",
      },
      {
        question: "Why do some car competitions need a till slip?",
        answer:
          "Retail car giveaways often use a till slip, invoice or rewards card swipe as proof that you bought a qualifying product during the campaign period.",
      },
      {
        question: "Does Freehub choose the winners?",
        answer:
          "No. Freehub does not run car competitions, accept entries or choose winners. Enter through the official promoter page linked from each listing.",
      },
    ],
    cash: [
      {
        question: "Are cash competitions free to enter?",
        answer:
          "Some cash competitions are free to enter, while others require a purchase, receipt, app, account, rewards card, WhatsApp entry, USSD entry, paid ticket or qualifying action. Check the Freehub label and the official promoter terms before entering.",
      },
      {
        question: "What types of cash prizes can I win?",
        answer:
          "Cash prizes can include once-off cash payouts, weekly cash draws, instant cash rewards, grand-prize cash draws, voucher-style cash rewards and campaign-linked money giveaways where the active listing supports that prize type.",
      },
      {
        question: "Do I need to buy something to enter a cash competition?",
        answer:
          "Sometimes. Purchase-required cash competitions may need a qualifying product, minimum spend, till slip, rewards-card swipe or account action, while free-entry cash competitions should not require a purchase. The official terms are the source of truth.",
      },
      {
        question: "How do I avoid fake cash prize messages?",
        answer:
          "Use only official promoter links and contact channels. Do not share banking passwords, card PINs, one-time PINs or remote-access permissions, and do not pay unofficial winner, release, admin, courier or delivery fees to claim a prize.",
      },
      {
        question: "Does Freehub run these cash competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and pays or fulfils cash prizes through its own official process.",
      },
    ],
    holidays: [
      {
        question: "Are holiday competitions free to enter?",
        answer:
          "Some holiday competitions are free to enter, while others may require a purchase, booking, account, app download, till slip, loyalty membership or paid entry. Check the Freehub label and the official promoter terms before entering.",
      },
      {
        question: "Does Freehub run these holiday competitions?",
        answer:
          "No. Freehub lists competitions and links to official promoter pages. The promoter runs the competition, accepts entries, chooses winners and fulfils the prize.",
      },
      {
        question: "What should I check before entering a travel competition?",
        answer:
          "Check the travel dates, whether flights, accommodation, meals, transfers or spending money are included, eligibility rules, closing date and full terms before entering.",
      },
      {
        question: "Are flights always included in holiday prizes?",
        answer:
          "No. Not all holiday prizes include flights. Some are accommodation-only, voucher-based or limited to local getaways, so check the official prize details before entering.",
      },
      {
        question: "What happens when a holiday competition expires?",
        answer:
          "Expired holiday competitions are removed from active public listings or no longer shown as live competitions, so users can focus on current prize draws.",
      },
    ],
    tech: [
      {
        question: "Are tech competitions free to enter?",
        answer:
          "Some tech competitions are free to enter, while others require a purchase, receipt, app, account, rewards card, WhatsApp entry, USSD entry, paid ticket or qualifying action. Check the Freehub label and the official promoter terms before entering.",
      },
      {
        question: "What types of tech prizes can I win?",
        answer:
          "Tech prizes can include phones, smartphones, TVs, gaming consoles, laptops, tablets, gadgets, electronics vouchers, home entertainment bundles and tech-led appliances where the active listing supports that prize type.",
      },
      {
        question: "Do I need to buy something to enter a tech competition?",
        answer:
          "Sometimes. Purchase-required tech competitions may need a qualifying product, minimum spend, till slip, rewards-card swipe, recharge or account action, while free-entry tech competitions should not require a purchase. The official terms are the source of truth.",
      },
      {
        question: "How do I know if a gadget giveaway is legitimate?",
        answer:
          "Use official promoter links, check the closing date and terms, confirm the entry method, and verify winner messages through the promoter's official website, app, social page or support channel. Do not pay unofficial winner, delivery, release or admin fees.",
      },
      {
        question: "Does Freehub run these tech competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and supplies or fulfils tech prizes through its own official process.",
      },
    ],
    groceries: [
      {
        question: "What counts as a grocery competition on Freehub?",
        answer:
          "The prize must clearly include groceries, a grocery or supermarket voucher, a food-shopping gift card, a basket, a trolley or another explicit grocery reward. A supermarket purchase requirement alone is not enough.",
      },
      {
        question: "Are grocery competitions free to enter?",
        answer:
          "Some may be free entry, but many require a qualifying product, till slip, loyalty-card swipe, app or account. Check the cost label and official terms before buying anything.",
      },
      {
        question: "What should I check on a grocery voucher?",
        answer:
          "Check the value, eligible retailer, participating stores, product exclusions, expiry date, delivery method and whether the voucher can be transferred or converted to cash.",
      },
      {
        question: "Why can this page be empty?",
        answer:
          "Freehub shows active, published prize matches only. When no current competition qualifies, the page keeps its comparison and safety guidance without presenting an expired promotion as live.",
      },
      {
        question: "Does Freehub provide the groceries or vouchers?",
        answer:
          "No. Freehub lists competitions and links to official promoter sources. The promoter accepts entries, chooses winners and fulfils the prize.",
      },
    ],
    experiences: [
      {
        question: "What kinds of experience competitions appear here?",
        answer:
          "The page can include event tickets, sporting experiences, meet-and-greets, hosted activities, adventure days and other prizes where the main reward is something the winner attends or does.",
      },
      {
        question: "Are travel and accommodation always included?",
        answer:
          "No. An experience may include only admission or the named activity. Check whether transport, flights, accommodation, meals, parking, insurance or spending money are included.",
      },
      {
        question: "Can an experience prize have fixed dates?",
        answer:
          "Yes. Events, matches and hosted activities often use fixed dates and locations. Check guest limits, age rules, transferability and availability before entering.",
      },
      {
        question: "What happens after an experience competition expires?",
        answer:
          "It is removed from this active collection so the page does not present a passed event or closed entry period as current. The evergreen guidance remains available.",
      },
      {
        question: "Does Freehub run these experiences?",
        answer:
          "No. Freehub does not accept entries, host the experience or choose winners. The official promoter controls the competition and prize fulfilment.",
      },
    ],
    vouchers: [
      {
        question: "Are voucher competitions free to enter?",
        answer:
          "Some voucher competitions are free to enter, while others require a purchase, paid entry, account, app, rewards card, till slip, WhatsApp message, online form or in-store action. Check the Freehub cost label and the official promoter terms before entering.",
      },
      {
        question: "Where can I find free voucher giveaways today?",
        answer:
          "Start with the current reward and public-service voucher routes near the top of this page, then compare the no-purchase voucher prize draws. Freehub keeps direct rewards, creator exchanges and competitions separate because they have different eligibility and fulfilment rules.",
      },
      {
        question: "Does free voucher mean I am guaranteed to receive one?",
        answer:
          "No. A checked reward may be available after an account, app, eligibility or task requirement, while a free-entry voucher competition is only a chance to win. Creator exchanges require selection and content work. Read the label and official terms before sharing details.",
      },
      {
        question: "What types of vouchers can I win?",
        answer:
          "Voucher prizes can include shopping, grocery, retail, beauty, food, fuel, airtime, data, online shopping and partner campaign Takealot voucher prizes where the active source supports the listing.",
      },
      {
        question: "How do I find grocery or supermarket voucher competitions?",
        answer:
          "Use the grocery voucher route when you specifically want supermarket, shopping basket, food voucher or store-card prizes. Broader retail and online voucher prizes remain on the main voucher competitions page.",
      },
      {
        question: "Are airtime and data vouchers included?",
        answer:
          "Yes, when the active listing supports it. Airtime and data voucher competitions may involve mobile networks, app rewards, recharge mechanics, USSD, SMS or retailer campaigns, so always check the official terms and any standard network costs.",
      },
      {
        question: "Are Takealot voucher competitions listed on Freehub?",
        answer:
          "Freehub may list active verified partner campaigns offering Takealot voucher prizes. We do not describe partner promotions as Takealot-run campaigns unless an official source clearly supports that wording.",
      },
      {
        question: "Which voucher competitions should I enter first?",
        answer:
          "Start with voucher competitions that are closing soon, then compare high-value prizes and free-entry routes. Check the voucher amount, expiry date, redemption store, entry cost and promoter before leaving Freehub.",
      },
      {
        question: "What should I check before entering a voucher competition?",
        answer:
          "Check the closing date, promoter, entry cost, purchase or account requirements, voucher value, expiry date, redemption rules, official terms and winner-contact process. Do not pay unofficial winner or delivery fees.",
      },
      {
        question: "Does Freehub run these voucher competitions?",
        answer:
          "No. Freehub is a competition discovery site. The promoter runs the competition, accepts entries, chooses winners and handles voucher fulfilment through its own official process.",
      },
    ],
  };

  return faqByCategory[routeContext.slug] || [];
}

function renderCollectionFaq(routeContext, items) {
  if (items.length === 0) {
    return "";
  }

  return `<section class="detail-faq detail-faq--hub" aria-label="${escapeAttribute(getCollectionFaqTitle(routeContext))}">
          <p class="detail-section-title">${escapeHtml(getCollectionFaqTitle(routeContext))}</p>
          ${items
            .map(
              (item) => `<details>
            <summary>${escapeHtml(item.question)}</summary>
            <p>${escapeHtml(item.answer)}</p>
          </details>`
            )
            .join("\n          ")}
        </section>`;
}

function getCollectionFaqTitle(routeContext) {
  if (routeContext.type === "vertical") {
    return `${routeContext.verticalPage.heading} FAQ`;
  }

  if (isEndingSoonHub(routeContext)) {
    return "Competitions ending soon FAQ";
  }

  if (isWinACarHub(routeContext)) {
    return "Win a car competitions FAQ";
  }

  if (isFreeCompetitionsHub(routeContext)) {
    return "Free competitions FAQ";
  }

  if (routeContext.type === "hub" && routeContext.slug === "new-competitions-south-africa") {
    return "New competitions FAQ";
  }

  if (routeContext.type === "category") {
    return `${shared.CATEGORY_COPY[routeContext.slug].category} competitions FAQ`;
  }

  return "Competition FAQ";
}

function renderConfirmedCompetitionResults(competitions) {
  const results = [...competitions]
    .sort((a, b) => String(b.resultCheckedAt || "").localeCompare(String(a.resultCheckedAt || "")))
    .slice(0, 6);

  if (results.length === 0) {
    return "";
  }

  return `<section class="detail-context" aria-labelledby="confirmed-results-heading">
          <h2 class="detail-section-title" id="confirmed-results-heading">Recently confirmed competition results</h2>
          <p>These closed competitions have a winner announcement on the promoter's official website. Freehub checks the announcement before linking it here.</p>
          <div class="internal-links__list">
            ${results.map((competition) => `<a class="internal-links__link" href="/competition/${escapeAttribute(shared.getCompetitionSlug(competition))}/"><strong>${escapeHtml(competition.title)}</strong> — ${escapeHtml(competition.winnerDisplayName)} won ${escapeHtml(competition.resultPrize)}</a>`).join("\n            ")}
          </div>
        </section>`;
}

function renderCompactCategoryNavigation(routeContext) {
  const primary = [{ label: "All", href: "/competitions/" }, ...["cash", "vouchers", "holidays", "tech"].map(slug => ({ label: shared.CATEGORY_COPY[slug].category, href: `/category/${slug}/` }))];
  const active = CATEGORY_LINKS.find(link => link.href === routeContext.path);
  if (active && !primary.some(link => link.href === active.href)) primary.push(active);
  const remaining = CATEGORY_LINKS.filter(link => link.href !== "/" && !primary.some(item => item.href === link.href));
  const link = item => `<a class="filter-chip${item.href === routeContext.path ? " is-active" : ""}" href="${escapeAttribute(item.href)}"${item.href === routeContext.path ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>`;
  return primary.map(link).join("") + `<details class="more-categories"><summary>More categories</summary><nav aria-label="More competition categories">${remaining.map(link).join("")}</nav></details>`;
}

function renderClosedCompetitionLinks(currentCompetition = null) {
  const records = [...closedCompetitionsForLinks].sort((a, b) =>
    String(b.closingDate).localeCompare(String(a.closingDate)) || shared.getCompetitionSlug(a).localeCompare(shared.getCompetitionSlug(b))
  );
  const currentIndex = currentCompetition
    ? records.findIndex((record) => shared.getCompetitionSlug(record) === shared.getCompetitionSlug(currentCompetition))
    : -1;
  const links = currentIndex >= 0
    ? [records[(currentIndex + 1) % records.length], records[(currentIndex + records.length - 1) % records.length]]
        .filter((record, index, items) => record !== records[currentIndex] && items.indexOf(record) === index)
    : records.slice(0, 3);
  if (!links.length) return "";
  return `<section class="detail-context" data-closed-competition-links aria-label="Closed competition archive">
          <h2 class="detail-section-title">Closed competition archive</h2>
          <p>Checking a past campaign? These listings are no longer promoted as live opportunities. Their original details remain available for reference.</p>
          <div class="internal-links__list">${links.map((record) => `<a class="internal-links__link" href="/competition/${escapeAttribute(shared.getCompetitionSlug(record))}/">${escapeHtml(record.title)} — ${shared.isEditorialPromotionEnded(record) ? "FreeHub promotion ended; official date" : "Closed"} ${escapeHtml(shared.formatDate(record.closingDate))}</a>`).join("\n")}</div>
        </section>`;
}

function renderPage(routeContext, competitions) {
  const hasPromotionLayout = promotions.replacesLegacy(routeContext.path);
  if (routeContext.type === "category" && routeContext.slug === "vouchers") {
    competitions = competitions.filter(shared.isVoucherPrizeCompetition);
  }
  const pageCopy = getRoutePageCopy(routeContext);
  const canonicalUrl = routeContext.canonicalOverride || pageCopy.canonical;
  const robotsDirective = routeContext.noindex === true
    ? "noindex, follow"
    : "index, follow, max-image-preview:large";
  const supportCopy = getRouteSupportCopy(routeContext);
  const structuredData = buildRouteStructuredData(competitions, routeContext);
  const voucherResources = routeContext.type === "category" && routeContext.slug === "vouchers"
    ? getCurrentVoucherResources()
    : [];
  const voucherOpportunities = routeContext.type === "category" && routeContext.slug === "vouchers"
    ? getCurrentVoucherOpportunities()
    : [];
  const voucherResourceStructuredData = freeResourceRenderer.buildFreeResourceItemList({
    resources: voucherResources,
    name: "Current South African voucher and reward routes",
  });
  const voucherOpportunityStructuredData = opportunityRenderer.buildOpportunityItemList({
    opportunities: voucherOpportunities,
    name: "Current creator voucher exchanges",
  });
  const voucherStructuredDataScripts = [
    voucherResourceStructuredData
      ? `<script id="structured-data-voucher-resources" type="application/ld+json">${escapeScript(JSON.stringify(voucherResourceStructuredData))}</script>`
      : "",
    voucherOpportunityStructuredData
      ? `<script id="structured-data-voucher-opportunities" type="application/ld+json">${escapeScript(JSON.stringify(voucherOpportunityStructuredData))}</script>`
      : "",
  ].filter(Boolean).join("\n    ");
  const ogImage = getCollectionMetadataImageUrl(competitions);
  const isCollectionPage = ["category", "tag", "hub", "brand", "vertical"].includes(routeContext.type);
  const isPrimaryCompetitionHub =
    routeContext.type === "hub" && routeContext.slug === "competitions";
  const collectionPageStructuredData =
    isCollectionPage
      ? {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: pageCopy.heading,
          description: pageCopy.description,
          url: canonicalUrl,
          inLanguage: "en-ZA",
          ...(routeContext.type === "category" && routeContext.slug === "vouchers"
            ? { dateModified: getRouteLastmod(routeContext, competitions) }
            : pageCopy.dateModified
              ? { dateModified: pageCopy.dateModified }
              : {}),
          isPartOf: {
            "@type": "WebSite",
            name: "Freehub",
            url: `${shared.CANONICAL_ORIGIN}/`,
          },
        }
      : null;
  const breadcrumbData =
    isCollectionPage
      ? {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: pageCopy.heading, item: canonicalUrl },
          ],
        }
      : null;
  const collectionPageScript = collectionPageStructuredData
    ? `<script id="structured-data-collectionpage" type="application/ld+json">${escapeScript(
        JSON.stringify(collectionPageStructuredData)
      )}</script>`
    : "";
  const breadcrumbScript = breadcrumbData
    ? `<script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(
        JSON.stringify(breadcrumbData)
      )}</script>`
    : "";
  const collectionFaqItems = getCollectionFaqItems(routeContext);
  const collectionFaqStructuredData =
    collectionFaqItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: collectionFaqItems.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        }
      : null;
  const collectionFaqScript = collectionFaqStructuredData
    ? `<script id="structured-data-faq" type="application/ld+json">${escapeScript(
        JSON.stringify(collectionFaqStructuredData)
      )}</script>`
    : "";
  const itemListScript = competitions.length > 0
    ? `<script id="structured-data-itemlist" type="application/ld+json">${escapeScript(
        JSON.stringify(structuredData)
      )}</script>`
    : "";
  const cardsMarkup = competitions
    .map((competition) => renderCompetitionCard(competition))
    .join("\n");
  const resultsSummary = `Showing ${competitions.length} competition${competitions.length === 1 ? "" : "s"}`;
  const confirmedResultsMarkup = isPrimaryCompetitionHub
    ? renderConfirmedCompetitionResults(confirmedResultCompetitionsForLinks)
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(pageCopy.title)}</title>
    <meta name="description" content="${escapeAttribute(pageCopy.description)}" />
    <meta name="robots" content="${robotsDirective}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(pageCopy.title)}" />
    <meta property="og:description" content="${escapeAttribute(pageCopy.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(pageCopy.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(pageCopy.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(ogImage)}" />
    ${collectionPageScript}
    ${breadcrumbScript}
    ${collectionFaqScript}${voucherStructuredDataScripts ? `\n    ${voucherStructuredDataScripts}` : ""}
    ${itemListScript}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref(RELATIVE_ASSET_PATH))}" />
    ${routeContext.noindex === true || (routeContext.type === "hub" && routeContext.slug === "paid-entry-competitions") ? "" : GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: '${routeContext.type}'${routeContext.type === "hub" ? `, hub_slug: '${routeContext.slug}'` : ""}${routeContext.type === "brand" ? `, brand_slug: '${routeContext.slug}'` : ""} }`)}
    ${renderMetaPixelHead()}
  </head>
    <body data-collection-page="true"${routeContext.type === "category" && routeContext.slug === "vouchers" ? ' data-voucher-hub-version="2"' : ""}${hasPromotionLayout ? ' data-promotion-layout="competition"' : ""}>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({
        active: routeContext.type === "hub" && routeContext.slug === "paid-entry-competitions"
          ? "paid-entry"
          : "competitions",
      })}
      ${renderCollectionHero(routeContext, pageCopy, competitions)}

      <main id="main-content" class="main-content">
        ${isCollectionPage ? renderCollectionBreadcrumb(pageCopy.heading) : ""}

        ${renderDurableInventoryNotice(routeContext, competitions)}
        ${isPrimaryCompetitionHub ? `<aside class="collection-review-link" aria-label="Unverified competition discovery"><a class="btn btn--secondary" href="${unverifiedCompetitionData.PUBLIC_PATH}">View all unverified competitions</a> <span>Unconfirmed leads, separate from verified listings.</span></aside>` : ""}
        <section class="controls" aria-label="Competition filters">
          <label class="search-field" for="searchInput">
            <span class="search-field__label">Search competitions</span>
            <input
              id="searchInput"
              type="search"
              name="search"
              placeholder="Search by title or category"
              autocomplete="off"
            />
          </label>

          <div class="filters">
            <p class="filters__label">Categories</p>
            <div id="categoryFilters" class="filter-list" data-static-categories="true" aria-label="Categories">${renderCompactCategoryNavigation(routeContext)}</div>
          </div>
        </section>

        ${hasPromotionLayout ? "" : renderWhatsAppChannelCta(routeContext, { compact: true, placement: "collection-filters" })}

        <section class="results-header" aria-live="polite">
          <p id="resultsSummary" class="results-header__summary">${escapeHtml(resultsSummary)}</p>
        </section>

        ${renderStatusPlaceholders()}

        <section class="competition-section">
          <div id="competitionsGrid" class="competition-grid" aria-live="polite">
            ${cardsMarkup}
          </div>

          ${renderCollectionEmptyState(routeContext, competitions)}
        </section>${promotions.render(routeContext.path, { noindex: routeContext.noindex === true })}
        ${isPrimaryCompetitionHub ? renderUnderReviewCallout() : ""}
        ${!hasPromotionLayout && ["competitions", "free-competitions", "win-airtime-competitions-south-africa"].includes(routeContext.slug) ? renderAirtimeDashPromotion({ compact: true, placement: routeContext.slug }) : ""}
${confirmedResultsMarkup ? `\n        ${confirmedResultsMarkup}\n` : ""}
        ${isPrimaryCompetitionHub ? renderClosedCompetitionLinks() : ""}
        ${routeContext.noindex === true || (routeContext.type === "hub" && routeContext.slug === "paid-entry-competitions") ? "" : renderGuestAdSlot(`${routeContext.type}-${routeContext.slug || "index"}-results`)}

        ${renderSupportSection(supportCopy)}
        ${isPrimaryCompetitionHub ? "" : renderHubIntroEditorial(routeContext)}
        ${isPrimaryCompetitionHub ? "" : renderVerticalEditorial(routeContext)}${hasPromotionLayout && routeContext.slug === "win-airtime-competitions-south-africa" ? renderAirtimeDashPromotion({ compact: true, placement: routeContext.slug }) : ""}



        <section class="popular-searches" aria-label="Popular searches">
          <p class="popular-searches__title">Popular Searches</p>
          <div class="popular-searches__links">
            ${TAG_LINKS.map((link) => renderPopularLink(link, routeContext.path)).join("\n            ")}
          </div>
        </section>

        ${isPrimaryCompetitionHub ? "" : renderVoucherIntentSection(routeContext, competitions)}
        ${isPrimaryCompetitionHub ? "" : renderInternalLinksSection(routeContext, competitions)}
        ${isPrimaryCompetitionHub ? "" : routeContext.type === "hub" && ["competitions", "free-competitions", "win-a-car"].includes(routeContext.slug) ? renderVerticalDiscoveryLinks() : ""}
        ${isPrimaryCompetitionHub ? "" : renderHubSupportLinks(routeContext, competitions)}
        ${isPrimaryCompetitionHub ? "" : renderDeadlineBuckets(routeContext, competitions)}
        ${isPrimaryCompetitionHub ? "" : renderWhatsAppChannelCta(routeContext)}
        ${isPrimaryCompetitionHub || promotions.replacesLegacy(routeContext.path) ? "" : renderDatacostPromo({
          placement: `${routeContext.type}-${routeContext.slug || "index"}`,
          compact: routeContext.type === "tag",
          ussd: ["sms-competitions-south-africa", "win-airtime-competitions-south-africa", "win-data-competitions-south-africa"].includes(routeContext.slug),
        })}

        ${isPrimaryCompetitionHub ? renderHubIntroEditorial(routeContext) : ""}
        ${isPrimaryCompetitionHub ? renderInternalLinksSection(routeContext, competitions) : ""}
        ${isPrimaryCompetitionHub ? renderVerticalDiscoveryLinks() : ""}
        ${isPrimaryCompetitionHub ? renderHubSupportLinks(routeContext, competitions) : ""}
        ${isPrimaryCompetitionHub ? renderWhatsAppChannelCta(routeContext) : ""}
        ${isPrimaryCompetitionHub ? renderDatacostPromo({
          placement: `${routeContext.type}-${routeContext.slug || "index"}`,
        }) : ""}

        ${renderCategoryEditorial(routeContext, competitions)}
        ${renderVerticalChecklist(routeContext)}
        ${renderEndingSoonEditorial(routeContext)}
        ${renderWinACarEditorial(routeContext)}
        ${renderFreeCompetitionsEditorial(routeContext)}
        ${renderCollectionFaq(routeContext, collectionFaqItems)}

        ${renderThinPageTips(competitions)}

        <section class="info-strip" aria-label="About this page">
          <div>
            <p class="info-strip__label">Verified listings</p>
            <p class="info-strip__text">We organise live South African competitions and link through to official promoter pages.</p>
          </div>
          <div>
            <p class="info-strip__label">No FreeHub sign-up</p>
            <p class="info-strip__text">Open a listing, review the details, then follow the official entry method when it suits you.</p>
          </div>
        </section>

      </main>

      ${renderSiteFooter()}
    </div>

    <script src="${RELATIVE_ASSET_PATH}shared/page-data.js" defer></script>${routeContext.type === "category" && routeContext.slug === "vouchers" ? `\n    <script src="${RELATIVE_ASSET_PATH}shared/discovery-analytics.js" defer></script>` : ""}
    <script src="${RELATIVE_ASSET_PATH}shared/responsive-images.js?v=${UI_ASSET_VERSION}" defer></script>
    ${routeContext.type === "vertical" ? `<script>window.FreeHubVerticalCollection = ${escapeScript(JSON.stringify({ slug: routeContext.slug, heading: pageCopy.heading, recordIds: competitions.map(item => item.id) }))};</script>` : ""}
    <script src="${RELATIVE_ASSET_PATH}app.js" defer></script>
    <script type="module" src="${RELATIVE_ASSET_PATH}shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderBrandIndexPage(brandPages) {
  const pageCopy = shared.BRAND_INDEX_COPY;
  const hasBrandPages = brandPages.length > 0;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: pageCopy.heading,
    itemListElement: brandPages.map((brandPage, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${shared.CANONICAL_ORIGIN}${brandPage.path}`,
      name: `${brandPage.brand} competitions`,
      description: brandPage.description,
    })),
  };
  const collectionPageStructuredData = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: pageCopy.heading,
    description: pageCopy.description,
    url: pageCopy.canonical,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: pageCopy.heading, item: pageCopy.canonical },
    ],
  };
  const brandLinksMarkup = brandPages
    .map(
      (brandPage) =>
        `<a class="internal-links__link" href="${escapeAttribute(brandPage.path)}" data-brand-page-slug="${escapeAttribute(
          brandPage.slug
        )}">${escapeHtml(brandPage.brand)} competitions (${brandPage.competitionCount})</a>`
    )
    .join("\n            ");
  const brandIndexBodyMarkup = hasBrandPages
    ? `<section class="internal-links" id="brandPages" aria-label="Generated brand pages">
          <p class="internal-links__title">Brands with active competition pages</p>
          <div class="internal-links__list">
            ${brandLinksMarkup}
          </div>
        </section>`
    : `<section class="state-card" id="brandPages" aria-label="Brand page status">
          ${renderMascot("recover")}
          <p class="state-card__title">No brand pages qualify right now</p>
          <p class="state-card__text">Freehub only indexes brand pages when a brand has enough active published competitions to make the page useful. Use the current competition hubs below until enough strong brand clusters qualify.</p>
        </section>`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(pageCopy.title)}</title>
    <meta name="description" content="${escapeAttribute(pageCopy.description)}" />
    <meta name="robots" content="${hasBrandPages ? "index, follow, max-image-preview:large" : "noindex, follow"}" />
    <link rel="canonical" href="${escapeAttribute(pageCopy.canonical)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(pageCopy.title)}" />
    <meta property="og:description" content="${escapeAttribute(pageCopy.description)}" />
    <meta property="og:url" content="${escapeAttribute(pageCopy.canonical)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(pageCopy.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(pageCopy.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-collectionpage" type="application/ld+json">${escapeScript(
      JSON.stringify(collectionPageStructuredData)
    )}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(
      JSON.stringify(breadcrumbData)
    )}</script>
    <script id="structured-data-itemlist" type="application/ld+json">${escapeScript(
      JSON.stringify(structuredData)
    )}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref(RELATIVE_ASSET_PATH))}" />
    ${hasBrandPages ? GUEST_ADS_SCRIPT : ""}
    ${renderGoogleTagManagerHead("{ page_type: 'brand-index' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "competitions" })}
      ${renderModernHero({
        className: "hero--utility hero--brand-index",
        mascotPose: "browse",
        mascotHidden: !hasBrandPages,
        eyebrow: "Freehub brands",
        heading: pageCopy.heading,
        intro: pageCopy.intro,
        headingId: "pageTitle",
        introId: "pageIntro",
        actions: [
          { label: "Browse Brands", href: "#brandPages", className: "btn--primary" },
          { label: "All Competitions", href: "/competitions/", className: "btn--secondary" },
        ],
        trustItems: ["Active brand pages", "Official source links", "Thin pages avoided"],
      })}

      <main id="main-content" class="main-content">
        ${renderCollectionBreadcrumb(pageCopy.heading)}
        ${renderSupportSection(pageCopy.support)}

        ${brandIndexBodyMarkup}

        <section class="state-card" aria-label="About brand pages">
          <p class="state-card__title">Why these brands appear</p>
          <p class="state-card__text">Freehub only creates brand pages when there are at least ${shared.BRAND_PAGE_MIN_COMPETITIONS} active published competitions for that brand. This keeps brand pages useful and avoids thin listings.</p>
        </section>

        ${renderDatacostPromo({ placement: "brand-index", compact: true })}

        <section class="internal-links" aria-label="Related competition browsing">
          <p class="internal-links__title">More ways to browse</p>
          <div class="internal-links__list">
            <a class="internal-links__link" href="/competitions/">All competitions</a>
            <a class="internal-links__link" href="/competitions-ending-soon/">Competitions ending soon</a>
            <a class="internal-links__link" href="/how-we-verify-competitions/">How we verify listings</a>
            <a class="internal-links__link" href="/how-to-enter-competitions-safely/">How to enter safely</a>
          </div>
        </section>
      </main>

      ${renderSiteFooter()}
    </div>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderCollectionBreadcrumb(currentLabel) {
  return `<nav class="breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">${escapeHtml(currentLabel)}</span>
        </nav>`;
}

function getCompetitionVisualUrl(competition) {
  if (competition && listingImages[competition.id]) {
    return listingImages[competition.id].src;
  }
  if (competition && competition.image) {
    return competition.image;
  }

  if (competition && competition.imageFallback) {
    return competition.imageFallback;
  }

  const brandImage = getBrandAssociatedImage(competition);
  if (brandImage) {
    return brandImage;
  }

  return buildBrandFallbackImage(competition || {});
}

function getStatusClassName(label) {
  const normalized = String(label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `competition-card__status competition-card__status--${normalized || "default"}`;
}

function renderBrandMark(competition, className = "brand-mark") {
  const brand = competition.brand || "Freehub";
  const logoUrl = shared.getCompetitionLogoUrl(competition);
  const initials = shared.getBrandInitials(brand);

  if (logoUrl) {
    return `<span class="${className} ${className}--image"><img src="${escapeAttribute(
      logoUrl
    )}" alt="${escapeAttribute(`${brand} logo`)}" loading="lazy" /></span>`;
  }

  return `<span class="${className}" aria-hidden="true">${escapeHtml(initials)}</span>`;
}

function renderCompetitionVisualPlaceholder(competition, className = "competition-card__placeholder") {
  const logoUrl = shared.getCompetitionLogoUrl(competition);
  const logoMarkup = logoUrl
    ? `<img class="${className}-logo" src="${escapeAttribute(logoUrl)}" alt="${escapeAttribute(`${competition.brand || "Brand"} logo`)}" loading="eager" decoding="async" onload="this.parentElement.classList.add('${className}--has-logo')" onerror="this.remove()" />`
    : "";
  const brandLabel = competition.brand || shared.getBrandInitials(competition.brand);

  return `<div class="${className}" aria-hidden="true">
                  ${logoMarkup}
                  <span class="${className}-brand-name">${escapeHtml(brandLabel)}</span>
                  <span class="${className}-category">${escapeHtml(competition.category || "Prize")}</span>
                </div>`;
}

function renderCardStatusBadges(competition, options = {}) {
  const { expired = false } = options;
  const labels = expired ? ["Closed", "Verified"] : shared.getCardStatusLabels(competition);

  return labels
    .map((label) => `<span class="${getStatusClassName(label)}">${escapeHtml(label)}</span>`)
    .join("\n                  ");
}

function renderEditorialImageDisclosure(competition, unavailableUrls = []) {
  const image = listingImages[competition.id];
  if (image) return `<p class="competition-image-disclosure">${escapeHtml(image.caption)}${image.sourcePage && !unavailableUrls.includes(image.sourcePage) ? ` <a href="${escapeAttribute(image.sourcePage)}" target="_blank" rel="noopener noreferrer">Image source</a>` : ""}</p>`;
  if (competition?.imageReviewStatus !== "editorial-generated") {
    return "";
  }

  return '<p class="competition-image-disclosure">Freehub-created editorial illustration — not official promoter artwork.</p>';
}

function getCompetitionMediaLayoutClass(competition) {
  const layout = String(competition?.imageLayout || "").toLowerCase();
  return ["portrait", "square", "landscape"].includes(layout) ? ` competition-media--${layout}` : "";
}

function renderCompetitionImageStage(imageUrl, altText, loading = "lazy", layered = false) {
  if (!imageUrl) {
    return "";
  }

  const src = escapeAttribute(imageUrl);
  if (!layered) {
    return `<img src="${src}" alt="${escapeAttribute(
      altText
    )}" loading="${loading}" decoding="async" onerror="this.remove()" />`;
  }

  return `<img class="competition-image-backdrop" src="${src}" alt="" aria-hidden="true" loading="${loading}" decoding="async" onerror="this.remove()" />
                <img class="competition-image-foreground" src="${src}" alt="${escapeAttribute(
                  altText
                )}" loading="${loading}" decoding="async" onerror="this.remove()" />`;
}

function renderCompetitionCard(competition, featured = false) {
  const internalPath = shared.getCompetitionPath(competition);
  const urgencyBadge = `<span class="badge badge--closing">${escapeHtml(
    getAbsoluteClosingLabel(competition.closingDate)
  )}</span>`;
  const summaryMarkup = competition.summary
    ? `<p class="competition-card__summary">${escapeHtml(competition.summary)}</p>`
    : "";
  const cardClass = `competition-card${featured ? " competition-card--featured" : ""}`;
  const cardImageUrl = getCompetitionVisualUrl(competition);
  const entryMethodLabel = shared.getEntryMethodLabel(competition.entryType);
  const headline = shared.getCardHeadline(competition);
  const brand = competition.brand || "Official promotion";
  const featuredEyebrow = featured ? '<p class="competition-card__eyebrow">Featured this week</p>' : "";
  const ctaClass = featured ? "competition-card__cta competition-card__cta--featured" : "competition-card__cta";
  const mediaLayoutClass = getCompetitionMediaLayoutClass(competition);
  const imageMarkup = renderCompetitionImageStage(
    cardImageUrl,
    competition.title,
    "lazy",
    mediaLayoutClass === " competition-media--portrait"
  );

  return `<article class="${cardClass}" data-competition-slug="${escapeAttribute(
    shared.getCompetitionSlug(competition)
  )}" data-competition-title="${escapeAttribute(competition.title)}" data-competition-category="${escapeAttribute(
    competition.category
  )}" data-competition-brand="${escapeAttribute(competition.brand || "")}" data-competition-closing-date="${escapeAttribute(
    competition.closingDate || ""
  )}" data-competition-active-until="${escapeAttribute(shared.getEffectiveCompetitionEndDate(competition))}"${competition.closingAt !== undefined ? ` data-competition-closing-at="${escapeAttribute(competition.closingAt)}"` : ""} data-competition-path="${escapeAttribute(internalPath)}">
              <div class="competition-card__media${mediaLayoutClass}">
                ${renderCompetitionVisualPlaceholder(competition)}
                ${imageMarkup}
                <div class="competition-card__badges">
                  <div class="competition-card__badge-stack">
                    <span class="badge badge--category">${escapeHtml(competition.category)}</span>
                    <span class="badge badge--verified">Verified</span>
                  </div>
                  ${urgencyBadge}
                </div>
              </div>
              <div class="competition-card__body">
                ${featuredEyebrow}
                <div class="competition-card__brand-row">
                  ${renderBrandMark(competition)}
                  <p class="competition-card__brand">${escapeHtml(brand)}</p>
                  <span class="competition-card__source">Official source</span>
                </div>
                <h2 class="competition-card__title">${escapeHtml(headline)}</h2>
                <div class="competition-card__signals">
                  <span class="competition-card__signal competition-card__signal--cost">${escapeHtml(shared.getEntryCostLabel(competition))}</span>
                </div>
                ${summaryMarkup}
                <div class="competition-card__meta">
                  <span>Entry: ${escapeHtml(entryMethodLabel)}</span>
                  <span>Closes: ${escapeHtml(shared.formatDate(competition.closingDate))}</span>
                </div>
                <div class="competition-card__actions">
                  <button
                    class="competition-card__ignore"
                    type="button"
                    data-auth-action="ignore"
                    data-competition-id="${escapeAttribute(shared.getCompetitionSlug(competition))}"
                    data-competition-title="${escapeAttribute(competition.title)}"
                    data-competition-category="${escapeAttribute(competition.category)}"
                    data-competition-brand="${escapeAttribute(competition.brand || "")}"
                    data-competition-closing-date="${escapeAttribute(competition.closingDate || "")}"
                    data-competition-path="${escapeAttribute(internalPath)}"
                    aria-pressed="false"
                  >Hide</button>
                </div>
                <span class="${ctaClass}">View Details</span>
              </div>
              <a class="competition-card__overlay-link" href="${escapeAttribute(internalPath)}" aria-label="${escapeAttribute(competition.title)} - view details">
                <span class="visually-hidden">View details for ${escapeHtml(competition.title)}</span>
              </a>
            </article>`;
}

function renderDatacostPromo(options = {}) {
  const {
    placement = "sitewide",
    compact = false,
    ussd = false,
    heading = ussd ? "No data? Keep useful USSD codes close" : "Compare data and airtime deals before you spend",
    text = ussd
      ? "DataCost keeps South African network USSD codes in one place for balance checks, airtime, data and quick mobile actions."
      : "DataCost.co.za helps you compare mobile data and airtime deals across South African networks, with quick links for everyday mobile savings.",
    cta = ussd ? "Open USSD Codes" : "Visit DataCost.co.za",
  } = options;
  const href = ussd ? DATACOST_USSD_URL : DATACOST_URL;
  const className = compact ? "datacost-promo datacost-promo--compact" : "datacost-promo";
  const promoId = `datacost-promo-${String(placement).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

  return `<section class="${className}" id="${escapeAttribute(promoId)}" aria-label="DataCost partner recommendation" data-placement="${escapeAttribute(
    placement
  )}">
          <a class="datacost-promo__media" href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer sponsored" aria-label="${escapeAttribute(cta)}">
            <img src="${escapeAttribute(DATACOST_BANNER_IMAGE)}" alt="DataCost.co.za data and airtime deals preview" loading="lazy" />
          </a>
          <div class="datacost-promo__body">
            <p class="datacost-promo__label">Freehub partner</p>
            <h2 class="datacost-promo__title">${escapeHtml(heading)}</h2>
            <p class="datacost-promo__text">${escapeHtml(text)}</p>
            <a class="datacost-promo__cta" href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer sponsored">${escapeHtml(cta)}</a>
          </div>
        </section>`;
}

function isTelecomOrMobileCompetition(competition) {
  const tags = Array.isArray(competition && competition.tags) ? competition.tags.join(" ") : "";
  const searchableText = [
    competition && competition.title,
    competition && competition.summary,
    competition && competition.prizeName,
    competition && competition.entryType,
    competition && competition.entryChannel,
    competition && competition.entryFeeLabel,
    tags,
  ]
    .join(" ")
    .toLowerCase();

  return /\b(data|airtime|ussd|sms|whatsapp|mtn|vodacom|telkom|cell c|mobile|sim|recharge)\b/.test(searchableText);
}

function renderHeroPreviewPanel(competitions, options = {}) {
  const previewCompetitions = competitions.slice(0, 3);

  if (previewCompetitions.length === 0) {
    return "";
  }

  const title = options.title || "Prize Watch";
  const intro = options.intro || "A quick look at active competitions worth opening first.";
  const className = options.className ? `hero-preview-panel ${options.className}` : "hero-preview-panel";

  return `<aside class="${className}" aria-label="${escapeAttribute(title)}">
            <div class="hero-preview-panel__header">
              <p class="hero-preview-panel__kicker">Live now</p>
              <h2 class="hero-preview-panel__title">${escapeHtml(title)}</h2>
              <p class="hero-preview-panel__intro">${escapeHtml(intro)}</p>
            </div>
            <div class="hero-preview-list">
              ${previewCompetitions.map((competition, index) => renderHeroPreviewItem(competition, index === 0)).join("\n              ")}
            </div>
          </aside>`;
}

function renderCurrentCompetitionAttributes(competition) {
  return `data-current-listing data-closing-date="${escapeAttribute(shared.getEffectiveCompetitionEndDate(competition))}"${competition.closingAt !== undefined ? ` data-competition-closing-at="${escapeAttribute(competition.closingAt)}"` : ""}`;
}

function renderHeroPreviewItem(competition, featured = false) {
  const title = shared.getCardHeadline(competition);
  const href = shared.getCompetitionPath(competition);
  const imageUrl = getCompetitionVisualUrl(competition);
  const imageMarkup = imageUrl
    ? `<img src="${escapeAttribute(imageUrl)}" alt="${escapeAttribute(competition.title)}" loading="lazy" onerror="this.remove()" />`
    : "";
  const className = featured ? "hero-preview-item hero-preview-item--featured" : "hero-preview-item";

  return `<a class="${className}" ${renderCurrentCompetitionAttributes(competition)} href="${escapeAttribute(href)}" aria-label="${escapeAttribute(
    competition.title
  )} - view details">
                <div class="hero-preview-item__media">
                  ${renderCompetitionVisualPlaceholder(competition, "hero-preview-item__placeholder")}
                  ${imageMarkup}
                </div>
                <div class="hero-preview-item__body">
                  <div class="hero-preview-item__brand">
                    ${renderBrandMark(competition, "hero-preview-item__mark")}
                    <span>${escapeHtml(competition.brand || "Official promotion")}</span>
                  </div>
                  <h3 class="hero-preview-item__title">${escapeHtml(title)}</h3>
                  <div class="hero-preview-item__meta">
                    <span>${escapeHtml(shared.getPrizeCue(competition))}</span>
                    <span>${escapeHtml(getAbsoluteClosingLabel(competition.closingDate))}</span>
                  </div>
                </div>
              </a>`;
}

function renderHeroSpotlight(competition) {
  if (!competition) {
    return "";
  }

  const title = competition.title;
  const urgency = getAbsoluteClosingLabel(competition.closingDate);
  const prizeCue = shared.getPrizeCue(competition);
  const entryPath = shared.getCompetitionPath(competition);
  const cardImageUrl = getCompetitionImageUrl(competition);

  return `<a class="hero-spotlight" ${renderCurrentCompetitionAttributes(competition)} href="${escapeAttribute(entryPath)}" aria-label="${escapeAttribute(
    title
  )} - view details">
            <div class="hero-spotlight__media">
              <img src="${escapeAttribute(cardImageUrl)}" alt="${escapeAttribute(title)}" loading="lazy" />
            </div>
            <div class="hero-spotlight__body">
              <p class="hero-spotlight__eyebrow">Featured prize</p>
              <h2 class="hero-spotlight__title">${escapeHtml(title)}</h2>
              <div class="hero-spotlight__meta">
                <span>${escapeHtml(prizeCue)}</span>
                <span>${escapeHtml(urgency)}</span>
              </div>
              <span class="hero-spotlight__cta">View Details</span>
            </div>
          </a>`;
}

function getHeroSpotlightCompetition(competitions) {
  const priorityCategories = ["Vouchers", "Cash", "Cars", "Holidays"];

  return competitions
    .filter((competition) => shared.isCompetitionEntryOpen(competition))
    .slice()
    .sort((left, right) => {
      const leftCategoryScore = priorityCategories.includes(left.category)
        ? priorityCategories.length - priorityCategories.indexOf(left.category)
        : 0;
      const rightCategoryScore = priorityCategories.includes(right.category)
        ? priorityCategories.length - priorityCategories.indexOf(right.category)
        : 0;
      const leftScore = (left.isHighValue ? 10 : 0) + leftCategoryScore;
      const rightScore = (right.isHighValue ? 10 : 0) + rightCategoryScore;

      if (rightScore !== leftScore) {
        return rightScore - leftScore;
      }

      return new Date(left.closingDate) - new Date(right.closingDate);
    })[0];
}

function renderNavLink(link, currentPath) {
  const isActive = currentPath === normalizeStaticPath(link.href);
  const className = isActive ? "category-nav__link is-active" : "category-nav__link";
  return `<a class="${className}" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`;
}

function renderPopularLink(link, currentPath) {
  const isActive = currentPath === normalizeStaticPath(link.href);
  const className = isActive ? "popular-searches__link is-active" : "popular-searches__link";
  return `<a class="${className}" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`;
}

function renderInternalLinksSection(routeContext, competitions) {
  const section =
    routeContext.type === "category"
      ? getCategoryInternalLinks(routeContext.slug, competitions)
      : routeContext.type === "hub"
        ? getHubInternalLinks(routeContext.slug)
      : routeContext.type === "brand"
        ? getBrandInternalLinks(routeContext.slug)
      : routeContext.type === "vertical"
        ? getVerticalInternalLinks(routeContext.verticalPage)
      : routeContext.type === "tag"
        ? {
            title: "Explore Categories",
            links: [
              { label: "Cash competitions", href: "/category/cash/" },
              { label: "Car competitions", href: "/win-a-car/" },
            ],
          }
        : null;

  if (!section) {
    return "";
  }

  return `<section class="internal-links" aria-label="${escapeAttribute(section.title)}">
          <p class="internal-links__title">${escapeHtml(section.title)}</p>
          <div class="internal-links__list">
            ${filterPublishedInternalLinks(section.links, routeContext.slug)
              .map(
                (link) =>
                  `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function getVerticalInternalLinks(verticalPage) {
  const relatedLinks = Array.isArray(verticalPage.relatedLinks) ? verticalPage.relatedLinks : [];
  const baselineLinks = [
    { label: "All competitions", href: "/competitions/" },
    { label: "Free competitions", href: "/free-competitions/" },
    { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
    { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
  ];

  return {
    title: "Related Competition Searches",
    links: filterPublishedInternalLinks([...relatedLinks, ...baselineLinks], verticalPage.slug),
  };
}

function filterPublishedInternalLinks(links, currentSlug = "") {
  const publishedVerticalSlugs = new Set(generatedVerticalPagesForLinks.map((page) => page.slug));

  return links.filter((link) => {
    const match = String(link.href || "").match(/^\/([a-z0-9-]+)\/$/);

    if (!match) {
      return true;
    }

    const slug = match[1];
    if (slug === currentSlug) {
      return false;
    }

    if (VERTICAL_PAGE_SLUG_SET.has(slug)) {
      return publishedVerticalSlugs.has(slug);
    }

    return true;
  });
}

function renderHubSupportLinks(routeContext, competitions) {
  if (routeContext.type !== "hub") {
    return "";
  }

  if (competitions.length >= 3) {
    return "";
  }

  const section = getHubInternalLinks(routeContext.slug);

  return `<section class="state-card" aria-label="More competition paths">
          <p class="state-card__title">More ways to browse live competitions</p>
          <p class="state-card__text">There are currently fewer matches on this hub, so use these related pages to find active competitions.</p>
          <div class="internal-links__list">
            ${filterPublishedInternalLinks(section.links, routeContext.slug)
              .slice(0, 4)
              .map(
                (link) =>
                  `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function getHubInternalLinks(slug) {
  const linksBySlug = {
    competitions: [
      { label: "Why Freehub links to official sources", href: "/about/" },
      { label: "Browse competition brands", href: "/brands/" },
      { label: "New competitions", href: "/new-competitions-south-africa/" },
      { label: "Win a car competitions", href: "/win-a-car/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "How we verify listings", href: "/how-we-verify-competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
    ],
    "win-a-car": [
      { label: "All competitions", href: "/competitions/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Paid entry competitions", href: "/paid-entry-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Cash competitions", href: "/category/cash/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Browse competition brands", href: "/brands/" },
      { label: "Cars category", href: "/win-a-car/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Legit competitions guide", href: "/legit-competitions-south-africa/" },
      { label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
    ],
    "free-competitions": [
      { label: "International competitions open to South Africans", href: "/international-competitions/" },
      { label: "All competitions", href: "/competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Win a car competitions", href: "/win-a-car/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Cash competitions", href: "/category/cash/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Tech competitions", href: "/category/tech/" },
      { label: "Holiday competitions", href: "/category/holidays/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
    ],
    "international-competitions": [
      { label: "All free competitions", href: "/free-competitions/" },
      { label: "All competitions", href: "/competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
    "competitions-ending-soon": [
      { label: "All competitions", href: "/competitions/" },
      { label: "New competitions", href: "/new-competitions-south-africa/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "Win a car competitions", href: "/win-a-car/" },
      { label: "Car competitions", href: "/win-a-car/" },
      { label: "Cash competitions", href: "/category/cash/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Holiday competitions", href: "/category/holidays/" },
      { label: "Tech competitions", href: "/category/tech/" },
    ],
    "new-competitions-south-africa": [
      { label: "All competitions", href: "/competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Win a car competitions", href: "/win-a-car/" },
      { label: "Cash competitions", href: "/category/cash/" },
      { label: "Voucher competitions", href: "/category/vouchers/" },
      { label: "Tech competitions", href: "/category/tech/" },
    ],
    "purchase-required-competitions": [
      { label: "Browse competition brands", href: "/brands/" },
      { label: "Purchase required guide", href: "/purchase-required-competitions-explained/" },
      { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Win a car competitions", href: "/win-a-car/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "Legit competitions guide", href: "/legit-competitions-south-africa/" },
      { label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
    ],
    "paid-entry-competitions": [
      { label: "Browse competition brands", href: "/brands/" },
      { label: "Paid entry guide", href: "/paid-entry-competitions-explained/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
      { label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
    ],
  };
  const titlesBySlug = {
    "win-a-car": "Car Competition Jump Links",
    "competitions-ending-soon": "Competition Deadline Jump Links",
  };

  return {
    title: titlesBySlug[slug] || "Related Competition Hubs",
    links: linksBySlug[slug] || HUB_LINKS,
  };
}

function getBrandInternalLinks(slug) {
  const brandPage = shared.APPROVED_BRAND_PAGES[slug];
  const brandLabel = brandPage ? brandPage.brand : "this brand";

  return {
    title: `More ${brandLabel} Discovery`,
    links: [
      { label: "All competition brands", href: "/brands/" },
      { label: "All competitions", href: "/competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      { label: "How we verify listings", href: "/how-we-verify-competitions/" },
      { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    ],
  };
}

function getCategoryInternalLinks(slug, competitions) {
  const categoryName = shared.CATEGORY_COPY[slug]?.category;
  const canonicalCategoryPath = categoryName
    ? normalizeStaticPath(shared.getCategoryRoute(categoryName))
    : `/category/${slug}/`;
  const firstCategoryCompetition = competitions[0]
    ? shared.getCompetitionPath(competitions[0])
    : canonicalCategoryPath;
  const byIdPath = (id) => {
    const target = competitions.find((competition) => shared.getCompetitionSlug(competition) === id);
    return target ? shared.getCompetitionPath(target) : firstCategoryCompetition;
  };
  const byIdPathOrNull = (id) => {
    const target = competitions.find((competition) => shared.getCompetitionSlug(competition) === id);
    return target ? shared.getCompetitionPath(target) : null;
  };

  if (slug === "cars") {
    const aquellePath = byIdPathOrNull("aquelle-mzansi-mango");
    return {
      title: "Car Competition Searches",
      links: [
        { label: "Win a car competitions South Africa", href: "/win-a-car/" },
        ...(aquellePath ? [{ label: "aQuelle Suzuki Swift competition", href: aquellePath }] : []),
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      ],
    };
  }

  if (slug === "holidays") {
    return {
      title: "Holiday Competition Searches",
      links: [
        { label: "All current competitions", href: "/competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Car competitions", href: "/win-a-car/" },
        { label: "Cash competitions", href: "/category/cash/" },
        { label: "Voucher competitions", href: "/category/vouchers/" },
        { label: "Tech competitions", href: "/category/tech/" },
      ],
    };
  }

  if (slug === "tech") {
    return {
      title: "Tech Competition Searches",
      links: [
        { label: "All competitions", href: "/competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Win a car competitions", href: "/win-a-car/" },
        { label: "Cash competitions", href: "/category/cash/" },
        { label: "Voucher competitions", href: "/category/vouchers/" },
        { label: "Holiday competitions", href: "/category/holidays/" },
      ],
    };
  }

  if (slug === "cash") {
    const mtnMomoPath = byIdPathOrNull("mtn-momo-cash-sprint");
    const knorrPath = byIdPathOrNull("knorr-win-r5000-weekly-2026");
    const clerePath = byIdPathOrNull("clere-share-of-r1-million-cash-2026");
    return {
      title: "Cash Competition Searches",
      links: [
        { label: "Cash competitions South Africa", href: "/category/cash/" },
        ...(knorrPath ? [{ label: "Knorr competition 2026", href: knorrPath }] : []),
        ...(clerePath ? [{ label: "Clere competition 2026", href: clerePath }] : []),
        ...(mtnMomoPath ? [{ label: "MTN MoMo cash competition", href: mtnMomoPath }] : []),
        { label: "Win cash online South Africa", href: byIdPath("fnb-pay-to-win-grand-cash-prize") },
        { label: "All competitions", href: "/competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Win a car competitions", href: "/win-a-car/" },
        { label: "Voucher competitions", href: "/category/vouchers/" },
        { label: "Tech competitions", href: "/category/tech/" },
        { label: "Holiday competitions", href: "/category/holidays/" },
      ],
    };
  }

  if (slug === "groceries") {
    return {
      title: "Grocery Prize Searches",
      links: [
        { label: "Voucher competitions", href: "/category/vouchers/" },
        { label: "Grocery voucher competitions", href: "/win-grocery-vouchers-south-africa/" },
        { label: "Supermarket competitions", href: "/supermarket-competitions-south-africa/" },
        { label: "Till slip competitions", href: "/till-slip-competitions-south-africa/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
      ],
    };
  }

  if (slug === "experiences") {
    return {
      title: "Experience Competition Searches",
      links: [
        { label: "Holiday and travel competitions", href: "/category/holidays/" },
        { label: "Voucher competitions", href: "/category/vouchers/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
        { label: "All current competitions", href: "/competitions/" },
      ],
    };
  }

  if (slug === "vouchers") {
    const takealotVoucherPath = byIdPathOrNull("debtbusters-money-stress-tracker-takealot-vouchers");
    const takealotVoucherLinks = takealotVoucherPath
      ? [{ label: "Takealot voucher prizes", href: takealotVoucherPath }]
      : [];

    return {
      title: "Voucher Giveaway Searches",
      links: [
        { label: "Voucher competitions South Africa", href: "/category/vouchers/" },
        { label: "Free voucher giveaways", href: "/category/vouchers/" },
        { label: "Grocery voucher competitions", href: "/win-grocery-vouchers-south-africa/" },
        { label: "Airtime voucher competitions", href: "/win-airtime-competitions-south-africa/" },
        { label: "Data voucher competitions", href: "/win-data-competitions-south-africa/" },
        { label: "Free giveaways South Africa today", href: "/" },
        { label: "Where to get free samples", href: "/free-samples-south-africa/" },
        ...takealotVoucherLinks,
        { label: "All competitions", href: "/competitions/" },
        { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
        { label: "Free competitions", href: "/free-competitions/" },
        { label: "Purchase required competitions", href: "/purchase-required-competitions/" },
        { label: "Win a car competitions", href: "/win-a-car/" },
        { label: "Cash competitions", href: "/category/cash/" },
        { label: "Tech competitions", href: "/category/tech/" },
        { label: "Holiday competitions", href: "/category/holidays/" },
      ],
    };
  }

  return {
    title: "Related Searches",
    links: [
      { label: "All competitions", href: "/competitions/" },
      { label: "Free competitions", href: "/free-competitions/" },
      { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
    ],
  };
}

function renderSupportSection(supportCopy) {
  if (!supportCopy) {
    return "";
  }

  return `<section class="state-card" aria-label="Why this page matters">
          <p class="state-card__title">Why This Page Matters</p>
          <p class="state-card__text">${escapeHtml(supportCopy)}</p>
        </section>`;
}

function getCollectionEmptyState(routeContext) {
  if (routeContext.type === "category" && routeContext.slug === "groceries") {
    return {
      title: "No verified grocery prizes right now",
      text:
        "There are no active published competitions with a clearly stated grocery prize right now. The comparison guide below remains useful, or you can browse current voucher and supermarket competitions.",
    };
  }

  if (routeContext.type === "category" && routeContext.slug === "experiences") {
    return {
      title: "No verified experience competitions right now",
      text:
        "There are no active published experience prizes right now. Use the date, guest and travel-cost checklist below, then check all current competitions for newly added listings.",
    };
  }

  if (routeContext.type === "category" && routeContext.slug === "holidays") {
    return {
      title: "No verified holiday competitions right now",
      text:
        "There are no verified holiday competitions listed right now. Check all current competitions or come back soon for new travel, getaway and accommodation prize listings.",
    };
  }

  if (routeContext.type === "category") {
    const categoryLabel = routeContext.slug.replace(/-/g, " ");
    return {
      title: `No verified ${categoryLabel} competitions right now`,
      text: `There are no verified ${categoryLabel} competitions listed right now. Check all current competitions or come back soon for new listings.`,
    };
  }

  if (routeContext.type === "hub") {
    const hubLabel = routeContext.slug.replace(/-/g, " ");
    return {
      title: `No verified ${hubLabel} right now`,
      text: `There are no verified listings on this hub right now. Use the related pages to browse current published competitions.`,
    };
  }

  return {
    title: "No verified competitions right now",
    text: "There are no verified competitions listed here right now. Check all current competitions or come back soon for new listings.",
  };
}

function renderCollectionEmptyState(routeContext, competitions) {
  if (competitions.length > 0) {
    return `<div id="emptyState" class="state-card state-card--hidden" aria-live="polite">${renderMascot("recover", { animate: false })}</div>`;
  }

  const state = getCollectionEmptyState(routeContext);

  return `<div id="emptyState" class="state-card" aria-live="polite">
            ${renderMascot("recover")}
            <p class="state-card__title">${escapeHtml(state.title)}</p>
            <p class="state-card__text">${escapeHtml(state.text)}</p>
          </div>`;
}

function renderDurableInventoryNotice(routeContext, competitions) {
  if (routeContext.type !== "vertical" || !["sms-competitions-south-africa", "win-airtime-competitions-south-africa", "win-data-competitions-south-africa"].includes(routeContext.slug)) return "";
  return `<p class="inventory-notice" data-inventory-notice><span data-inventory-count>${competitions.length ? `${competitions.length} current verified competition${competitions.length === 1 ? "" : "s"} listed below.` : "No current verified competitions match this guide."}</span> The entry guidance remains available while campaigns change. <a href="/competitions/">Browse all current competitions</a>.</p>`;
}

function renderWhatsAppChannelCta(routeContext = null, { compact = false, placement = "collection-footer" } = {}) {
  const showOnCollection =
    routeContext && (routeContext.type === "hub" || routeContext.type === "category");

  if (routeContext && !compact && !showOnCollection) {
    return "";
  }

  if (compact) {
    return `<aside class="collection-review-link whatsapp-channel-note" aria-label="WhatsApp competition updates">
          <a class="btn btn--whatsapp" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer" data-whatsapp-placement="${escapeAttribute(placement)}">Get the latest updates on WhatsApp</a>
          <p class="state-card__text">Tap Follow, then turn on the bell for notifications.</p>
        </aside>`;
  }

  return `<section class="state-card whatsapp-channel-cta" aria-label="WhatsApp competition updates">
          <p class="state-card__title">Get competition updates on WhatsApp</p>
          <p class="state-card__text">Follow FreeHub's channel for the competitions we share, with prize details and closing dates.</p>
          <a class="btn btn--whatsapp whatsapp-channel-cta__button" href="${escapeAttribute(
            WHATSAPP_CHANNEL_URL
          )}" target="_blank" rel="noopener noreferrer" data-whatsapp-placement="${escapeAttribute(placement)}">Follow FreeHub on WhatsApp</a>
          <p class="state-card__text">Tap Follow, then turn on the notification bell for alerts when we post. Free to follow; normal data charges may apply.</p>
          <a class="editorial-pick__link" href="/whatsapp-channel/">How channel notifications work</a>
        </section>`;
}

function renderGlobalAuthPanel(options = {}) {
  const {
    id = "global",
    compact = false,
    title = "Get Freehub email alerts",
    text = "Get South African competitions, prizes and closing dates by email. Free and optional; unsubscribe in your account anytime.",
  } = options;
  const className = compact
    ? "competition-auth competition-auth--global competition-auth--compact"
    : "competition-auth competition-auth--global";

  return `<section
          class="${className}"
          data-freehub-auth
          data-auth-context="${escapeAttribute(id)}"
          data-auth-default-action="alerts"
          data-auth-signed-out-text="${escapeAttribute(text)}"
          aria-label="Optional Freehub email alerts"
          hidden
        >
          <div class="competition-auth__copy">
            <p class="competition-auth__title">${escapeHtml(title)}</p>
            <p class="competition-auth__text" data-auth-user>${escapeHtml(text)}</p>
          </div>
          <div class="competition-auth__actions">
            <button class="competition-auth__button" type="button" data-auth-action="alerts">Get email alerts</button>
            <button class="competition-auth__link" type="button" data-auth-action="signin">Sign in</button>
            <button class="competition-auth__link" type="button" data-auth-action="signout" hidden>Sign out</button>
          </div>
          <p class="competition-auth__status" data-auth-status aria-live="polite"></p>
        </section>`;
}

function renderThinPageTips(competitions) {
  if (!shared.shouldShowThinPageTips(competitions)) {
    return "";
  }

  return `<section class="state-card" aria-label="Entry checklist">
          <p class="state-card__title">Before choosing a competition</p>
          <ul class="state-card__list">
            ${shared.THIN_PAGE_TIPS.map((tip) => `<li>${escapeHtml(tip)}</li>`).join("\n            ")}
          </ul>
        </section>`;
}

function renderHomeDiscoverySection({ kicker, title, intro, href, linkLabel, competitions, featured = false }) {
  if (!competitions || competitions.length === 0) {
    return "";
  }

  const gridClass = featured
    ? "competition-grid competition-grid--featured"
    : "competition-grid competition-grid--scroll";

  return `<section class="home-section home-section--discovery" aria-label="${escapeAttribute(title)}">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">${escapeHtml(kicker)}</p>
              <h2 class="home-section__title">${escapeHtml(title)}</h2>
            </div>
            ${href ? `<a class="home-section__link" href="${escapeAttribute(href)}">${escapeHtml(linkLabel || "View more")}</a>` : ""}
          </div>
          <p class="home-section__intro">${escapeHtml(intro)}</p>
          <div class="${gridClass}">
            ${competitions.map((competition) => renderCompetitionCard(competition, featured)).join("\n            ")}
          </div>
        </section>`;
}

function getFreeEntryPicks(competitions, n) {
  return competitions
    .filter((competition) => shared.getEntryCostLabel(competition) === "Free entry")
    .slice()
    .sort((left, right) => {
      const highValueDiff = Number(right.isHighValue === true) - Number(left.isHighValue === true);
      if (highValueDiff !== 0) {
        return highValueDiff;
      }

      return new Date(left.closingDate) - new Date(right.closingDate);
    })
    .slice(0, n);
}

function getTrendingCompetitions(competitions, n) {
  return competitions
    .filter((competition) => shared.isHighValueCompetition(competition) || shared.shouldShowHotBadge(competition))
    .slice()
    .sort((left, right) => {
      const leftScore = (left.isHighValue ? 10 : 0) + (shared.isClosingWithinDays(left.closingDate, 7) ? 5 : 0);
      const rightScore = (right.isHighValue ? 10 : 0) + (shared.isClosingWithinDays(right.closingDate, 7) ? 5 : 0);

      if (rightScore !== leftScore) {
        return rightScore - leftScore;
      }

      return new Date(left.closingDate) - new Date(right.closingDate);
    })
    .slice(0, n);
}

function getLatestAddedCompetitions(competitions, n) {
  return competitions
    .slice()
    .sort((left, right) => {
      const leftChecked = new Date(left.lastChecked || 0).getTime() || 0;
      const rightChecked = new Date(right.lastChecked || 0).getTime() || 0;

      if (rightChecked !== leftChecked) {
        return rightChecked - leftChecked;
      }

      return new Date(left.closingDate) - new Date(right.closingDate);
    })
    .slice(0, n);
}

function hasHomepageReadyData(competition) {
  return Boolean(
    competition &&
      (competition.sourceUrl || competition.url) &&
      (competition.termsUrl || competition.sourceUrl || competition.url) &&
      competition.closingDate &&
      competition.entryFeeLabel &&
      competition.category
  );
}

function compareHomepageCandidateScore(left, right) {
  const leftScore =
    (hasHomepageReadyData(left) ? 20 : 0) +
    (shared.isHighValueCompetition(left) ? 10 : 0) +
    (left.image ? 3 : 0) +
    (left.termsUrl ? 2 : 0);
  const rightScore =
    (hasHomepageReadyData(right) ? 20 : 0) +
    (shared.isHighValueCompetition(right) ? 10 : 0) +
    (right.image ? 3 : 0) +
    (right.termsUrl ? 2 : 0);

  if (rightScore !== leftScore) {
    return rightScore - leftScore;
  }

  return new Date(left.closingDate) - new Date(right.closingDate);
}

function getHomepageTopPicks(competitions) {
  const selectedSlugs = new Set();
  const pick = (candidates) => {
    const winner = candidates
      .filter(hasHomepageReadyData)
      .filter((competition) => !selectedSlugs.has(shared.getCompetitionSlug(competition)))
      .slice()
      .sort(compareHomepageCandidateScore)[0];

    if (winner) {
      selectedSlugs.add(shared.getCompetitionSlug(winner));
    }

    return winner;
  };

  return [
    {
      label: "Best free-entry pick",
      competition: pick(competitions.filter((competition) => shared.getEntryCostLabel(competition) === "Free entry")),
    },
    {
      label: "Best high-value pick",
      competition: pick(competitions.filter((competition) => shared.isHighValueCompetition(competition))),
    },
    {
      label: "Closing soon pick",
      competition: pick(competitions.filter((competition) => shared.isClosingWithinDays(competition.closingDate, 14))),
    },
  ].filter((entry) => entry.competition);
}

function excludeCompetitionsBySlug(competitions, excludedSlugs, limit) {
  return competitions
    .filter((competition) => !excludedSlugs.has(shared.getCompetitionSlug(competition)))
    .slice(0, limit);
}

function renderTopPicksSection(topPicks) {
  if (topPicks.length === 0) {
    return "";
  }

  return `<section class="home-section home-section--top-picks" aria-label="Today's top competition picks">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">South African competitions</p>
              <h2 class="home-section__title">Featured competitions</h2>
            </div>
            <a class="home-section__link" href="/competitions/">View all live competitions</a>
          </div>
          <div class="top-picks-grid">
            ${topPicks.map((entry) => renderTopPickCard(entry)).join("\n            ")}
          </div>
          <nav class="home-competition-links" aria-label="More competition options">
            <a href="/free-competitions/">Free entry</a>
            <a href="/competitions-ending-soon/">Closing soon</a>
            <a href="/win-a-car/">Win a car</a>
            <a href="/category/cash/">Cash prizes</a>
            <a href="/new-competitions-south-africa/">Recently added</a>
            <a href="/best-competitions-south-africa-this-month/">This month's guide</a>
          </nav>
        </section>`;
}

function renderTopPickCard(entry) {
  const competition = entry.competition;
  const href = shared.getCompetitionPath(competition);
  const imageUrl = getCompetitionVisualUrl(competition);
  const imageMarkup = imageUrl
    ? `<img src="${escapeAttribute(imageUrl)}" alt="${escapeAttribute(competition.title)}" loading="lazy" onerror="this.remove()" />`
    : "";

  return `<article class="top-pick-card" ${renderCurrentCompetitionAttributes(competition)}>
              <a class="top-pick-card__media" href="${escapeAttribute(href)}" aria-label="${escapeAttribute(competition.title)} - view details">
                ${renderCompetitionVisualPlaceholder(competition, "top-pick-card__placeholder")}
                ${imageMarkup}
              </a>
              <div class="top-pick-card__body">
                <p class="top-pick-card__label">${escapeHtml(entry.label)}</p>
                <h3 class="top-pick-card__title"><a href="${escapeAttribute(href)}">${escapeHtml(shared.getCardHeadline(competition))}</a></h3>
                <div class="top-pick-card__meta">
                  <span>${escapeHtml(competition.brand || "Official promoter")}</span>
                  <span>${escapeHtml(shared.getEntryCostLabel(competition))}</span>
                  <span>${escapeHtml(getAbsoluteClosingLabel(competition.closingDate))}</span>
                </div>
                <a class="top-pick-card__cta" href="${escapeAttribute(href)}">View details</a>
              </div>
            </article>`;
}

function renderIntentTilesSection() {
  const intentLinks = [
    { label: "Win a car", href: "/win-a-car/", text: "Vehicle prizes and car-focused campaigns" },
    { label: "Cash prizes", href: "/category/cash/", text: "Money prizes with clear cost labels" },
    { label: "Vouchers", href: "/category/vouchers/", text: "Gift cards, store credit and reward prizes" },
    { label: "Holidays & travel", href: "/category/holidays/", text: "Trips, getaways and accommodation prizes" },
    { label: "Electronics", href: "/category/tech/", text: "Phones, gaming, TVs and gadget prizes" },
    { label: "Groceries", href: "/category/groceries/", text: "Grocery vouchers, baskets and food-shopping prizes" },
    { label: "Experiences", href: "/category/experiences/", text: "Tickets, events, adventures and meet-and-greets" },
    { label: "All competitions", href: "/competitions/", text: "Every active, published Freehub listing" },
  ];

  return `<section class="home-section home-section--intent" aria-label="Browse competitions by prize">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">Browse by Prize</p>
              <h2 class="home-section__title">What would you like to win?</h2>
            </div>
          </div>
          <div class="intent-tile-grid">
            ${intentLinks
              .map(
                (link) => `<a class="intent-tile" href="${escapeAttribute(link.href)}">
                  <span class="intent-tile__label">${escapeHtml(link.label)}</span>
                  <span class="intent-tile__text">${escapeHtml(link.text)}</span>
                </a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function renderLatestRowsSection(competitions) {
  if (competitions.length === 0) {
    return "";
  }

  return `<section class="home-section home-section--latest-rows" aria-label="Latest checked competitions">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">Latest Added</p>
              <h2 class="home-section__title">Recently checked competitions</h2>
            </div>
            <a class="home-section__link" href="/new-competitions-south-africa/">View new competitions</a>
          </div>
          <div class="latest-rows">
            ${competitions.map(renderLatestCompetitionRow).join("\n            ")}
          </div>
        </section>`;
}

function renderLatestCompetitionRow(competition) {
  return `<a class="latest-row" ${renderCurrentCompetitionAttributes(competition)} href="${escapeAttribute(shared.getCompetitionPath(competition))}">
              <span class="latest-row__title">${escapeHtml(competition.title)}</span>
              <span class="latest-row__meta">${escapeHtml(shared.getEntryCostLabel(competition))}</span>
              <span class="latest-row__meta">${escapeHtml(getAbsoluteClosingLabel(competition.closingDate))}</span>
            </a>`;
}

function renderHomepageHeroGuide(competitions) {
  const links = [
    { label: "Free Stuff", value: "Resources, samples and rewards", href: "/free-stuff-south-africa/" },
    ...(OFFERS_ENABLED ? [{ label: "Coupons & Deals", value: "Discounts with the conditions explained", href: "/offers/" }] : []),
    {
      label: "Competitions",
      value: "Prize draws with costs and deadlines",
      href: "/competitions/",
    },
    ...(airtimeDashSettings.enabled ? [{ label: "Airtime Dash", value: "Play our free maze game", href: "/play/airtime-dash/" }] : []),
  ];

  return `<aside class="home-hero-guide" aria-label="Explore Freehub">
            <p class="home-hero-guide__kicker">Start here</p>
            <h2>Choose what matters today</h2>
            <p class="home-hero-guide__intro">Something useful, a saving or a chance to win.</p>
            <div class="home-hero-guide__links">
              ${links
                .map(
                  (link) => `<a href="${escapeAttribute(link.href)}"${link.href === "/play/airtime-dash/" ? ' data-airtime-dash-placement="home-start-here"' : ""}>
                    <span>${escapeHtml(link.label)}</span>
                    <strong>${escapeHtml(link.value)}</strong>
                  </a>`
                )
                .join("\n              ")}
            </div>
          </aside>`;
}

function renderAirtimeDashPromotion({ compact = false, placement = "home-feature" } = {}) {
  if (!airtimeDashSettings.enabled) return "";
  const headingId = `airtime-dash-promo-${placement}`;
  // Keep discovery evergreen: the game loads current prize availability and rules.
  return `<section class="airtime-dash-promo${compact ? " airtime-dash-promo--compact" : ""}" aria-labelledby="${escapeAttribute(headingId)}">
          <div class="airtime-dash-promo__body">
            <p class="section-kicker">The FreeHub arcade</p>
            <h2 id="${escapeAttribute(headingId)}">${compact ? "Take a break. Play Airtime Dash." : "Airtime Dash. Can your friends beat you?"}</h2>
            <p>${compact ? "Three lives. Endless ranked levels. Try the free maze game, then challenge your friends to beat your verified score." : "Guide our Hadeda through the maze, collect tokens and dodge the pursuers. Three lives. Endless ranked levels. How far can you go?"}</p>
            <a class="airtime-dash-promo__cta" href="/play/airtime-dash/" data-airtime-dash-placement="${escapeAttribute(placement)}">Play Airtime Dash <span aria-hidden="true">&rarr;</span></a>
            <p class="airtime-dash-promo__note">Try the 25-second practice without an account. Sign in for prize entry; SA residents 18+. Check the current prize and rules on the game page. Practice scores do not count.</p>
          </div>
          ${compact ? "" : '<img class="airtime-dash-promo__art" src="/assets/airtime-dash/share-v1.png" alt="FreeHub Airtime Dash artwork with our Hadeda mascot and game maze" width="1200" height="630" loading="lazy" decoding="async" />'}
        </section>`;
}

function renderHomepageValueSection() {
  // Reuse the public catalogues: held, expired and overdue offers stay excluded.
  const bookDash = FREE_RESOURCES.find((resource) => resource.name === "Book Dash");
  const offer = publicOffers.find((item) => item.id === "capitec-snappi-extra-15-percent") || publicOffers[0];
  const picks = [
    ...(bookDash ? [{
      type: "Free reading", title: "Read and download children's books",
      text: "Book Dash shares African picture books online. Start with digital reading; printing and mobile data can still cost money.",
      href: "/free-childrens-books-south-africa/", action: "Explore free books",
    }] : []),
    ...(offer ? [{
      type: offer.type === "coupon" ? "Conditional discount" : "Deal · check requirements",
      title: offer.title, text: `${offer.summary} ${offer.terms}`,
      href: offerData.getOfferPath(offer), action: "Check offer details",
    }] : []),
  ];
  if (!picks.length) return "";
  return `<section class="home-section home-section--value" aria-labelledby="home-value-title">
          <div class="home-section__header"><div>
            <p class="section-kicker">Beyond the prize draw</p>
            <h2 class="home-section__title" id="home-value-title">Worth exploring</h2>
          </div><a class="home-section__link" href="/free-stuff-south-africa/">Explore free stuff</a></div>
          <p class="home-section__intro">A free resource gives you something to use. A discount reduces a qualifying purchase. A competition offers a chance to win. Check which applies before signing up or spending.</p>
          <div class="home-value-grid">${picks.map((pick) => `<article class="home-value-item">
            <p class="section-kicker">${escapeHtml(pick.type)}</p>
            <h3><a href="${escapeAttribute(pick.href)}">${escapeHtml(pick.title)}</a></h3>
            <p>${escapeHtml(pick.text)}</p>
            <a class="home-section__link" href="${escapeAttribute(pick.href)}">${escapeHtml(pick.action)}</a>
          </article>`).join("\n")}</div>
        </section>`;
}

function renderGrocerySavingsPromotion() {
  if (!GROCERY_PAGES.length) return "";
  return `<section class="home-cta" aria-label="Grocery Savings guides">
          <div><p class="section-kicker">Everyday savings</p><h2 class="home-cta__title">Compare discount grocery stores before you shop</h2>
          <p class="home-section__intro">Find stores for your area, compare checked pack prices and include delivery costs in your decision.</p></div>
          <div class="home-cta__actions"><a class="btn btn--primary" href="/grocery-savings/">Explore Grocery Savings</a>
          <a class="btn btn--secondary" href="/discount-grocery-stores-south-africa/">Compare stores</a></div></section>`;
}

function renderHomepageResourcesSection() {
  const guides = [
    { image: "learning", title: "Free online courses", text: "Compare learning options, entry requirements and any certificate or exam fees before you enrol.", action: "Explore courses", href: "/free-online-courses-south-africa/" },
    { image: "stories", title: "Children’s books & stories", text: "Find picture books, audio stories and reading resources in South African languages.", action: "Find a story", href: "/free-childrens-books-south-africa/" },
    { image: "samples", title: "Samples & product testing", text: "See how sample requests and product testing work, including delivery costs and selection rules.", action: "Check sample options", href: "/free-samples-south-africa/" },
    { image: "students", title: "Student tools & discounts", text: "Explore software, study tools and student discounts, with eligibility and renewal costs explained.", action: "See student resources", href: "/student-freebies-discounts-south-africa/" },
  ];
  return `<section class="home-section" aria-labelledby="home-resources-title">
          <div class="home-section__header"><div><p class="section-kicker">Practical guides</p>
            <h2 class="home-section__title" id="home-resources-title">Useful beyond today</h2></div>
            <a class="home-section__link" href="/guides/">All guides</a></div>
          <div class="home-resource-grid">${guides.map((guide) => `<article>
            <a class="home-resource-card" href="${guide.href}" aria-labelledby="home-guide-${guide.image}">
              <img src="/assets/home-guides/${guide.image}-v1-480.webp" srcset="/assets/home-guides/${guide.image}-v1-480.webp 480w, /assets/home-guides/${guide.image}-v1-960.webp 960w" sizes="(max-width: 600px) 96px, (max-width: 1099px) calc((100vw - 6rem) / 2), 270px" width="480" height="320" alt="" loading="lazy" decoding="async">
              <div class="home-resource-card__body"><h3 id="home-guide-${guide.image}">${escapeHtml(guide.title)}</h3><p>${escapeHtml(guide.text)}</p>
              <span class="home-resource-card__action">${guide.action} <span aria-hidden="true">→</span></span></div>
            </a>
          </article>`).join("\n")}</div>
        </section>`;
}

function renderHomepageClubSection() {
  return `<section class="home-cta home-cta--club" aria-label="My competitions and alerts">
          <div>
            <p class="section-kicker">My competitions</p>
            <h2 class="home-cta__title">Save competitions and get reminders</h2>
            <p class="home-section__intro">Create a free account to save listings, track what you entered or skipped, and keep useful competition alerts in one place. Email competition alerts are optional.</p>
          </div>
          <div class="home-cta__actions">
            <a class="btn btn--primary" href="/club/">My competitions</a>
            <a class="btn btn--secondary" href="/competitions-ending-soon/">See deadlines</a>
          </div>
          ${renderGlobalAuthPanel({
            id: "home-club",
            title: "Get email alerts",
            text: "Choose free competition emails when you sign in. You can unsubscribe in your account anytime.",
          })}
        </section>`;
}

function renderHomepageGuidesSection() {
  const guides = [
    { label: "Best competitions this month", href: "/best-competitions-south-africa-this-month/" },
    { label: "Where to find free stuff", href: "/free-stuff-south-africa/" },
    { label: "Win a car competitions", href: "/win-a-car/" },
    { label: "Free entry competitions", href: "/free-competitions/" },
    { label: "Enter safely", href: "/how-to-enter-competitions-safely/" },
    { label: "Purchase required explained", href: "/purchase-required-competitions-explained/" },
  ];

  return `<section class="home-section home-section--guides" aria-label="Competition guides">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">Guides</p>
              <h2 class="home-section__title">Read before you enter</h2>
            </div>
            <a class="home-section__link" href="/guides/">View guides</a>
          </div>
          <div class="guide-card-grid">
            ${guides
              .map((guide) => `<a class="guide-card" href="${escapeAttribute(guide.href)}">${escapeHtml(guide.label)}</a>`)
              .join("\n            ")}
          </div>
        </section>`;
}

function renderHomeTrustSection() {
  return `<section class="home-section home-section--trust" aria-label="Why trust Freehub">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">Why trust Freehub?</p>
              <h2 class="home-section__title">Know what you are opening</h2>
            </div>
            <a class="home-section__link" href="/about/">How Freehub works</a>
          </div>
          <div class="trust-grid">
            <article class="trust-card">
              <span class="trust-card__label">Official sources</span>
              <h3>Go to the source</h3>
              <p>FreeHub runs Airtime Dash. For other listings, read the details here, then follow the official provider or promoter link to enter or claim. <a href="/how-we-verify-competitions/">How we check competitions</a>.</p>
            </article>
            <article class="trust-card">
              <span class="trust-card__label">Freshness</span>
              <h3>Check dates and availability</h3>
              <p>Look for the listing's checked date and any deadline. Stock, places and provider terms can change; confirm availability before travelling, signing up or paying.</p>
            </article>
            <article class="trust-card">
              <span class="trust-card__label">Transparency</span>
              <h3>Costs and requirements are labelled</h3>
              <p>A free-entry draw is not a guaranteed free item. Discounts may require spending, rewards may need an account, and sample requests may involve selection or delivery costs.</p>
            </article>
          </div>
        </section>`;
}

function renderVerticalDiscoveryLinks() {
  if (generatedVerticalPagesForLinks.length === 0) {
    return "";
  }

  return `<section class="internal-links" aria-label="Ways to enter competitions">
          <p class="internal-links__title">Ways to Enter Competitions</p>
          <div class="internal-links__list">
            ${generatedVerticalPagesForLinks
              .map(
                (page) =>
                  `<a class="internal-links__link" href="${escapeAttribute(page.path)}">${escapeHtml(
                    page.heading
                  )} (${page.competitionCount})</a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function getReviewedPicks(surface, competitions) {
  const collections = { competition: competitions, resource: ALL_FREE_RESOURCES, offer: publicOffers };
  return getEligibleEditorialPicks(editorialPicks, collections, surface);
}

function renderReviewedPicks(picks, surface) {
  return createEditorialRenderer({ escapeHtml, escapeAttribute, getImage: getCompetitionVisualUrl, renderPlaceholder: renderCompetitionVisualPlaceholder, renderDisclosure: renderEditorialImageDisclosure, offersEnabled: OFFERS_ENABLED, resourceImages: listingImages }).renderSection(picks, surface);
}

function renderHomepage(competitions) {
  const refinedPromotions = promotions.replacesLegacy("/");
  const homeRouteContext = { type: "home", slug: null, path: "/" };
  const ogImage = shared.DEFAULT_OG_IMAGE;
  const reviewed = getReviewedPicks("home", competitions);
  const topPicks = reviewed.filter(pick => pick.kind === "competition").map(pick => ({ competition: pick.record }));
  const structuredData = shared.buildStructuredData(topPicks.map((entry) => entry.competition), homeRouteContext);
  structuredData.name = "Featured competitions";
  const heroGuideMarkup = renderHomepageHeroGuide(competitions);

  const noscriptLinks = competitions
    .slice(0, 6)
    .map((c) => {
      const slug = shared.getCompetitionSlug(c);
      return `          <li><a href="${escapeAttribute(`/competition/${slug}/`)}">${escapeHtml(c.title)}</a></li>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>South African Competitions, Free Stuff & Savings | Freehub</title>
    <meta name="description" content="Explore free resources, rewards, coupons, deals and South African competitions, with official links and clear costs, eligibility and requirements." />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(shared.CANONICAL_ORIGIN)}/" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="South African Competitions, Free Stuff & Savings | Freehub" />
    <meta property="og:description" content="Explore free resources, rewards, savings and South African competitions. Check costs and requirements, then continue to the official source." />
    <meta property="og:url" content="${escapeAttribute(shared.CANONICAL_ORIGIN)}/" />
    <meta property="og:image" content="${escapeAttribute(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="South African Competitions, Free Stuff & Savings | Freehub" />
    <meta name="twitter:description" content="Explore free resources, rewards, savings and South African competitions. Check costs and requirements, then continue to the official source." />
    <meta name="twitter:image" content="${escapeAttribute(ogImage)}" />
    <script id="structured-data-organization" type="application/ld+json">${escapeScript(JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${shared.CANONICAL_ORIGIN}/#organization`,
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
        logo: `${shared.CANONICAL_ORIGIN}/assets/responsive/fh-logo-640.webp`,
      sameAs: [FACEBOOK_PAGE_URL],
    }))}</script>
    <script id="structured-data-itemlist" type="application/ld+json">${escapeScript(JSON.stringify(structuredData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead("{ page_type: 'home' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}

    <div class="site-shell site-shell--home"${refinedPromotions ? ' data-promotion-layout="home"' : ""}>
      ${renderTopNavigation({ active: "home" })}
      <header class="hero hero--home">
        <div class="hero__layout">
          <div class="hero__copy mascot-intro">
            ${renderMascot("welcome", { heading: true })}
            <h1 id="pageTitle">Find free stuff, savings and competitions in South Africa</h1>
            <p class="hero__text" id="pageIntro">Explore free resources, rewards, coupons, deals and competitions—with official links and clear information about costs and requirements.</p>
            ${renderUpdatedNotice()}
          </div>
          ${heroGuideMarkup}
        </div>
      </header>

      <main id="main-content" class="main-content">
        <noscript>
          <section class="noscript-shell" aria-label="Competition links">
            <h2>Competition links</h2>
            <p>Browse a quick set of competition pages if JavaScript is unavailable.</p>
            <ul class="noscript-links">
${noscriptLinks}
            </ul>
          </section>
        </noscript>
        ${refinedPromotions ? "" : renderWhatsAppChannelCta(null, { compact: true, placement: "home-discovery" })}
        ${renderReviewedPicks(reviewed, "home")}${refinedPromotions ? `<aside class="fh-whatsapp-quiet" aria-label="WhatsApp competition updates"><span>Want new competition alerts?</span><a href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer" data-whatsapp-placement="home-discovery">Follow FreeHub on WhatsApp</a></aside>` : ""}
        ${renderIntentTilesSection()}${promotions.render("/")}
        ${refinedPromotions ? renderHomepageResourcesSection() : renderAirtimeDashPromotion()}
        ${refinedPromotions ? `<div class="fh-home-tools" aria-label="More ways to use FreeHub">${renderAirtimeDashPromotion({ compact: true })}${renderGrocerySavingsPromotion()}</div>` : renderGrocerySavingsPromotion() + renderHomepageResourcesSection()}
        ${renderHomeTrustSection()}
        ${promotions.replacesLegacy("/") ? "" : renderDatacostPromo({
          placement: "home-after-featured",
          compact: true,
          heading: "Make sense of your mobile costs",
          text: "Compare South African data and airtime options on our partner site, DataCost.co.za. Check prices and validity before choosing a bundle.",
        })}
        ${renderGuestAdSlot("home-latest")}
        ${renderHomepageClubSection()}
        <p><a href="/${SLANG_SLUG}/">Just for fun · South African slang</a></p>
      </main>

      ${renderSiteFooter()}
    </div>

    <script src="/shared/page-data.js" defer></script>
    <script src="/app.js" defer></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderFreeStuffParentPage(page) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/${page.slug}/`;
  const usefulLinks = getTrustPageUsefulLinks(page);
  const pageResources = getTrustPageResources(page);
  const featuredOpportunities = [
    ...approvedPublicOpportunities.filter((opportunity) => opportunity.type === "free_sample").slice(0, 1),
    ...approvedPublicOpportunities.filter((opportunity) => opportunity.type === "product_testing").slice(-1),
    ...approvedPublicOpportunities.filter((opportunity) => opportunity.type === "birthday_freebie").slice(0, 1),
  ];
  const faqItems = Array.isArray(page.faq) ? page.faq : [];
  const resourceStructuredData = freeResourceRenderer.buildFreeResourceItemList({
    resources: pageResources,
    name: "Official programmes, services and directories",
  });
  const opportunityStructuredData = opportunityRenderer.buildOpportunityItemList({
    opportunities: featuredOpportunities,
    name: "Current verified opportunities",
  });
  const faqStructuredData = buildTrustPageFaqStructuredData(faqItems);
  const articleData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.heading,
    description: page.description,
    image: shared.DEFAULT_OG_IMAGE,
    datePublished: page.datePublished || getTrustPageLastmod(page),
    dateModified: getTrustPageLastmod(page),
    author: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
    publisher: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
      logo: {
        "@type": "ImageObject",
        url: `${shared.CANONICAL_ORIGIN}/FH%20logo.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
  };
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: page.heading,
    description: page.description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${shared.CANONICAL_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: page.heading,
        item: canonicalUrl,
      },
    ],
  };

  // Remove tag indentation only; retain content, line breaks and all cards.
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeAttribute(page.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(page.title)}" />
    <meta property="og:description" content="${escapeAttribute(page.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(page.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(page.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(structuredData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <script id="structured-data-article" type="application/ld+json">${escapeScript(JSON.stringify(articleData))}</script>
    ${resourceStructuredData ? `<script id="structured-data-itemlist" type="application/ld+json">${escapeScript(JSON.stringify(resourceStructuredData))}</script>` : ""}
    ${opportunityStructuredData ? `<script id="structured-data-opportunities" type="application/ld+json">${escapeScript(JSON.stringify(opportunityStructuredData))}</script>` : ""}
    ${faqStructuredData ? `<script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>` : ""}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderEditorialAdStyles(page.slug)}
    ${RESOURCE_GUIDES.length ? '<link rel="stylesheet" href="/shared/resource-guides.css" />' : ""}
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead("{ page_type: 'free_stuff_parent', trust_page: 'free-stuff-south-africa' }")}
    ${renderMetaPixelHead()}
  </head>
  <body data-free-stuff-parent-version="3">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "free-stuff" })}
      ${renderModernHero({
        className: "hero--utility hero--trust hero--compact",
        mascotPose: "read",
        eyebrow: "Free resources",
        heading: page.heading,
        intro: "Find free reading, learning and practical support. Check each resource’s requirements and costs before using it.",
        updatedMarkup: renderUpdatedNotice(),
        actions: [],
        trustItems: [],
      })}

      <main id="main-content" class="main-content trust-page free-stuff-parent">
        ${LIFECYCLE_REFERENCE_DATE_ISO <= "2026-09-27" ? `<section class="state-card" data-valid-through="2026-09-27" aria-label="Free park entry dates"><h2>Planning a September day out?</h2><p>Check official dates and entry rules before travelling.</p><a class="btn btn--secondary" href="/free-parks-entry-south-africa-september-2026/">See September 2026 park dates</a></section>` : ""}
${renderFreeStuffParentContent({ page, pageResources, featuredOpportunities, usefulLinks, faqItems })}
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/discovery-analytics.js"></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`.replace(/^[ \t]+(?=<(?!a class="site-topbar__link))/gm, "");
}

function renderFreeStuffParentContent({ page, pageResources, featuredOpportunities, usefulLinks, faqItems }) {
  const definitionSections = page.sections.slice(0, 2);
  const guidanceSections = page.sections.slice(2);

  return `        <section class="free-stuff-answer"><h2>Start with what you need</h2><p>Read a story, learn a skill or find practical support through official resources. Samples and account rewards have extra conditions: check requirements before signing up.</p></section>

        ${renderFreeStuffChildNavigation()}${promotions.render(`/${page.slug}/`)}

        ${renderGuestAdSlot("free-stuff-before-resources")}

        ${opportunityRenderer.renderOpportunitySection({
          opportunities: featuredOpportunities,
          heading: "Current verified opportunities",
          pageType: "free_stuff_parent",
          cardVariant: "compact",
        })}

        ${renderGroupedFreeResources(pageResources)}

        ${renderEditorialBanner(page.slug)}

        ${renderFreeStuffCompetitionCallout()}

        ${renderTrustPageSections(guidanceSections, "Trust and verification guidance")}

        ${renderTrustChecklist(page)}
        ${promotions.replacesLegacy(`/${page.slug}/`) ? "" : renderDatacostPromo({
          placement: `trust-${page.slug}`,
          compact: true,
          ussd: true,
        })}

        ${renderTrustPageUsefulLinks(usefulLinks)}

        ${renderTrustFaqSection(faqItems)}`;
}

function renderGroupedFreeResources(resources) {
  const groups = [
    ...(resources.some(resource => resource.category === "entertainment") ? [{ id: "entertainment", heading: "Watch & listen" }] : []),
    { id: "childrens-books", heading: "Read with children" },
    ...(resources.some((resource) => resource.category === "school-resources")
      ? [{ id: "school-resources", heading: "Find school learning resources" }]
      : []),
    { id: "online-courses", heading: "Learn a skill" },
    { id: "credit-report", heading: "Check your credit report" },
    { id: "consumer-support", heading: "Get consumer support" },
    { id: "family-support", heading: "Find family and work support" },
    { id: "samples", heading: "Explore sample programmes" },
    { id: "rewards", heading: "Check account and app rewards" },
  ];
  return `<nav class="resource-needs" aria-label="Resources by purpose">${groups.map(group => `<a href="#resources-${group.id}">${group.heading}</a>`).join("")}</nav>` + groups.map(group => `<div id="resources-${group.id}">${freeResourceRenderer.renderFreeResourceSection({ resources: resources.filter(resource => resource.category === group.id), heading: group.heading, showDescription: false, pageType: "free_stuff_parent", kicker: "Official resources" })}</div>`).join("\n");
}

function renderTrustPageSections(sections, label) {
  return `<section class="trust-page__content" aria-label="${escapeAttribute(label)}">
          ${sections
            .map(
              (section) => `<article class="trust-page__section">
            <h2>${escapeHtml(section.heading)}</h2>
            ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n            ")}
          </article>`
            )
            .join("\n          ")}
        </section>`;
}

function renderFreeStuffChildNavigation() {
  return `<nav class="free-stuff-child-nav" aria-label="Free Stuff categories">
          ${FREE_STUFF_CHILD_LINKS.map(
            (link) => `<a class="free-stuff-child-nav__link" href="${escapeAttribute(link.href)}" data-discovery-action="card" data-entity-kind="resource_category" data-content-type="${escapeAttribute(link.contentType)}" data-destination-path="${escapeAttribute(link.href)}" data-page-type="free_stuff_parent">${escapeHtml(link.label)}</a>`
          ).join("\n          ")}
        </nav>`;
}

function renderFreeStuffCompetitionCallout() {
  return `<section class="free-stuff-competition-callout" aria-label="Competition discovery">
          <div>
            <p class="section-kicker">Competitions stay separate</p>
            <h2>Looking for current prize draws?</h2>
            <p>Freehub tracks competitions in a separate inventory with closing dates, entry costs and promoter evidence. A free-entry competition is not presented as a claimable free item.</p>
          </div>
          <div class="free-stuff-competition-callout__links">
            <a class="btn btn--primary" href="/competitions/">Browse Competitions</a>
            <a class="btn btn--secondary" href="/free-competitions/">Free-entry Competitions</a>
          </div>
        </section>`;
}

function renderTrustPageUsefulLinks(usefulLinks) {
  return `<section class="internal-links" aria-label="Useful Freehub pages">
          <p class="internal-links__title">Useful Freehub Pages</p>
          <div class="internal-links__list">
            ${usefulLinks
              .map(
                (link) =>
                  `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function renderFreeSamplesRouteFinder({
  sampleOpportunities,
  testingOpportunities,
  programmes,
  panels,
  explainers,
  pageResources,
}) {
  const routes = [
    ...(sampleOpportunities.length > 0
      ? [
          {
            href: "#current-samples",
            label: "Current verified samples",
            count: sampleOpportunities.length,
            description: "Official requests checked for cost, eligibility, delivery and selection details.",
          },
        ]
      : []),
    ...(testingOpportunities.length > 0
      ? [
          {
            href: "#current-product-tests",
            label: "Current product tests",
            count: testingOpportunities.length,
            description: "Apply for selected creator campaigns with the account and content tasks shown.",
          },
        ]
      : []),
    {
      href: "#brand-sample-programmes",
      label: "Official brand programmes",
      count: programmes.length,
      description: "Go directly to named brands offering a sample-request route.",
    },
    {
      href: "#product-testing-panels",
      label: "Product-testing panels",
      count: panels.length,
      description: "Apply for selected tests where feedback or reviews may be required.",
    },
    {
      href: "#sample-explainer",
      label: "How product testing works",
      count: explainers.length,
      description: "Understand selection and return rules before joining a programme.",
    },
  ].filter((route) => route.count > 0);
  const reviewDates = [
    ...pageResources.map((resource) => resource.lastReviewed),
    ...sampleOpportunities.map((opportunity) => opportunity.lastVerifiedAt || opportunity.updatedAt),
    ...testingOpportunities.map((opportunity) => opportunity.lastVerifiedAt || opportunity.updatedAt),
  ]
    .filter(Boolean)
    .sort();
  const latestReviewDate = reviewDates[reviewDates.length - 1];

  const opportunityCount = sampleOpportunities.length + testingOpportunities.length;
  const routeHeading = opportunityCount > 0
    ? `${pageResources.length} reviewed routes plus ${opportunityCount} current opportunities`
    : `${pageResources.length} reviewed sample routes, clearly separated`;

  return `<section class="sample-route-finder" id="sample-options" aria-labelledby="sample-route-finder-title">
          <div class="sample-route-finder__header">
            <div>
              <p class="section-kicker">Start here</p>
              <h2 id="sample-route-finder-title">${escapeHtml(routeHeading)}</h2>
            </div>
            ${latestReviewDate ? `<p class="sample-route-finder__reviewed">Latest source check: ${escapeHtml(shared.formatDate(latestReviewDate))}</p>` : ""}
          </div>
          <p class="sample-route-finder__intro">Choose the route that matches what you actually want. A direct brand request, a brand programme and a testing-panel application are not the same promise.</p>
          <nav class="sample-route-finder__grid" aria-label="Free sample options">
            ${routes
              .map(
                (route) => `<a class="sample-route-card" href="${escapeAttribute(route.href)}">
              <span class="sample-route-card__count">${escapeHtml(String(route.count))}</span>
              <strong>${escapeHtml(route.label)}</strong>
              <span>${escapeHtml(route.description)}</span>
            </a>`
              )
              .join("\n            ")}
          </nav>
        </section>`;
}

function renderFreeSamplesPage(page) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/${page.slug}/`;
  const pageResources = getTrustPageResources(page);
  const panels = pageResources.filter((resource) => resource.sampleResourceType === "product_testing_panel");
  const programmes = pageResources.filter((resource) => resource.sampleResourceType === "brand_sample_programme");
  const explainers = pageResources.filter((resource) => resource.sampleResourceType === "editorial_guide");
  const sampleOpportunities = approvedPublicOpportunities.filter((opportunity) => opportunity.type === "free_sample");
  const testingOpportunities = approvedPublicOpportunities.filter((opportunity) => opportunity.type === "product_testing");
  const pageDescription = sampleOpportunities.length + testingOpportunities.length > 0
    ? `See ${sampleOpportunities.length} verified sample requests and ${testingOpportunities.length} current product-testing opportunities in South Africa, with costs, eligibility, delivery and last-checked dates.`
    : page.description;
  const heroIntro = "This guide shows where to get free samples in South Africa by separating direct requests, selected product tests and reviewed official programmes. Completely free means no purchase or delivery fee; provider limits or selection may still apply.";
  const faqItems = getFreeSamplesFaqItems();
  const resourceStructuredData = freeResourceRenderer.buildFreeResourceItemList({
    resources: pageResources,
    name: "Sample and product-testing routes",
  });
  const opportunityStructuredData = opportunityRenderer.buildOpportunityItemList({
    opportunities: sampleOpportunities,
    name: "Current verified samples",
  });
  const productTestingStructuredData = opportunityRenderer.buildOpportunityItemList({
    opportunities: testingOpportunities,
    name: "Current verified product-testing applications",
  });
  const faqStructuredData = buildTrustPageFaqStructuredData(faqItems);
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: page.heading,
    description: pageDescription,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: { "@type": "WebSite", name: "Freehub", url: `${shared.CANONICAL_ORIGIN}/` },
  };
  const articleData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.heading,
    description: pageDescription,
    image: shared.DEFAULT_OG_IMAGE,
    datePublished: page.datePublished,
    dateModified: getTrustPageLastmod(page),
    author: { "@type": "Organization", name: "Freehub", url: `${shared.CANONICAL_ORIGIN}/` },
    publisher: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
      logo: { "@type": "ImageObject", url: `${shared.CANONICAL_ORIGIN}/FH%20logo.png` },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: page.heading, item: canonicalUrl },
    ],
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeAttribute(pageDescription)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(page.title)}" />
    <meta property="og:description" content="${escapeAttribute(pageDescription)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(page.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(pageDescription)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(structuredData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <script id="structured-data-article" type="application/ld+json">${escapeScript(JSON.stringify(articleData))}</script>
    <script id="structured-data-itemlist" type="application/ld+json">${escapeScript(JSON.stringify(resourceStructuredData))}</script>
    ${opportunityStructuredData ? `<script id="structured-data-opportunities" type="application/ld+json">${escapeScript(JSON.stringify(opportunityStructuredData))}</script>` : ""}
    ${productTestingStructuredData ? `<script id="structured-data-product-testing" type="application/ld+json">${escapeScript(JSON.stringify(productTestingStructuredData))}</script>` : ""}
    <script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderEditorialAdStyles(page.slug)}
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead("{ page_type: 'free_samples_vertical', trust_page: 'free-samples-south-africa' }")}
    ${renderMetaPixelHead()}
  </head>
  <body data-free-samples-page-version="4">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      ${renderModernHero({
        className: "hero--utility hero--trust",
        eyebrow: "Verified sample guide",
        mascotPose: "read",
        heading: page.heading,
        intro: heroIntro,
        actions:
          sampleOpportunities.length > 0
            ? [
                { label: "Current Sample Requests", href: "#current-samples", className: "btn--primary" },
                { label: "Testing & Sample Sites", href: "#sample-options", className: "btn--secondary" },
                { label: "Avoid Sample Scams", href: "#sample-safety", className: "btn--secondary" },
              ]
            : [
                { label: "Reviewed Sample & Testing Sites", href: "#sample-options", className: "btn--primary" },
                { label: "Avoid Sample Scams", href: "#sample-safety", className: "btn--secondary" },
              ],
        trustItems:
          sampleOpportunities.length + testingOpportunities.length > 0
            ? [
                `${sampleOpportunities.length} current sample requests`,
                `${testingOpportunities.length} current product tests`,
                `${pageResources.length} reviewed sites and programmes`,
              ]
            : [
                `${pageResources.length} reviewed sites and programmes`,
                "Current requests publish only after verification",
                "Official provider links",
              ],
      })}

      <main id="main-content" class="main-content trust-page free-samples-page">
        ${renderFreeSamplesRouteFinder({
          sampleOpportunities,
          testingOpportunities,
          programmes,
          panels,
          explainers,
          pageResources,
        })}

        <section class="trust-page__content" aria-label="Free samples definition">
          <article class="trust-page__section">
            <h2>Direct samples, testing panels and directories are different</h2>
            <p>A direct sample is a current request on an official brand page. Product-testing panels recruit selected members and do not guarantee a product. Directories and guides help you find campaigns but are not current offers themselves.</p>
            <p>Freehub keeps those routes visibly separate so a platform membership or application is never presented as a guaranteed free item.</p>
          </article>
        </section>

        <div id="current-samples" class="anchor-target">
        ${opportunityRenderer.renderOpportunitySection({
          opportunities: sampleOpportunities,
          heading: "Current verified samples",
          pageType: "free_samples_vertical",
          cardVariant: "full",
          kicker: "Direct requests on official brand sites",
          description: "These are direct requests on official brand sites. Each card states the cost, delivery, request limit and any suitability review; Freehub never receives form answers.",
        })}
        </div>

        <div id="current-product-tests" class="anchor-target">
        ${opportunityRenderer.renderOpportunitySection({
          opportunities: testingOpportunities,
          heading: "Current product-testing applications",
          pageType: "free_samples_vertical",
          cardVariant: "compact",
          kicker: "Selected creators only",
          description: "These are product or voucher exchanges for selected creators, not guaranteed samples. Each card summarises the exchange; open the details to check every account, audience and content requirement.",
        })}
        </div>

        <div id="brand-sample-programmes" class="anchor-target">
        ${freeResourceRenderer.renderFreeResourceSection({
          resources: programmes,
          heading: "Official brand sample programmes",
          description: "Official brand programmes can change or pause without notice. Check the current campaign, eligibility and delivery facts on the official site before sharing details.",
          pageType: "free_samples_vertical",
          kicker: "Brand sources",
        })}
        </div>

        ${renderEditorialBanner(page.slug)}

        <div id="product-testing-panels" class="anchor-target">
        ${freeResourceRenderer.renderFreeResourceSection({
          resources: panels,
          heading: "Product-testing panels",
          description: "These platforms recruit selected testers. Joining a panel does not guarantee that you will receive a product, and feedback or review tasks may be required.",
          pageType: "free_samples_vertical",
          kicker: "Selected testers only",
        })}
        </div>

        <div id="sample-explainer" class="anchor-target">
        ${freeResourceRenderer.renderFreeResourceSection({
          resources: explainers,
          heading: "International sample explainer",
          description: "This is a non-South-African explainer, not a current South African sample offer. Use it only to understand how international product-testing programmes work.",
          pageType: "free_samples_vertical",
          kicker: "Explainer only",
        })}
        </div>

        <section class="trust-page__content anchor-target" id="sample-safety" aria-label="Sample safety and privacy">
          <article class="trust-page__section">
            <h2>Safety and sensitive information</h2>
            <p>Apply only on the named provider's official website. Check delivery charges, selection rules, feedback duties and what information the provider will collect before submitting a form.</p>
            <p>Applications go directly to the named provider. Freehub does not receive or assess application answers, choose participants, pre-fill forms or guarantee that a sample or gifted product will be supplied.</p>
            <p>For medical-product samples, suitability and health-related information goes directly to the provider. Freehub does not provide medical suitability advice.</p>
          </article>
        </section>

        <section class="free-stuff-competition-callout" aria-label="Free competition distinction">
          <div>
            <p class="section-kicker">Competitions stay separate</p>
            <h2>Looking for free-entry prize draws?</h2>
            <p>Competitions have promoters, closing dates and entry mechanics. They remain a separate inventory and are not presented as claimable samples.</p>
          </div>
          <div class="free-stuff-competition-callout__links">
            <a class="btn btn--primary" href="/free-competitions/">Browse Free-entry Competitions</a>
          </div>
        </section>

        ${renderTrustFaqSection(faqItems)}
        ${renderTrustPageUsefulLinks(getTrustPageUsefulLinks(page))}
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/discovery-analytics.js"></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function getFreeSamplesFaqItems() {
  return [
    {
      question: "Where can I get free samples in South Africa?",
      answer: "Start with current requests on official brand pages. Product-testing panels can also recruit South African testers, but joining does not guarantee a product.",
    },
    {
      question: "Where can I get free sample boxes in South Africa?",
      answer: "Use the official brand programmes and product-testing panels listed above as starting points, then check the current campaign. Confirm which products are included, whether delivery or collection is available in South Africa, any delivery charge and the selection rules. This guide does not promise a general sample box: applying to a panel does not guarantee a box or product.",
    },
    {
      question: "Can I get free samples without buying anything first?",
      answer: "Sometimes. A verified sample marked completely free must have no purchase or delivery charge. Other programmes may have different conditions, so check the official terms.",
    },
    {
      question: "Do product-testing panels guarantee a free product?",
      answer: "No. Panels select participants for individual campaigns and may require questionnaires, feedback or reviews. Membership alone does not guarantee selection.",
    },
    {
      question: "How does Freehub verify a current sample?",
      answer: "Freehub checks the official campaign, cost, fulfilment, selection facts and review date. Medical-product sample evidence is reviewed at least every seven days while published.",
    },
    {
      question: "Does Freehub receive health or application information?",
      answer: "No. You submit information directly to the provider. Freehub does not receive, store, assess, proxy or pre-fill sample applications.",
    },
    {
      question: "How do I avoid fake sample offers?",
      answer: "Use the provider's official website, reject hidden delivery charges or card requests, and avoid survey pages that hide the provider or promise guaranteed high-value rewards.",
    },
  ];
}

function renderTrustPageNavigation(page) {
  if (page.slug === STUDENT_GUIDE.slug) return "";
  if (page.requiresOffers === true) {
    const links = [
      { label: "All offers", href: "/offers/" },
      { label: "Coupon codes", href: "/coupons/" },
      { label: "Deals", href: "/deals/" },
      { label: "Submit an offer", href: "/submit-an-offer/" },
    ];
    return `<nav class="category-nav" aria-label="Coupon and deal pages">
          ${links.map((link) => renderNavLink(link, `/${page.slug}/`)).join("\n          ")}
        </nav>`;
  }

  return `<nav class="category-nav" aria-label="Competition categories">
          ${CATEGORY_LINKS.map((link) => renderNavLink(link, `/${page.slug}/`)).join("\n          ")}
        </nav>`;
}

function renderAboutPage(page) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/about/`;
  const aboutPageData = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${canonicalUrl}#aboutpage`,
    name: page.heading,
    description: page.description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
    publisher: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
      logo: {
        "@type": "ImageObject",
        url: `${shared.CANONICAL_ORIGIN}/FH%20logo.png`,
      },
    },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${shared.CANONICAL_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "About Freehub",
        item: canonicalUrl,
      },
    ],
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeAttribute(page.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(page.title)}" />
    <meta property="og:description" content="${escapeAttribute(page.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(page.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(page.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-aboutpage" type="application/ld+json">${escapeScript(JSON.stringify(aboutPageData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderGoogleTagManagerHead("{ page_type: 'about', trust_page: 'about' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      ${renderModernHero({
        className: "hero--about hero--no-preview",
        mascotPose: "welcome",
        mascotAlt: "FreeHub’s hadeda mascot wearing a navy FreeHub cap and lanyard",
        mascotCaption: "Our hadeda mascot points the way around FreeHub.",
        eyebrow: "About Freehub",
        heading: page.heading,
        intro: page.intro,
        actions: [
          { label: "Explore Free Stuff", href: "/free-stuff-south-africa/", className: "btn--secondary" },
          ...(OFFERS_ENABLED ? [{ label: "Coupons & Deals", href: "/offers/", className: "btn--secondary" }] : []),
          { label: "Browse Live Competitions", href: "/competitions/", className: "btn--primary", attributes: 'data-about-event="about_browse_competitions_click" data-about-placement="hero"' },
          { label: "Create a Freehub account", href: "/club/", className: "btn--secondary", attributes: 'data-about-event="about_join_club_click" data-about-placement="hero"' },
          { label: "Follow on WhatsApp", href: WHATSAPP_CHANNEL_URL, className: "btn--whatsapp", target: "_blank", rel: "noopener noreferrer", attributes: 'data-about-event="about_whatsapp_click" data-about-placement="hero"' },
        ],
        trustItems: ["Official source links", "Clear entry-cost labels", "Free to browse", "Freehub does not collect entries"],
      })}

      <main id="main-content" class="main-content about-page">
        <nav class="breadcrumb about-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">About Freehub</span>
        </nav>

        <section class="about-intro about-section" aria-labelledby="about-why-heading">
          <div>
            <p class="section-kicker">Why Freehub exists</p>
            <h2 id="about-why-heading">Useful opportunities are scattered. The conditions should be easier to understand.</h2>
          </div>
          <div class="about-intro__copy">
            <p>Free resources, discounts, rewards and competitions appear across provider websites, apps and store promotions. A headline can hide an account requirement, delivery charge, purchase condition or closing date.</p>
            <p>Freehub organises the useful details so you can decide whether an opportunity suits you. Free Stuff covers resources, samples and rewards; Coupons & Deals explains conditional savings; Competitions covers prize draws. Browsing and source links are available without a Freehub account.</p>
          </div>
        </section>

        <section class="about-section" aria-labelledby="about-how-heading">
          <div class="about-section__header">
            <p class="section-kicker">How Freehub works</p>
            <h2 id="about-how-heading">From discovery to the official source</h2>
          </div>
          <ol class="about-steps">
            <li><span class="about-step__number" aria-hidden="true">01</span><div><h3>Discover</h3><p>Explore free resources, rewards and competitions, plus published coupons and deals from named providers.</p></div></li>
            <li><span class="about-step__number" aria-hidden="true">02</span><div><h3>Compare</h3><p>Check what you receive or could win, who qualifies, any deadline, and whether a purchase, account or other cost is involved.</p></div></li>
            <li><span class="about-step__number" aria-hidden="true">03</span><div><h3>Continue to the provider</h3><p>Continue to the official website, app, WhatsApp number, USSD code, social page or other route named by the promoter.</p></div></li>
            <li><span class="about-step__number" aria-hidden="true">04</span><div><h3>Save and track</h3><p>For competitions, signed-in users can save listings and mark them as interested, entered or skipped.</p></div></li>
          </ol>
        </section>

        <section class="about-checks about-section" aria-labelledby="about-checks-heading">
          <div class="about-checks__statement">
            <p class="section-kicker">What Freehub checks</p>
            <h2 id="about-checks-heading">Useful facts, checked against the public source where possible</h2>
            <p>Before publishing, Freehub looks for enough information to help someone make an informed click. Unclear or incomplete records can be held back for further review.</p>
            <a href="/how-we-verify-competitions/">Read the full listing-check process</a>
          </div>
          <ul class="about-check-list">
            <li><strong>Promoter and source</strong><span>The named brand, retailer, publisher or campaign page.</span></li>
            <li><strong>Prize and closing date</strong><span>What is advertised and when the entry period is due to end.</span></li>
            <li><strong>Entry route</strong><span>The official website, app, WhatsApp, USSD, social or in-store mechanic.</span></li>
            <li><strong>Eligibility</strong><span>Visible age, location, account or participation requirements.</span></li>
            <li><strong>Cost and conditions</strong><span>Free entry, purchase, paid entry, receipt, loyalty or account requirements.</span></li>
          </ul>
          <p class="about-caveat"><strong>Important:</strong> a checked listing is not a Freehub guarantee. Promotion details can change, and the promoter's current terms and conditions remain the final source of truth.</p>
        </section>

        <section class="about-club about-section" aria-labelledby="about-club-heading">
          <div class="about-club__copy">
            <p class="section-kicker">My competitions</p>
            <h2 id="about-club-heading">Enter more competitions without losing track</h2>
            <p>Your free account keeps your competition shortlist and entry status together. Use Google or an email sign-in link, so Freehub does not need to store a password.</p>
            <div class="about-actions">
              <a class="btn btn--primary" href="/club/" data-about-event="about_join_club_click" data-about-placement="club">Create a free account</a>
              <a class="btn btn--secondary" href="/club/">See all account features</a>
            </div>
          </div>
          <ul class="about-benefits">
            <li><strong>Save competitions</strong><span>Keep promising listings attached to your account.</span></li>
            <li><strong>Track your progress</strong><span>Mark listings as interested, entered or skipped.</span></li>
            <li><strong>Choose your alerts</strong><span>Keep optional alert preferences with your account.</span></li>
            <li><strong>Use across devices</strong><span>Sign in to pick up your competition shortlist wherever you browse.</span></li>
          </ul>
        </section>

        <section class="about-boundaries about-section" aria-labelledby="about-boundaries-heading">
          <div>
            <p class="section-kicker">Clear boundaries</p>
            <h2 id="about-boundaries-heading">Freehub helps you discover; the provider delivers</h2>
            <p>Freehub is an independent discovery and information service. A listing does not mean Freehub or an advertiser is the promoter.</p>
          </div>
          <ul>
            <li>We do not accept competition entries.</li>
            <li>We do not choose or contact winners for promoters.</li>
            <li>We do not supply or deliver prizes.</li>
            <li>We do not guarantee that an entry will be accepted.</li>
            <li>We do not replace the promoter's official terms.</li>
          </ul>
        </section>

        <section class="about-safety about-section" aria-labelledby="about-safety-heading">
          <div>
            <p class="section-kicker">Safety and transparency</p>
            <h2 id="about-safety-heading">Unexpected winner message? Pause before you pay or share details.</h2>
            <p>Check the message independently with the named promoter. Be suspicious of unofficial accounts, changed contact details, urgent payment demands or requests for passwords, PINs and one-time codes.</p>
          </div>
          <div class="about-safety__actions">
            <a class="btn btn--secondary" href="/how-to-enter-competitions-safely/" data-about-event="about_safety_guide_click" data-about-placement="safety">Read the competition safety guide</a>
            <a href="/fake-competition-winner-messages/">How to check a winner message</a>
            <a href="/report-a-competition/">Report a listing problem</a>
          </div>
        </section>

        <section class="about-promoters about-section" aria-labelledby="about-promoters-heading">
          <div>
            <p class="section-kicker">Brands, agencies and promoters</p>
            <h2 id="about-promoters-heading">Submit a public South African competition for review</h2>
            <p>Send the official source, entry requirements, closing date and prize details. Every submission is reviewed manually; submitting does not guarantee publication.</p>
          </div>
          <a class="btn btn--primary" href="/submit-a-competition/" data-about-event="about_submit_competition_click" data-about-placement="promoters">Submit a Competition</a>
        </section>

        <section class="trust-faq about-faq" aria-labelledby="about-faq-heading">
          <div class="about-section__header">
            <p class="section-kicker">Questions about Freehub</p>
            <h2 id="about-faq-heading">What first-time visitors usually want to know</h2>
          </div>
          <details class="trust-faq__item"><summary>Is Freehub free to use?</summary><p>Yes. Anyone can browse competition listings and open official promoter sources without creating an account. My competitions is also free.</p></details>
          <details class="trust-faq__item"><summary>Does Freehub run the competitions it lists?</summary><p>No. Freehub organises public competition information and links to promoter sources. The named promoter controls entries, winner selection and prize fulfilment.</p></details>
          <details class="trust-faq__item"><summary>What does a checked or verified listing mean?</summary><p>It means Freehub found enough public source information to review key details such as the promoter, prize, closing date, entry route and costs. It is not a guarantee, and the promoter's current terms remain final.</p></details>
          <details class="trust-faq__item"><summary>Do I need a Freehub account to enter?</summary><p>No. Entries happen through official promoter routes. A free account is an optional way to save listings, track your progress and keep alert preferences.</p></details>
          <details class="trust-faq__item"><summary>How can I tell Freehub about a problem?</summary><p>Use the report page for broken links, expired listings, suspicious promotions or corrections. Include the Freehub page and official source URL where possible.</p></details>
        </section>

        <section class="home-cta about-final-cta" aria-labelledby="about-final-heading">
          <p class="section-kicker">Ready when you are</p>
          <h2 id="about-final-heading">Find a competition worth checking today</h2>
          <p>Browse current listings, join a free account to keep track, or follow the WhatsApp channel for Freehub updates.</p>
          <div class="home-cta__actions">
            <a class="btn btn--primary" href="/competitions/" data-about-event="about_browse_competitions_click" data-about-placement="final">Browse Live Competitions</a>
            <a class="btn btn--secondary" href="/club/" data-about-event="about_join_club_click" data-about-placement="final">Create a Freehub account</a>
            <a class="btn btn--whatsapp" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer" data-about-event="about_whatsapp_click" data-about-placement="final">Follow on WhatsApp</a>
          </div>
        </section>
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/about-analytics.js" defer></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderLegacyAccountBenefitsRedirect() {
  const destination = `${shared.CANONICAL_ORIGIN}/club/`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Freehub Account Benefits</title>
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${escapeAttribute(destination)}" />
    <meta http-equiv="refresh" content="0; url=/club/" />
    <script>window.location.replace('/club/');</script>
  </head>
  <body>
    <main>
      <h1>Freehub account benefits have moved</h1>
      <p>Continue to <a href="/club/">My competitions</a> for current account benefits and sign-in options.</p>
    </main>
  </body>
</html>
`;
}


function writeCompetitionRedirect(alias, targetSlug, collection = "competition") {
  const target = `/competition/${targetSlug}/`;
  const directory = path.join(ROOT_DIR, collection, alias);
  fs.mkdirSync(directory, { recursive: true });
  writeGeneratedFile(path.join(directory, "index.html"), `<!DOCTYPE html>
<html lang="en-ZA">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, follow" />
    <title>Competition listing moved | FreeHub</title>
    <link rel="canonical" href="${escapeAttribute(shared.CANONICAL_ORIGIN + target)}" />
    <meta http-equiv="refresh" content="0; url=${escapeAttribute(target)}" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
  </head>
  <body>
    ${renderTopNavigation({ active: "competitions" })}
    <main><h1>Competition listing moved</h1><p><a href="${escapeAttribute(target)}">Continue to the competition details</a>.</p></main>
    ${renderWhatsAppChannelCta(null, { compact: true, placement: "competition-redirect" })}
    ${renderSiteFooter()}
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`);
}

function writeLegacyRedirectPages() {
  const outputDirectory = path.join(ROOT_DIR, "freehub-account-benefits");
  fs.mkdirSync(outputDirectory, { recursive: true });
  writeGeneratedFile(path.join(outputDirectory, "index.html"), renderLegacyAccountBenefitsRedirect());
}

function getCompetitionFeaturedVideo(competition) {
  const source = competition && competition.featuredVideo;

  if (!source || typeof source !== "object") {
    return null;
  }

  const youtubeId = String(source.youtubeId || "").trim();
  const durationSeconds = Number(source.durationSeconds);

  if (!youtubeId || !Number.isFinite(durationSeconds)) {
    return null;
  }

  return {
    ...source,
    id: youtubeId,
    durationSeconds,
    durationIso: `PT${durationSeconds}S`,
    watchUrl: `https://www.youtube.com/shorts/${youtubeId}`,
    embedUrl: `https://www.youtube.com/embed/${youtubeId}`,
    privacyEmbedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&cc_load_policy=1&cc_lang_pref=en`,
    competitionSlug: shared.getCompetitionSlug(competition),
  };
}

function getCompetitionFeaturedVideos(competitions) {
  return (Array.isArray(competitions) ? competitions : [])
    .map((competition) => ({ competition, video: getCompetitionFeaturedVideo(competition) }))
    .filter((entry) => entry.video);
}

function buildVideoStructuredData(video, canonicalUrl) {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "@id": `${canonicalUrl}#video`,
    name: video.title,
    description: video.description,
    thumbnailUrl: [video.thumbnailUrl],
    uploadDate: video.uploadDate,
    duration: video.durationIso,
    embedUrl: video.embedUrl,
    inLanguage: "en-ZA",
    ...(video.transcript ? { transcript: video.transcript } : {}),
    publisher: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };
}

function renderBirthdayVideoFeature() {
  const video = BIRTHDAY_FREEBIES_VIDEO;
  const videoPath = `/videos/${video.slug}/`;

  return `<section class="featured-video" aria-labelledby="birthday-video-heading">
          <div class="featured-video__copy">
            <p class="section-kicker">24-second Freehub video</p>
            <h2 id="birthday-video-heading">Watch: birthday freebies in South Africa</h2>
            <p>See the types of birthday rewards you can find, then use the verified listings below to check identification, membership, app and timing requirements.</p>
            <a class="btn btn--primary" href="${escapeAttribute(videoPath)}">Watch the birthday freebies video</a>
          </div>
          <a class="featured-video__poster" href="${escapeAttribute(videoPath)}" aria-label="Watch Birthday freebies in South Africa, 24 seconds">
            <img src="${escapeAttribute(video.thumbnailUrl)}" width="1280" height="720" loading="lazy" decoding="async" alt="Freehub birthday freebies video preview" />
          </a>
        </section>`;
}

function buildBirthdayVideoStructuredData() {
  const video = BIRTHDAY_FREEBIES_VIDEO;
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/videos/${video.slug}/`;
  return buildVideoStructuredData(video, canonicalUrl);
}

function renderBirthdayVideoPage() {
  const video = BIRTHDAY_FREEBIES_VIDEO;
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/videos/${video.slug}/`;
  const pageTitle = "Birthday Freebies in South Africa Video | Freehub";
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${shared.CANONICAL_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Birthday Freebies",
        item: `${shared.CANONICAL_ORIGIN}/birthday-freebies/`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: video.title,
        item: canonicalUrl,
      },
    ],
  };
  const videoStructuredData = buildBirthdayVideoStructuredData();
  const webPageStructuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: video.title,
    description: video.description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    datePublished: video.uploadDate,
    dateModified: video.uploadDate,
    mainEntity: { "@id": videoStructuredData["@id"] },
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeAttribute(video.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="video.other" />
    <meta property="og:title" content="${escapeAttribute(pageTitle)}" />
    <meta property="og:description" content="${escapeAttribute(video.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(video.thumbnailUrl)}" />
    <meta property="og:video" content="${escapeAttribute(video.embedUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(pageTitle)}" />
    <meta name="twitter:description" content="${escapeAttribute(video.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(video.thumbnailUrl)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(webPageStructuredData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <script id="structured-data-video" type="application/ld+json">${escapeScript(JSON.stringify(videoStructuredData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: 'video', video_id: ${escapeScript(JSON.stringify(video.id))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      <main id="main-content">
        <header class="video-watch-hero">
          <div class="video-watch-hero__copy">
            <p class="eyebrow">Freehub video · 24 seconds</p>
            <h1>${escapeHtml(video.title)}</h1>
            <p>Before you spend on your birthday, see what you may be able to claim free—then check the current provider rules on Freehub.</p>
            <div class="hero__actions">
              <a class="btn btn--primary" href="/birthday-freebies/">View verified birthday freebies</a>
              <a class="btn btn--secondary" href="${escapeAttribute(YOUTUBE_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer">Visit Freehub on YouTube</a>
            </div>
          </div>
          <div class="video-watch-hero__player">
            <iframe
              src="${escapeAttribute(video.privacyEmbedUrl)}"
              title="${escapeAttribute(video.title)}"
              width="315"
              height="560"
              loading="eager"
              referrerpolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowfullscreen></iframe>
          </div>
        </header>

        <div class="main-content video-watch-page">
          <section class="trust-page__section" aria-labelledby="video-transcript-heading">
            <p class="section-kicker">Accessible text version</p>
            <h2 id="video-transcript-heading">Video transcript</h2>
            <p>${escapeHtml(video.transcript)}</p>
          </section>

          <section class="trust-page__section" aria-labelledby="video-next-step-heading">
            <p class="section-kicker">Check before claiming</p>
            <h2 id="video-next-step-heading">The video is the introduction—the listings contain the rules</h2>
            <p>Birthday rewards can require identification, an app, club membership, previous loyalty activity or advance registration. Availability and redemption windows vary by provider.</p>
            <a class="btn btn--primary" href="/birthday-freebies/">Compare current birthday freebies</a>
          </section>

          <nav class="internal-links" aria-label="Related Freehub pages">
            <p class="internal-links__title">Explore more Freehub guides</p>
            <div class="internal-links__list">
              <a class="internal-links__link" href="/free-stuff-south-africa/">Free stuff South Africa</a>
              <a class="internal-links__link" href="/free-samples-south-africa/">Free samples South Africa</a>
              <a class="internal-links__link" href="/free-competitions/">Free competitions</a>
            </div>
          </nav>
        </div>
      </main>

      ${renderSiteFooter()}
    </div>
  </body>
</html>
`;
}

function renderCompetitionVideoFeature(competition) {
  const video = getCompetitionFeaturedVideo(competition);

  if (!video) {
    return "";
  }

  const watchPath = `/videos/${video.slug}/`;

  return `<section class="competition-video" aria-labelledby="competition-video-heading">
              <div class="competition-video__copy">
                <p class="section-kicker">${escapeHtml(video.durationSeconds)}-second Freehub video</p>
                <h2 id="competition-video-heading">Watch: ${escapeHtml(video.title)}</h2>
                <p>${escapeHtml(video.description)}</p>
                <a class="internal-links__link" href="${escapeAttribute(watchPath)}">Open the dedicated video page</a>
              </div>
              <div class="competition-video__player">
                <iframe
                  src="${escapeAttribute(video.privacyEmbedUrl)}"
                  title="${escapeAttribute(video.title)}"
                  width="315"
                  height="560"
                  loading="lazy"
                  referrerpolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowfullscreen></iframe>
              </div>
            </section>`;
}

function renderCompetitionVideoPage(competition, video) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/videos/${video.slug}/`;
  const competitionPath = `/competition/${video.competitionSlug}/`;
  const pageTitle = `${video.title} | Freehub Video`;
  const paidEntry = shared.isPaidEntryCompetition(competition);
  const collectionPath = paidEntry ? "/paid-entry-competitions/" : "/competitions/";
  const collectionName = paidEntry ? "Verified Paid-Entry Competitions" : "Competitions";
  const activeNavigation = paidEntry ? "paid-entry" : "competitions";
  const detailCtaLabel = paidEntry ? "Check the raffle details" : "Check the competition details";
  const heroIntro = video.heroIntro || (paidEntry
    ? "This video introduces the prize and ticket cost. Check Freehub's reviewed listing and the promoter's official rules before buying a ticket."
    : "This video introduces the competition prize. Check Freehub's reviewed listing and the promoter's official rules before entering.");
  const guidanceKicker = paidEntry ? "Before buying a ticket" : "Before entering";
  const guidanceText = paidEntry
    ? `This is a paid-entry charity raffle at ${competition.entryFeeLabel || shared.getEntryCostLabel(competition)}. Freehub does not sell tickets or process payments. The promoter's campaign artwork states the society lottery scheme is registered with the National Lotteries Commission under reference ${competition.paidEntryRegulatoryReference || "shown on the official campaign artwork"}.`
    : `${competition.entryCostSummary || shared.getEntryCostLabel(competition)} Freehub does not run this competition or collect entries. Check the promoter's official rules for every qualifying action, deadline and exclusion.`;
  const transcriptMarkup = video.transcript
    ? `<section class="trust-page__section" aria-labelledby="competition-video-transcript-heading">
            <p class="section-kicker">Accessible text version</p>
            <h2 id="competition-video-transcript-heading">Video transcript</h2>
            <p>${escapeHtml(video.transcript)}</p>
          </section>`
    : "";
  const videoStructuredData = buildVideoStructuredData(video, canonicalUrl);
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${shared.CANONICAL_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: collectionName,
        item: `${shared.CANONICAL_ORIGIN}${collectionPath}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: competition.title,
        item: `${shared.CANONICAL_ORIGIN}${competitionPath}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: video.title,
        item: canonicalUrl,
      },
    ],
  };
  const webPageStructuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: video.title,
    description: video.description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    datePublished: video.uploadDate,
    dateModified: video.uploadDate,
    mainEntity: { "@id": videoStructuredData["@id"] },
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeAttribute(video.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="video.other" />
    <meta property="og:title" content="${escapeAttribute(pageTitle)}" />
    <meta property="og:description" content="${escapeAttribute(video.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(video.thumbnailUrl)}" />
    <meta property="og:video" content="${escapeAttribute(video.embedUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(pageTitle)}" />
    <meta name="twitter:description" content="${escapeAttribute(video.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(video.thumbnailUrl)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(webPageStructuredData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    <script id="structured-data-video" type="application/ld+json">${escapeScript(JSON.stringify(videoStructuredData))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderGoogleTagManagerHead(`{ page_type: 'video', video_id: ${escapeScript(JSON.stringify(video.id))}, competition_slug: ${escapeScript(JSON.stringify(video.competitionSlug))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: activeNavigation })}
      <main id="main-content">
        <header class="video-watch-hero">
          <div class="video-watch-hero__copy">
            <p class="eyebrow">Freehub competition video · ${escapeHtml(video.durationSeconds)} seconds</p>
            <h1>${escapeHtml(video.title)}</h1>
            <p>${escapeHtml(heroIntro)}</p>
            <div class="hero__actions">
              <a class="btn btn--primary" href="${escapeAttribute(competitionPath)}">${escapeHtml(detailCtaLabel)}</a>
              <a class="btn btn--secondary" href="${escapeAttribute(video.watchUrl)}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
            </div>
          </div>
          <div class="video-watch-hero__player">
            <iframe
              src="${escapeAttribute(video.privacyEmbedUrl)}"
              title="${escapeAttribute(video.title)}"
              width="315"
              height="560"
              loading="eager"
              referrerpolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowfullscreen></iframe>
          </div>
        </header>

        <div class="main-content video-watch-page">
          <section class="trust-page__section" aria-labelledby="video-summary-heading">
            <p class="section-kicker">Video summary</p>
            <h2 id="video-summary-heading">What the ${escapeHtml(video.durationSeconds)}-second video covers</h2>
            <p>${escapeHtml(video.summary)}</p>
          </section>

          ${transcriptMarkup}

          <section class="trust-page__section" aria-labelledby="competition-entry-check-heading">
            <p class="section-kicker">${escapeHtml(guidanceKicker)}</p>
            <h2 id="competition-entry-check-heading">Use the reviewed competition page for the full entry details</h2>
            <p>${escapeHtml(guidanceText)}</p>
            <a class="btn btn--primary" href="${escapeAttribute(competitionPath)}">View the verified competition listing</a>
          </section>

          <nav class="internal-links" aria-label="Related video and competition links">
            <p class="internal-links__title">Continue on Freehub or YouTube</p>
            <div class="internal-links__list">
              <a class="internal-links__link" href="${escapeAttribute(collectionPath)}">${escapeHtml(collectionName)}</a>
              <a class="internal-links__link" href="${escapeAttribute(competitionPath)}">${escapeHtml(competition.brand || "Competition")} competition details</a>
              ${video.alternateWatchUrl ? `<a class="internal-links__link" href="${escapeAttribute(video.alternateWatchUrl)}" target="_blank" rel="noopener noreferrer">Watch the alternative cut on YouTube</a>` : ""}
            </div>
          </nav>
        </div>
      </main>

      ${renderSiteFooter()}
    </div>
  </body>
</html>
`;
}

function writeVideoPages(activeCompetitions = []) {
  const birthdayOutputDirectory = path.join(ROOT_DIR, "videos", BIRTHDAY_FREEBIES_VIDEO.slug);
  fs.mkdirSync(birthdayOutputDirectory, { recursive: true });
  writeGeneratedFile(path.join(birthdayOutputDirectory, "index.html"), renderBirthdayVideoPage());

  getCompetitionFeaturedVideos(activeCompetitions).forEach(({ competition, video }) => {
    const outputDirectory = path.join(ROOT_DIR, "videos", video.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderCompetitionVideoPage(competition, video));
  });
}

function renderTrustPage(page) {
  if (page.groceryPage) return getGroceryRenderer().renderPage(page, grocery.getGroceryPrices(publicOffers, { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO }));
  if (page.slug === whatsappChannel.page.slug) {
    return whatsappChannel.render({
      url: WHATSAPP_CHANNEL_URL, escapeHtml,
      stylesheet: getStylesheetHref("/"),
      navigation: renderTopNavigation({}), footer: renderSiteFooter(),
      trackingHead: renderGoogleTagManagerHead("{ page_type: 'whatsapp_channel' }") + renderMetaPixelHead(),
      trackingBody: renderGoogleTagManagerNoScript() + renderMetaPixelNoScript(),
    });
  }
  if (page.slug === "about") {
    return renderAboutPage(page);
  }
  if (page.slug === "free-stuff-south-africa") {
    return renderFreeStuffParentPage(page);
  }
  if (page.slug === "free-samples-south-africa") {
    return renderFreeSamplesPage(page);
  }
  const isStudentGuide = page.slug === STUDENT_GUIDE.slug;
  const socialImageUrl = isStudentGuide ? `${shared.CANONICAL_ORIGIN}/assets/student-guide/campus-study-1200.jpg` : page.id && listingImages[page.id] ? shared.CANONICAL_ORIGIN + listingImages[page.id].src : shared.DEFAULT_OG_IMAGE;
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/${page.slug}/`;
  const usefulLinks = getTrustPageUsefulLinks(page);
  const pageResources = getTrustPageResources(page);
  const birthdayOpportunities = page.slug === "birthday-freebies"
    ? approvedPublicOpportunities.filter((opportunity) => opportunity.type === "birthday_freebie")
    : [];
  const faqItems = Array.isArray(page.faq) ? page.faq : [];
  const resourceStructuredData = freeResourceRenderer.buildFreeResourceItemList({
    resources: pageResources,
    name: page.resourceTitle || page.heading,
  });
  const birthdayStructuredData = opportunityRenderer.buildOpportunityItemList({
    opportunities: birthdayOpportunities,
    name: "Verified birthday freebies in South Africa",
  });
  const faqStructuredData = buildTrustPageFaqStructuredData(faqItems);
  const serviceStructuredData = buildTrustPageServiceStructuredData(page, canonicalUrl);
  const articleData = page.article
    ? {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: page.heading,
        description: page.description,
        image: socialImageUrl,
        datePublished: page.datePublished || getTrustPageLastmod(page),
        dateModified: getTrustPageLastmod(page),
        author: {
          "@type": "Organization",
          name: "Freehub",
          url: `${shared.CANONICAL_ORIGIN}/${isStudentGuide ? "about/" : ""}`,
        },
        publisher: {
          "@type": "Organization",
          name: "Freehub",
          url: `${shared.CANONICAL_ORIGIN}/`,
          logo: {
            "@type": "ImageObject",
            url: `${shared.CANONICAL_ORIGIN}/FH%20logo.png`,
          },
        },
        mainEntityOfPage: {
          "@type": "WebPage",
          "@id": canonicalUrl,
        },
      }
    : null;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: page.heading,
    description: page.description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${shared.CANONICAL_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: page.heading,
        item: canonicalUrl,
      },
    ],
  };
  const resourceStructuredDataScript = resourceStructuredData
    ? `<script id="structured-data-itemlist" type="application/ld+json">${escapeScript(
        JSON.stringify(resourceStructuredData)
      )}</script>`
    : "";
  const faqStructuredDataScript = faqStructuredData
    ? `<script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>`
    : "";
  const serviceStructuredDataScript = serviceStructuredData
    ? `<script id="structured-data-service" type="application/ld+json">${escapeScript(JSON.stringify(serviceStructuredData))}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeAttribute(page.description)}" />
    <meta name="robots" content="${page.studentOffer ? "noindex, nofollow" : page.noindex ? "noindex, follow" : "index, follow, max-image-preview:large"}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="${isStudentGuide || page.fuelRewards ? "article" : "website"}" />
    <meta property="og:title" content="${escapeAttribute(page.title)}" />
    <meta property="og:description" content="${escapeAttribute(page.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(socialImageUrl)}" />
    ${isStudentGuide ? `<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="675" /><meta property="og:image:alt" content="Illustration of university students studying together on campus" /><meta property="article:published_time" content="${escapeAttribute(STUDENT_GUIDE.datePublished)}" /><meta property="article:modified_time" content="${escapeAttribute(STUDENT_GUIDE.dateModified)}" />\n    ` : ""}<meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(page.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(page.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(socialImageUrl)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(structuredData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    ${articleData ? `<script id="structured-data-article" type="application/ld+json">${escapeScript(JSON.stringify(articleData))}</script>` : ""}
    ${resourceStructuredDataScript}
    ${birthdayStructuredData ? `<script id="structured-data-opportunities" type="application/ld+json">${escapeScript(JSON.stringify(birthdayStructuredData))}</script>` : ""}
    ${faqStructuredDataScript}
    ${serviceStructuredDataScript}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderEditorialAdStyles(page.slug)}
    ${page.fuelRewards ? '<link rel="stylesheet" href="/assets/fuel-rewards.css?v=20261011-fuel-v1" />' : ""}
    ${(isStudentGuide || page.studentOffer) ? '<link rel="stylesheet" href="/assets/student-guide.css?v=20260907-ads" />\n    ' : ""}${page.adsAllowed === false ? "" : GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: 'trust', trust_page: ${escapeScript(JSON.stringify(page.slug))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: page.requiresOffers === true ? "offers" : undefined })}
      ${renderModernHero({
        className: page.heroClassName || "hero--utility hero--trust",
        mascotPose: page.studentOffer ? "direct" : (["contact", "privacy-policy", "terms-of-use", "submit-an-offer", "submit-a-competition", "report-a-competition"].includes(page.slug) ? "" : "read"),
        eyebrow: page.eyebrow || "Freehub trust",
        heading: page.heading,
        intro: page.intro,
        actions: page.actions ? page.actions.filter((action) => !action.requiresOffers || OFFERS_ENABLED) : [
          { label: "Browse Competitions", href: "/competitions/", className: "btn--primary" },
          { label: "Safety Guide", href: "/how-to-enter-competitions-safely/", className: "btn--secondary" },
        ],
        trustItems: page.trustItems || ["Freehub is not the promoter", "Official source links", "Safety-first browsing"],
      })}

      <main id="main-content" class="main-content trust-page${page.fuelRewards ? " fuel-guide" : ""}">
        ${page.studentOffer || page.skipTopicNavigation ? "" : renderTrustPageNavigation(page)}

        ${page.fuelRewards ? fuelRewardsRenderer.renderCalculator() + fuelRewardsRenderer.renderComparison() : ""}

        ${page.slug === "submit-an-offer" ? renderOfferSubmissionForm() : ""}

        ${page.studentOffer ? renderStudentNotice(page.studentOffer) : page.slug === STUDENT_GUIDE.slug ? renderStudentGuide(STUDENT_GUIDE) : `<section class="trust-page__content${page.sections.some((section) => section.table) ? " trust-page__content--tables" : ""}" aria-label="${escapeAttribute(page.heading)}">
          ${editorialSections.renderSections(page.sections)}
        </section>`}

        ${page.id ? renderListingHeroImage(page) : ""}

        ${page.slug === "birthday-freebies" ? renderBirthdayVideoFeature() + renderGuestAdSlot("birthday-before-offers") : ""}
        ${page.slug === "free-online-courses-south-africa" ? renderGuestAdSlot("courses-before-resources") : ""}

        ${page.slug === "free-online-courses-south-africa" ? `<section class="trust-page__content" aria-labelledby="everyday-value-ai-title">
          <article class="trust-page__section">
            <h2 id="everyday-value-ai-title">Try an AI task before paying for a course</h2>
            <p>Our Everyday Value SA blog offers a ten-minute exercise using a fictional email, with three checks for judging the answer. It is a practical starting point, not a qualification or a promise of employment.</p>
            <p><a href="https://everyday-value-sa.blogspot.com/2026/10/before-you-pay-for-ai-course-try-this.html">Read the beginner AI exercise</a></p>
            ${FREE_RESOURCES.some(resource => resource.id === "spinnit-free-ai-courses") ? '<p>Prefer to work through a course? <a href="/resources/spinnit-free-ai-courses/">Try Spinnit’s free AI lessons for beginners</a>. Start by checking whether a chatbot picked the right deadline from a letter.</p>' : ""}
          </article>
        </section>` : ""}

        ${opportunityRenderer.renderOpportunitySection({
          opportunities: birthdayOpportunities,
          heading: "Current verified birthday freebies",
          pageType: "birthday_freebies",
          cardVariant: "full",
          kicker: "Official provider terms checked",
          description: "Compare timing, identification, membership, app and prior-activity rules before travelling or redeeming.",
        })}

        ${page.slug === "submit-a-competition" ? renderCompetitionSubmissionEmail() : ""}
        ${page.slug === "contact" ? renderGlobalAuthPanel({
          id: "contact",
          title: "Want competition alerts instead?",
          text: "For alerts, sign in with Google or an email link. For company submissions, use the dedicated submission page.",
        }) : ""}
        ${freeResourceRenderer.renderFreeResourceSection({
          resources: pageResources,
          heading: page.resourceTitle || "Best free options right now",
          description: page.resourceIntro || "Use official source links and check what is actually free before signing up.",
          pageType: "trust",
        })}
        ${renderEditorialBanner(page.slug)}
        ${renderTrustChecklist(page)}
        ${renderTrustFaqSection(faqItems)}
        ${page.studentOffer || promotions.replacesLegacy(`/${page.slug}/`) ? "" : renderDatacostPromo({
          placement: `trust-${page.slug}`,
          compact: true,
          ussd: ["free-data-south-africa", "free-stuff-south-africa", "app-competitions-south-africa"].includes(page.slug),
        })}

        <section class="internal-links" aria-label="Useful Freehub pages">
          <p class="internal-links__title">Useful Freehub Pages</p>
          <div class="internal-links__list">
            ${usefulLinks
              .map(
                (link) =>
                  `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
              )
              .join("\n            ")}
          </div>
        </section>
      </main>

      ${renderSiteFooter()}
    </div>
    ${page.slug === "submit-an-offer" ? '<script type="module" src="/shared/offer-contribution-ui.js"></script>' : ""}
    ${page.fuelRewards ? '<script defer src="/shared/fuel-rewards-engine.js?v=20261011-fuel-v1"></script><script defer src="/shared/fuel-rewards-ui.js?v=20261011-fuel-v1"></script>' : ""}
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function writeStudentNoticePages() {
  const directory = path.join(ROOT_DIR, "out", "student");
  removeStaleSlugDirectories(directory, new Set(STUDENT_GUIDE.offers.map((o) => o.id)), "student notice");
  for (const offer of STUDENT_GUIDE.offers) {
    const noticePath = getStudentNoticePath(offer.id);
    const page = {
      slug: noticePath.slice(1, -1),
      studentOffer: offer,
      title: offer.name + " — before you continue | FreeHub",
      heading: offer.name + ": before you continue",
      description: "Review eligibility, costs and claim steps before opening the official provider information for " + offer.name + ".",
      intro: "You are leaving FreeHub for " + new URL(offer.destination.url).hostname + ". Read the offer details below, then choose whether to continue.",
      eyebrow: "Official provider notice",
      heroClassName: "hero--utility hero--trust hero--student",
      trustItems: ["Offer conditions explained", "You choose when to continue", "Provider handles applications"],
      actions: [{ label: "Review offer details", href: "#student-notice-details", className: "btn--primary" }],
      adsAllowed: false,
      sections: [],
      links: [{ label: "Back to this offer in the student guide", href: "/" + STUDENT_GUIDE.slug + "/#" + offer.id }],
    };
    const outputDirectory = path.join(directory, offer.id);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderTrustPage(page));
  }
}

function renderStudentNotice(offer) {
  return `<section class="student-guide student-notice" id="student-notice-details" aria-labelledby="student-notice-title">
    <h2 id="student-notice-title">Offer details and conditions</h2>
    ${renderStudentOffer(offer, { showClaimButton: false })}
    <section class="student-destination" aria-label="Official destination">
      <h2>Continue to the provider</h2>
      <p>You will open <strong>${escapeHtml(new URL(offer.destination.url).hostname)}</strong>: ${escapeHtml(offer.destination.label)}. This may be an information page with further application steps; it is not confirmation of eligibility or a completed claim.</p>
      <p>FreeHub does not provide this benefit, verify your student identity or collect applications or payments. Recheck the provider’s current terms before sharing documents or subscribing.</p>
      <p class="student-destination-url">${escapeHtml(offer.destination.url)}</p>
      <a class="btn btn--primary student-continue" href="${escapeAttribute(offer.destination.url)}" rel="nofollow noopener">Continue to provider</a>
      <p><a href="/${escapeAttribute(STUDENT_GUIDE.slug)}/#${escapeAttribute(offer.id)}">Back to the student guide</a></p>
    </section>
  </section>`;
}

function writeContentPages(activeCompetitions) {
  CONTENT_INDEX_PAGES.forEach((page) => {
    const outputDirectory = path.join(ROOT_DIR, page.slug);
    fs.mkdirSync(outputDirectory, { recursive: true });
    writeGeneratedFile(path.join(outputDirectory, "index.html"), renderContentIndexPage(page));
  });

  const monthlyGuideDirectory = path.join(ROOT_DIR, MONTHLY_GUIDE_SLUG);
  fs.mkdirSync(monthlyGuideDirectory, { recursive: true });
  writeGeneratedFile(path.join(monthlyGuideDirectory, "index.html"), renderMonthlyGuidePage(activeCompetitions));
}

function getGuideCards() {
  return [
    ...GROCERY_PAGES.map(page => ({ title: page.kind === "hub" ? "Grocery Savings" : page.heading, href: `/${page.slug}/`, text: page.description })),
    {
      title: "Fuel rewards comparison and calculator",
      href: "/guides/best-fuel-rewards-south-africa/",
      text: "Compare forecourt, bank and insurance rewards using your fuel budget, actual eligibility and remaining limits.",
    },
    {
      title: "Is the CS50 certificate free?",
      href: "/cs50-free-certificate-explained/",
      text: "Free CS50x completion versus paid edX verification, with assignments and registration explained.",
    },
    {
      title: "Free online courses in South Africa",
      href: "/free-online-courses-south-africa/",
      text: "Compare Google Skillshop, Microsoft Learn and CS50x, including awards and practical costs.",
    },
    {
      title: STUDENT_GUIDE.heading,
      href: `/${STUDENT_GUIDE.slug}/`,
      text: "Free education tools, subscription trials and student savings, with eligibility, costs and official claim links.",
    },
    {
      title: "Best competitions to enter in South Africa this month",
      href: `/${MONTHLY_GUIDE_SLUG}/`,
      text: "A current, inventory-backed roundup of active listings worth opening first.",
    },
    {
      title: "Win a car competitions in South Africa 2026",
      href: "/win-a-car/",
      text: "Vehicle prizes and car-focused promotions with official-source links.",
    },
    {
      title: "Free entry competitions South Africa",
      href: "/free-competitions/",
      text: "No-purchase competitions where Freehub data does not show a required product purchase or paid ticket.",
    },
    {
      title: "How to enter competitions safely",
      href: "/how-to-enter-competitions-safely/",
      text: "Safety checks for prize messages, official links, closing dates and personal information.",
    },
    {
      title: "Purchase required competitions explained",
      href: "/purchase-required-competitions-explained/",
      text: "What to check before buying a product, keeping a receipt or using a loyalty-card route.",
    },
    {
      title: "South African National Lottery guide",
      href: "/south-african-lottery/",
      text: "Official results links, the current operator, responsible-play checks and the difference between the National Lottery and charity raffles.",
    },
  ];
}

function renderContentIndexPage(page) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/${page.slug}/`;
  const guideCards = getGuideCards();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: page.heading,
    description: page.description,
    url: canonicalUrl,
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)} | Freehub</title>
    <meta name="description" content="${escapeAttribute(page.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <script id="structured-data-content-index" type="application/ld+json">${escapeScript(JSON.stringify(jsonLd))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: '${escapeScript(page.slug)}' }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: page.slug === "guides" ? "competitions" : "home" })}
      ${renderModernHero({
        className: "hero--standard hero--no-preview",
        eyebrow: "Freehub guides",
        mascotPose: "read",
        heading: page.heading,
        intro: page.intro,
        actions: [
          { label: "All Competitions", href: "/competitions/", className: "btn--primary" },
          { label: "Ending Soon", href: "/competitions-ending-soon/", className: "btn--secondary" },
        ],
        trustItems: ["Official source links", "Cost labels", "Freehub is not the promoter"],
      })}

      <main id="main-content" class="main-content">
        <section class="home-section home-section--guides" aria-label="Freehub guide collection">
          <div class="guide-card-grid guide-card-grid--expanded">
            ${guideCards.map(renderGuideCollectionCard).join("\n            ")}
          </div>
        </section>

        ${renderGlobalAuthPanel({
          id: `${page.slug}-alerts`,
          title: "Get competition alerts",
          text: "Sign in with Google or an email link to save Freehub alert preferences.",
        })}
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/page-data.js" defer></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderGuideCollectionCard(guide) {
  return `<a class="guide-card guide-card--expanded" href="${escapeAttribute(guide.href)}">
              <span class="guide-card__title">${escapeHtml(guide.title)}</span>
              <span class="guide-card__text">${escapeHtml(guide.text)}</span>
            </a>`;
}

function renderMonthlyGuidePage(activeCompetitions) {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/${MONTHLY_GUIDE_SLUG}/`;
  const featuredCompetitions = getMonthlyGuideCompetitions(activeCompetitions);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: "Competitions to Consider in South Africa This Month",
    description: "A current Freehub roundup of active South African competitions with costs, entry methods and closing dates.",
    datePublished: BUILD_DATE_ISO,
    dateModified: BUILD_DATE_ISO,
    author: { "@type": "Organization", name: "Freehub" },
    publisher: { "@type": "Organization", name: "Freehub" },
    mainEntityOfPage: canonicalUrl,
  };

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Competitions to Consider in South Africa This Month | Freehub</title>
    <meta name="description" content="Compare current South African competitions worth checking this month, with prize, cost, entry method and closing-date details from Freehub." />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <script id="structured-data-article" type="application/ld+json">${escapeScript(JSON.stringify(jsonLd))}</script>
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderEditorialAdStyles(MONTHLY_GUIDE_SLUG)}
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead("{ page_type: 'monthly_guide' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "competitions" })}
      ${renderModernHero({
        className: "hero--standard hero--compact",
        eyebrow: "Monthly guide",
        mascotPose: "read",
        heading: "Competitions to consider this month",
        intro: "A current roundup of active Freehub listings with visible costs, closing dates and official-source paths.",
        updatedMarkup: renderUpdatedNotice(),
        actions: [],
        trustItems: [],

      })}

      <main id="main-content" class="main-content">
        ${renderMonthlyDecisionGuide(featuredCompetitions)}
        ${renderMonthlyGuideTable(featuredCompetitions)}
        ${renderEditorialBanner(MONTHLY_GUIDE_SLUG)}

        <section class="seo-copy-block" aria-label="Safety checklist">
          <h2 class="seo-copy-block__title">Safety checklist</h2>
          <div class="seo-copy-block__content">
            <p>Check the official promoter page, closing date, entry cost, purchase requirement and winner-contact process before submitting personal details.</p>
            <p>Be cautious with prize messages that ask for upfront fees, unofficial payment links or documents that are not explained in the promoter terms.</p>
          </div>
        </section>

        ${renderHomepageGuidesSection()}
        ${renderGlobalAuthPanel({
          id: "monthly-guide-alerts",
          title: "Get competition alerts",
          text: "Sign in with Google or an email link to save Freehub alert preferences.",
        })}
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/page-data.js" defer></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function getMonthlyGuideCompetitions(activeCompetitions) {
  const reviewed = getReviewedPicks("monthly", activeCompetitions).map(pick => pick.record);
  const reviewedIds = new Set(reviewed.map(item => item.id));
  const catalogue = activeCompetitions
    .filter(hasHomepageReadyData)
    .filter(item => !reviewedIds.has(item.id))
    .slice()
    .sort(compareHomepageCandidateScore)
    .slice(0, 12 - reviewed.length);
  return [...reviewed, ...catalogue];
}

function renderMonthlyDecisionGuide(competitions) {
  return renderReviewedPicks(getReviewedPicks("monthly", competitions), "monthly");
}

function renderMonthlyGuideTable(competitions) {
  if (competitions.length === 0) {
    return `<section class="state-card" aria-label="No current monthly picks">
          <p class="state-card__title">No monthly picks are ready yet</p>
          <p class="state-card__text">Browse all current competitions while Freehub refreshes this guide.</p>
        </section>`;
  }

  return `<section class="guide-table-section" aria-label="Competition comparison">
          <h2>Compare current catalogue options</h2>
          <p>The table reflects listings available at compilation. It does not rank winning chances; entrant totals are unavailable.</p>
          <p data-comparison-empty hidden>These compiled listings have closed. <a href="/competitions/">Browse the current competition catalogue</a>.</p>
          <div class="table-scroll" data-current-comparison role="region" aria-label="Competition comparison table; scroll horizontally for all columns" tabindex="0">
            <table class="guide-table">
              <thead>
                <tr>
                  <th>Competition</th>
                  <th>Brand</th>
                  <th>Prize</th>
                  <th>Cost</th>
                  <th>Closes</th>
                  <th>Entry method</th>
                </tr>
              </thead>
              <tbody>
                ${competitions
                  .map(
                    (competition) => `<tr data-current-listing data-closing-date="${escapeAttribute(shared.getEffectiveCompetitionEndDate(competition))}"${competition.closingAt !== undefined ? ` data-competition-closing-at="${escapeAttribute(competition.closingAt)}"` : ""}>
                  <td><a href="${escapeAttribute(shared.getCompetitionPath(competition))}">${escapeHtml(competition.title)}</a></td>
                  <td>${escapeHtml(competition.brand || "Official promoter")}</td>
                  <td>${escapeHtml(competition.prizeName || shared.getPrizeCue(competition))}</td>
                  <td>${escapeHtml(shared.getEntryCostLabel(competition))}</td>
                  <td>${escapeHtml(shared.formatDate(competition.closingDate))}</td>
                  <td>${escapeHtml(competition.entryChannel || competition.entryType || "Official source")}</td>
                </tr>`
                  )
                  .join("\n                ")}
              </tbody>
            </table>
          </div>
        </section>`;
}

function renderClubLandingPage() {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/club/`;
  const title = "My Competitions | Free Account | Freehub";
  const description =
    "Create a free account to save South African competitions, track your entries and choose optional competition emails.";
  const faqItems = [
    {
      question: "Is My competitions free?",
      answer: "Yes. My competitions is a free account feature for saving and tracking competition listings on Freehub.",
    },
    {
      question: "Does Freehub enter competitions for me?",
      answer:
        "No. Freehub helps you organise listings, but entries still happen on the official promoter website or entry channel.",
    },
    {
      question: "Does creating an account subscribe me to emails?",
      answer:
        "No. Email alerts are optional. Choose them when signing in or in your account. You can turn them off in your account at any time.",
    },
    {
      question: "What happened to the first Refer and Win campaign?",
      answer:
        "The first Freehub Refer and Win campaign ended on 31 July 2026. Sign in to My competitions or follow the WhatsApp channel for future campaign announcements.",
    },
  ];
  const faqStructuredData = buildTrustPageFaqStructuredData(faqItems);
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "My competitions",
    description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };

  return renderClubShell({
    title,
    description,
    canonicalUrl,
    robots: "index, follow, max-image-preview:large",
    pageType: "club_landing",
    structuredDataScripts: `
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(structuredData))}</script>
    ${faqStructuredData ? `<script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>` : ""}`,
    body: `
      ${renderModernHero({
        className: "hero--club hero--with-preview",
        eyebrow: "My competitions",
        heading: "Save and track South African competitions",
        intro:
          "Keep competitions you want to enter together, track your entries and choose free email alerts. Your shortlist, ready whenever you return.",
        actions: [
          { label: "Open My competitions", href: "/club/dashboard/", className: "btn--primary" },
          { label: "Browse Competitions", href: "/competitions/", className: "btn--secondary" },
        ],
        trustItems: ["Free account", "Save and track entries", "Official source links", "Optional emails"],
        previewMarkup: renderClubPreviewPanel(),
      })}
      <main id="main-content" class="main-content club-page">
        <section class="club-section club-section--split" aria-label="My competitions benefits">
          <article>
            <p class="section-kicker">Your competition shortlist</p>
            <h2>Keep your competition hunting organised</h2>
            <p>My competitions gives regular visitors a simple place to save listings, keep track of what they still want to enter, and come back before closing dates pass.</p>
          </article>
          <div class="club-feature-grid">
            <article class="club-feature"><h3>Pick up where you left off</h3><p>Sign in to keep your competition shortlist available across devices.</p></article>
            <article class="club-feature"><h3>Save competitions</h3><p>Keep promising listings in one account instead of relying on screenshots, browser history or memory.</p></article>
            <article class="club-feature"><h3>Track your status</h3><p>Mark saved competitions as interested, entered or skipped so your dashboard stays useful.</p></article>
            <article class="club-feature"><h3>Choose your alerts</h3><p>Competition alerts and occasional Freehub updates stay optional and can be kept with your account.</p></article>
            <article class="club-feature"><h3>Hide listings you have checked</h3><p>Skip competitions you do not want to see, then show them again later if you change your mind.</p></article>
            <article class="club-feature"><h3>Stay private</h3><p>Freehub does not collect competition entries. Promoter forms, winner selection and prize fulfilment remain with the official promoter.</p></article>
          </div>
        </section>

        <details class="club-section club-collapsible" aria-label="Refer and Win status"><summary>Past Refer &amp; Win campaign</summary>
          <div>
            <p class="section-kicker">Campaign update</p>
            <h2>The first Refer &amp; Win campaign has ended</h2>
            <p>The first campaign closed at 23:59 SAST on 31 July 2026. Sign in to My competitions or follow the WhatsApp channel for future campaign announcements.</p>
          </div>
          <div class="club-section__actions">
            <a class="btn btn--primary" href="/refer-and-win/">Learn about Refer &amp; Win</a>
            <a class="btn btn--secondary" href="/refer-and-win/terms/">Campaign rules</a>
            <a class="btn btn--secondary" href="/club/dashboard/">Open My competitions</a>
            <a class="btn btn--whatsapp" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer">Follow on WhatsApp</a>
          </div>
        </details>

        <section class="club-section club-section--split" aria-label="Freehub account and privacy details">
          <article>
            <p class="section-kicker">Simple sign-in</p>
            <h2>Your account adds organisation, not a barrier to browsing</h2>
            <p>You can browse, search and open official promoter links without signing in. Google and email-link sign-in are available, so Freehub does not need to store a password.</p>
          </article>
          <article class="club-feature">
            <h3>Your choices stay reversible</h3>
            <p>Saved and skipped listings stay attached to your account. Hidden competitions are not deleted from Freehub, and you can show or restore them again.</p>
            <p><a href="/about/">Learn more about Freehub and how listings work</a></p>
          </article>
        </section>

        <section class="trust-faq" aria-label="My competitions FAQ">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">FAQ</p>
              <h2 class="home-section__title">Account questions</h2>
            </div>
          </div>
          ${faqItems
            .map(
              (item) => `<details class="trust-faq__item">
            <summary>${escapeHtml(item.question)}</summary>
            <p>${escapeHtml(item.answer)}</p>
          </details>`
            )
            .join("\n          ")}
        </section>
      </main>`,
  });
}

function renderClubEmailPreferences() {
  return `<section id="email-preferences" class="club-saved-panel club-email-preferences" data-club-email-preferences hidden aria-labelledby="clubEmailTitle">
    <p class="section-kicker">Your choice</p>
    <h2 id="clubEmailTitle">Get competitions in your inbox</h2>
    <p>Discover South African competitions, prizes, closing dates and links to enter.</p>
    <p data-club-email-state aria-live="polite">Loading your email preference...</p>
    <label class="club-checkbox-row"><input type="checkbox" data-club-email-optin disabled /><span>Yes, email me competition alerts and occasional Freehub updates.</span></label>
    <p class="club-status">Free and optional. To unsubscribe, untick the box and save. Your account and saved competitions stay available.</p>
    <button class="btn btn--primary" type="button" data-club-action="save-email-preferences" disabled>Save email preference</button>
    <p data-club-email-status role="status"></p>
  </section>`;
}

function renderClubDashboardPage(activeCompetitions = []) {
  const dashboardCompetitions = getClubDashboardCompetitions(activeCompetitions);

  return renderClubShell({
    title: "My Competitions | Freehub",
    description: "View saved Freehub competitions, update statuses and manage your email preferences.",
    canonicalUrl: `${shared.CANONICAL_ORIGIN}/club/dashboard/`,
    robots: "noindex, follow",
    pageType: "club_dashboard",
    body: `
      <script>window.FREEHUB_CLUB_COMPETITIONS = ${escapeScript(JSON.stringify(dashboardCompetitions))};</script>
      <main id="main-content" class="main-content club-page club-dashboard" data-club-page="dashboard">
        <section class="club-app-shell" aria-label="My competitions dashboard">
          <div class="club-app-header">
            <div>
              <p class="section-kicker">Your free account</p>
              <h1>My competitions</h1>
              <p data-club-welcome>Save competitions on this device, or sign in to keep your shortlist across devices. Email alerts are your choice.</p>
            </div>
            <div class="club-app-actions">
              <button class="btn btn--primary" type="button" data-club-action="signin">Sign in / Create account</button>
              <button class="btn btn--secondary" type="button" data-club-action="signout" hidden>Sign out</button>
            </div>
          </div>
          <nav class="club-task-nav" aria-label="Account navigation">
            <a href="/club/dashboard/">My competitions</a>
            ${airtimeDashSettings.enabled ? '<a href="/play/airtime-dash/">Airtime Dash</a>' : ''}
            <a href="/club/account/#email-preferences">Email preferences</a>
            <a href="/club/account/">My account</a>
          </nav>
          <p class="club-status" data-club-status-message role="status"></p>
          ${airtimeDashSettings.enabled ? `<section class="club-section club-section--notice" aria-labelledby="clubDashTitle">
            <div><p class="section-kicker">The FreeHub arcade</p><h2 id="clubDashTitle">Airtime Dash</h2><p>Three lives. Endless mazes. Use your FreeHub account to record verified scores and challenge friends.</p></div>
            <a class="btn btn--primary" href="/play/airtime-dash/">Play Airtime Dash</a>
          </section>` : ''}
          <details class="club-saved-panel club-collapsible" aria-label="Saved competitions" open>
            <summary class="club-panel-header">
              <div>
                <h2>Tracked competitions</h2>
                <p data-club-saved-summary>Saved competitions from this browser or your Freehub account will appear here.</p>
              </div>
              <span class="club-panel-header__toggle"><span data-open-label>Open</span><span data-close-label>Close</span></span>
            </summary>
            <div class="club-panel-actions">
              <button class="btn btn--secondary" type="button" data-club-action="clear-local">Clear local saves</button>
            </div>
            <div class="club-saved-list" data-club-saved-list></div>
          </details>
          <details class="club-saved-panel club-collapsible" aria-label="All active competitions">
            <summary class="club-panel-header">
              <div>
                <h2>All active competitions</h2>
                <p data-club-all-summary>Listed by nearest closing date so you can work through entries before they expire.</p>
              </div>
              <span class="club-panel-header__toggle"><span data-open-label>Open</span><span data-close-label>Close</span></span>
            </summary>
            <div class="club-panel-actions">
              <a class="btn btn--secondary" href="/competitions/">Public listings</a>
            </div>
            <div class="club-all-list" data-club-all-list></div>
          </details>
          ${renderClubEmailPreferences()}
          <details class="club-saved-panel club-tools club-collapsible" aria-label="Competition tools" data-club-tools><summary>Extra tools: entry costs, prize messages and notes</summary>
            <div class="club-panel-header club-tools__header">
              <div>
                <h2>Competition tools</h2>
                <p>Quick utilities for tracking entries, checking prize messages and keeping competition admin tidy.</p>
              </div>
            </div>
            <div class="club-tools-grid">
              <article class="club-tool-card" data-tool="lotto">
                <div class="club-tool-card__header">
                  <p class="club-saved-item__meta">Number generator</p>
                  <h3>Lotto quick picks</h3>
                </div>
                <label>
                  <span>Game</span>
                  <select data-lotto-game>
                    <option value="lotto">Lotto: 6 from 52</option>
                    <option value="powerball">PowerBall: 5 from 50 + 1 from 20</option>
                    <option value="daily">Daily Lotto: 5 from 36</option>
                  </select>
                </label>
                <div class="club-tool-result" data-lotto-result aria-live="polite">Choose a game and generate numbers.</div>
                <div class="club-tool-actions">
                  <button class="btn btn--primary" type="button" data-tool-action="generate-lotto">Generate</button>
                  <button class="btn btn--secondary" type="button" data-tool-action="save-lotto">Save set</button>
                </div>
                <div class="club-tool-list" data-lotto-saved></div>
              </article>
              <article class="club-tool-card" data-tool="entry-calculator">
                <div class="club-tool-card__header">
                  <p class="club-saved-item__meta">Spend check</p>
                  <h3>Entry cost calculator</h3>
                </div>
                <div class="club-tool-form-grid">
                  <label><span>Spend</span><input type="number" min="0" step="0.01" inputmode="decimal" data-cost-spend placeholder="0.00" /></label>
                  <label><span>Entries</span><input type="number" min="1" step="1" inputmode="numeric" data-cost-entries placeholder="1" /></label>
                  <label><span>Prize value</span><input type="number" min="0" step="0.01" inputmode="decimal" data-cost-prize placeholder="0.00" /></label>
                  <label><span>Chance note</span><input type="text" data-cost-odds placeholder="Unknown or 1 in 1000" /></label>
                </div>
                <button class="btn btn--primary" type="button" data-tool-action="calculate-cost">Calculate</button>
                <div class="club-tool-result" data-cost-result aria-live="polite">Enter the spend and entries to compare the cost per entry.</div>
              </article>
              <article class="club-tool-card" data-tool="scam-checker">
                <div class="club-tool-card__header">
                  <p class="club-saved-item__meta">Safety</p>
                  <h3>Prize message checker</h3>
                </div>
                <div class="club-risk-list">
                  <label><input type="checkbox" data-risk-item value="payment" /> They ask for a fee, courier payment or airtime first</label>
                  <label><input type="checkbox" data-risk-item value="banking" /> They ask for banking PINs, OTPs or card details</label>
                  <label><input type="checkbox" data-risk-item value="pressure" /> They pressure you to respond immediately</label>
                  <label><input type="checkbox" data-risk-item value="unofficial" /> The message comes from an unofficial number, Gmail or shortened link</label>
                  <label><input type="checkbox" data-risk-item value="unknown" /> You do not remember entering this competition</label>
                </div>
                <button class="btn btn--primary" type="button" data-tool-action="check-scam">Check risk</button>
                <div class="club-tool-result" data-risk-result aria-live="polite">Tick what applies to the message you received.</div>
              </article>
            </div>
            <article class="club-tool-card club-tool-card--wide" data-tool="proof-vault">
              <div class="club-tool-card__header">
                <p class="club-saved-item__meta">Entry admin</p>
                <h3>Proof and reminder vault</h3>
                <p>Store reference numbers, receipt notes and reminder dates for tracked competitions on this device.</p>
              </div>
              <div class="club-tool-list club-proof-list" data-proof-vault-list></div>
              <p class="club-status" data-proof-status aria-live="polite"></p>
            </article>
          </details>
          <details class="club-saved-panel club-collapsible" data-club-referral hidden><summary>Referral link and past campaign</summary>
            <div>
              <p class="section-kicker">Referral link</p>
              <h2>Your My competitions link</h2>
              <p>The first Refer &amp; Win campaign ended on 31 July 2026. Referral records remain available for review, but no new referrals count toward that closed campaign.</p>
            </div>
            <div class="club-copy-row">
              <input type="text" readonly data-club-referral-link aria-label="Your My competitions referral link" />
              <button class="btn btn--secondary" type="button" data-club-action="copy-referral">Copy</button>
              <button class="btn btn--secondary" type="button" data-club-action="share-referral">Share</button>
              <a class="btn btn--secondary" href="/refer-and-win/">Refer &amp; Win</a>
              <a class="btn btn--secondary" href="/refer-and-win/terms/">Rules</a>
            </div>
            <p class="club-status">Approved referrals are confirmed by admin review after sign-ups are checked.</p>
            <p class="club-status" data-club-referral-status aria-live="polite"></p>
          </details>
          <section class="club-section club-section--notice">
            <div><h2>Account settings</h2><p>Manage your email subscription and check your account details.</p></div>
            <a class="btn btn--primary" href="/club/account/">Your account details</a>
          </section>
        </section>
      </main>`,
  });
}

function getClubDashboardCompetitions(activeCompetitions = []) {
  return activeCompetitions
    .slice()
    .sort((left, right) => new Date(left.closingDate) - new Date(right.closingDate))
    .map((competition) => {
      const slug = shared.getCompetitionSlug(competition);

      return {
        competitionId: slug,
        slug,
        title: competition.title,
        brand: competition.brand || "",
        category: competition.category || "",
        closingDate: competition.closingDate || "",
        ...(competition.closingAt !== undefined ? { closingAt: competition.closingAt } : {}),
        ...(competition.editorialActiveUntil ? { editorialActiveUntil: competition.editorialActiveUntil } : {}),
        path: shared.getCompetitionPath(competition),
        entryCost: shared.getEntryCostLabel(competition),
        entryMethod: shared.getEntryMethodLabel(competition.entryType),
      };
    });
}

function renderClubAccountPage() {
  return renderClubShell({
    title: "My Account | Email Preferences | Freehub",
    description: "Manage your email preferences, profile and saved competitions.",
    canonicalUrl: `${shared.CANONICAL_ORIGIN}/club/account/`,
    robots: "noindex, follow",
    pageType: "club_account",
    body: `
      <main id="main-content" class="main-content club-page club-account" data-club-page="account">
        <section class="club-app-shell" aria-label="Freehub account">
          <div class="club-app-header">
            <div>
              <p class="section-kicker">My competitions</p>
              <h1>Account</h1>
              <p data-club-welcome>Sign in to see your account details and manage your email preferences.</p>
            </div>
            <div class="club-app-actions">
              <a class="club-back-link" href="/club/dashboard/">Back to dashboard</a>
              <button class="btn btn--primary" type="button" data-club-action="signin">Sign in / Create account</button>
              <button class="btn btn--secondary" type="button" data-club-action="signout" hidden>Sign out</button>
            </div>
          </div>
          <nav class="club-task-nav" aria-label="Account navigation">
            <a href="/club/dashboard/">My competitions</a>
            ${airtimeDashSettings.enabled ? '<a href="/play/airtime-dash/">Airtime Dash</a>' : ''}
            <a href="/club/account/#email-preferences">Email preferences</a>
            <a href="/club/account/">My account</a>
          </nav>
          <p class="club-status" data-club-status-message role="status"></p>
          ${renderClubEmailPreferences()}
          <section class="club-account-grid" data-club-account>
            <article class="club-account-card">
              <h2>Account details</h2>
              <dl class="club-definition-list">
                <div><dt>Name</dt><dd data-club-field="displayName">Not signed in</dd></div>
                <div><dt>Email</dt><dd data-club-field="email">Not signed in</dd></div>
                <div><dt>Account created</dt><dd data-club-field="createdAt">Not available</dd></div>
                <div><dt>Saved competitions</dt><dd data-club-field="savedCount">0</dd></div>
              </dl>
            </article>
            <details class="club-account-card club-collapsible" data-club-referral hidden>
              <summary>Referral records</summary>
              <dl class="club-definition-list">
                <div><dt>Code</dt><dd data-club-field="referralCode">Not available</dd></div>
                <div><dt>Link</dt><dd><input type="text" readonly data-club-referral-link aria-label="Your My competitions referral link" /></dd></div>
                <div><dt>Refer &amp; Win terms</dt><dd data-club-field="referWinTermsAccepted">Not accepted</dd></div>
                <div><dt>Refer &amp; Win mobile</dt><dd data-club-field="mobileNumberMasked">Not provided</dd></div>

              </dl>
              <button class="btn btn--secondary" type="button" data-club-action="copy-referral">Copy referral link</button>
              <p class="club-status" data-club-referral-status aria-live="polite"></p>
            </details>
          </section>
          ${FREEHUB_REFER_WIN_CONFIG.referWinCampaignEnabled ? `          <section class="club-section club-refer-participation" aria-label="Refer and Win participation">
            <div class="club-section--split">
              <div>
                <p class="section-kicker">Refer &amp; Win first campaign</p>
                <h2>Join the R250 airtime referral campaign</h2>
                <p>My competitions remains free. A South African mobile number is only required if you want to participate in Refer &amp; Win because airtime fulfilment needs a valid number.</p>
                <dl class="club-definition-list club-readiness-list">
                  <div><dt>Participation</dt><dd data-club-field="referWinParticipant">Not joined</dd></div>
                  <div><dt>Prize</dt><dd>${escapeHtml(FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel)}</dd></div>
                  <div><dt>Campaign period</dt><dd>${escapeHtml(FREEHUB_REFER_WIN_CONFIG.campaignPeriodLabel)}</dd></div>
                  <div><dt>Review</dt><dd>Admin approval required</dd></div>
                </dl>
              </div>
              <form class="club-participation-form" data-club-refer-form>
                <div class="club-form-grid">
                  <label>
                    <span>South African mobile number</span>
                    <input type="tel" inputmode="tel" autocomplete="tel" placeholder="082 123 4567" data-club-mobile-number />
                  </label>
                  <label>
                    <span>Network</span>
                    <select data-club-mobile-network>
                      <option value="">Select network</option>
                      <option value="Vodacom">Vodacom</option>
                      <option value="MTN">MTN</option>
                      <option value="Telkom">Telkom</option>
                      <option value="Cell C">Cell C</option>
                      <option value="Rain">Rain</option>
                      <option value="Other / not sure">Other / not sure</option>
                    </select>
                  </label>
                </div>
                <label class="club-checkbox-row">
                  <input type="checkbox" data-club-refer-terms />
                  <span>I accept the Freehub Refer &amp; Win rules and understand that referrals only count after review.</span>
                </label>
                <label class="club-checkbox-row">
                  <input type="checkbox" data-club-prize-mobile-consent />
                  <span>I understand Freehub may use my South African mobile number to administer Refer &amp; Win, prevent abuse, contact me if needed, and fulfil airtime prizes where applicable.</span>
                </label>
                <label class="club-checkbox-row">
                  <input type="checkbox" data-club-marketing-consent />
                  <span>I agree to receive Freehub competition updates and marketing messages. I understand I can unsubscribe later.</span>
                </label>
                <div class="club-form-actions">
                  <button class="btn btn--primary" type="button" data-club-action="save-refer-win">Save Refer &amp; Win details</button>
                  <p class="club-form-status" data-club-mobile-status aria-live="polite"></p>
                </div>
              </form>
            </div>
          </section>` : `
          <details class="club-saved-panel club-collapsible">
            <summary>Past Refer &amp; Win campaign</summary>
            <p>The first campaign ended on 31 July 2026. Entries are closed. Your existing participation records are retained.</p>
            <a href="/refer-and-win/">Campaign information</a> &middot; <a href="/refer-and-win/terms/">Campaign rules</a>
          </details>`}
        </section>
      </main>`,
  });
}

function renderReferralAdminPage() {
  const title = "Freehub Referral Admin Review";
  const description = "Private Freehub admin review area for pending referral attribution records.";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="${escapeAttribute(`${shared.CANONICAL_ORIGIN}/admin/referrals/`)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderReferWinConfigScript()}
  </head>
  <body>
    <div class="site-shell">
      ${renderTopNavigation({ active: "" })}
      <main id="main-content" class="main-content admin-page" data-admin-page="referrals">
        <section class="admin-shell" aria-label="Referral admin review">
          <div class="club-app-header">
            <div>
              <p class="section-kicker">Private admin</p>
              <h1>Referral review</h1>
              <p>Manual review for My competitions referral attribution. Refer &amp; Win is live from 18 June 2026 to 31 July 2026, but admin approval is still required before any referral counts.</p>
            </div>
            <div class="club-app-actions">
              <a class="club-back-link" href="/club/dashboard/">Back to dashboard</a>
              <button class="btn btn--primary" type="button" data-referral-admin-action="signin">Continue with Google</button>
              <button class="btn btn--secondary" type="button" data-referral-admin-action="signout" hidden>Sign out</button>
            </div>
          </div>

          <section class="admin-gate" data-referral-admin-gate>
            <h2 data-referral-admin-gate-title>Admin sign-in required</h2>
            <p data-referral-admin-gate-message>Sign in with the Google account that has an active admins/{uid} document.</p>
            <p class="admin-note">Create admin access manually in Firebase Console. There is no public self-serve admin signup.</p>
          </section>

          <section class="admin-content" data-referral-admin-content hidden>
            <section class="admin-campaign-status" aria-label="Refer and Win campaign status">
              <div>
                <p class="section-kicker">Campaign status</p>
                <h2>Refer &amp; Win campaign: first campaign live</h2>
                <p>${escapeHtml(FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel)} prize. Current period: ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.campaignPeriodLabel)}. Next period: ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.nextCampaignPeriodLabel)}. Winner confirmation still requires manual referral review, participant readiness checks and final admin sign-off.</p>
              </div>
              <div class="club-section__actions">
                <a class="btn btn--secondary" href="/refer-and-win/">Public page</a>
                <a class="btn btn--secondary" href="/refer-and-win/terms/">Campaign rules</a>
              </div>
            </section>

            <div class="admin-toolbar">
              <div>
                <p class="section-kicker">Signed in admin</p>
                <p class="admin-toolbar__identity" data-referral-admin-email>Admin</p>
              </div>
              <label>
                <span>Campaign month</span>
                <input type="month" data-referral-admin-filter data-referral-admin-month />
              </label>
              <label>
                <span>Status</span>
                <select data-referral-admin-filter data-referral-admin-status>
                  <option value="pending_verification">Pending verification</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="all">All statuses</option>
                </select>
              </label>
              <button class="btn btn--secondary" type="button" data-referral-admin-action="refresh">Refresh</button>
            </div>

            <p class="club-status" data-referral-admin-status-text aria-live="polite">Loading referral review queue...</p>

            <section class="admin-count-grid" aria-label="Monthly referral counts">
              <article><span>Total</span><strong data-referral-count-total>0</strong></article>
              <article><span>Pending</span><strong data-referral-count-pending>0</strong></article>
              <article><span>Approved</span><strong data-referral-count-approved>0</strong></article>
              <article><span>Rejected</span><strong data-referral-count-rejected>0</strong></article>
            </section>

            <section class="admin-count-grid" aria-label="Refer and Win participant readiness">
              <article><span>Opted in</span><strong data-referral-participant-count>0</strong></article>
              <article><span>Missing mobile</span><strong data-referral-missing-mobile-count>0</strong></article>
              <article><span>Missing terms</span><strong data-referral-missing-terms-count>0</strong></article>
              <article><span>Review model</span><strong>Manual</strong></article>
            </section>

            <section class="admin-count-grid" aria-label="Public referral lead counts">
              <article><span>Quick links</span><strong data-public-lead-count>0</strong></article>
              <article><span>Referred leads</span><strong data-public-lead-referred-count>0</strong></article>
              <article><span>Mobile contacts</span><strong data-public-lead-mobile-count>0</strong></article>
              <article><span>Marketing opt-ins</span><strong data-public-lead-marketing-count>0</strong></article>
            </section>

            <section class="admin-grid">
              <article class="admin-panel">
                <div class="admin-panel__header">
                  <p class="section-kicker">Provisional summary</p>
                  <h2>Monthly top referrers</h2>
                </div>
                <div class="admin-referral-ranks" data-referral-top-referrers></div>
              </article>

              <article class="admin-panel">
                <div class="admin-panel__header">
                  <p class="section-kicker">Review queue</p>
                  <h2>Referral attribution records</h2>
                </div>
                <div class="admin-referral-list" data-referral-admin-list></div>
              </article>
            </section>

            <section class="admin-panel">
              <div class="admin-panel__header">
                <p class="section-kicker">Low-friction growth</p>
                <h2>Public quick referral leads</h2>
                <p>These records are created when a visitor enters a WhatsApp number or email to get a share link without a full account. They support traffic attribution, but prize eligibility still needs review.</p>
              </div>
              <div class="admin-referral-list" data-public-referral-lead-list></div>
            </section>
          </section>
        </section>
      </main>
      ${renderSiteFooter({ includeAuthPanel: false })}
    </div>
    <script type="module" src="/shared/referral-admin-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderReferAndWinPage() {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/refer-and-win/`;
  const title = "Refer Friends and Win R250 Airtime | Freehub Refer & Win";
  const description =
    "Join the first Freehub Refer & Win campaign from 18 June to 31 July 2026. Signed-in users can share a referral link and stand a chance to win R250 airtime after approved referrals are reviewed.";
  const faqItems = [
    {
      question: "Is Refer & Win live now?",
      answer:
        "Yes. The first Freehub Refer & Win campaign runs from 18 June 2026 to 31 July 2026, ending at 23:59 SAST on 31 July 2026. It is free to enter, no purchase is required, and referrals only count after manual review.",
    },
    {
      question: "How do I join My competitions?",
      answer: "Join through the My competitions page using Google sign-in. An account is free, and the quick referral link on this page is available if you want to share before creating a full account.",
    },
    {
      question: "How do I get a referral link?",
      answer:
        "Use the quick referral form on this page with a WhatsApp number or email, or sign into My competitions and use the referral link in My competitions.",
    },
    {
      question: "What is the first campaign prize?",
      answer:
        "The first campaign prize is R250 airtime, fulfilled as an airtime top-up or airtime voucher to a supported South African mobile number.",
    },
    {
      question: "When does the next campaign run?",
      answer:
        "The next campaign is planned to run from 1 August 2026 to 31 August 2026, ending at 23:59 SAST on 31 August 2026.",
    },
    {
      question: "What counts as an approved referral?",
      answer:
        "Only referrals that pass manual review may count. A click or sign-in alone does not make a referral approved.",
    },
    {
      question: "Can I refer myself?",
      answer: "No. Self-referrals do not count and may be rejected during manual review.",
    },
    {
      question: "Will there be a public leaderboard?",
      answer:
        "No. Freehub does not show a public leaderboard for this campaign. Admin review happens privately.",
    },
    {
      question: "Does Freehub show my personal details publicly?",
      answer:
        "No. Public referral surfaces must not show emails, phone numbers, Firebase UIDs or private account details.",
    },
    {
      question: "Do I have to accept marketing messages?",
      answer:
        "No. Marketing consent is optional and separate from My competitions and the Refer & Win campaign.",
    },
    {
      question: "Where can I read the rules?",
      answer: "Read the campaign rules at /refer-and-win/terms/ before sharing your referral link.",
    },
  ];
  const faqStructuredData = buildTrustPageFaqStructuredData(faqItems);
  const webPageStructuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Freehub Refer & Win",
    description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    isPartOf: {
      "@type": "WebSite",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
  };

  return renderReferAndWinShell({
    title,
    description,
    canonicalUrl,
    pageType: "refer_win_landing",
    structuredDataScripts: `
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(webPageStructuredData))}</script>
    <script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>`,
    body: `
      ${renderModernHero({
        className: "hero--refer-win hero--with-preview",
        eyebrow: "Freehub Refer & Win",
        heading: "Refer friends. Stand a chance to win R250 airtime.",
        intro:
          "Freehub Refer & Win is live for its first campaign from 18 June 2026 to 31 July 2026. Signed-in users in South Africa can opt in, share their personal referral link, and compete for a R250 airtime prize based on approved referrals.",
        updatedMarkup: renderReferWinStatusPill(),
        actions: [
          { label: "Create a Freehub account", href: "/club/", className: "btn--primary" },
          { label: "View My competitions", href: "/club/dashboard/", className: "btn--secondary" },
          { label: "Read the campaign rules", href: "/refer-and-win/terms/", className: "btn--secondary" },
        ],
        trustItems: ["Free to enter", "Approved referrals only", "Marketing consent is optional"],
        previewMarkup: renderReferAndWinPreviewPanel(),
      })}
      <main id="main-content" class="main-content refer-page">
        ${renderPublicReferralSignup()}

        <section class="club-section club-section--notice refer-status-notice">
          <div>
            <p class="section-kicker">Campaign status</p>
            <h2>Live now</h2>
            <p>The first campaign runs from ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.campaignPeriodLabel)}. The next campaign runs from ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.nextCampaignPeriodLabel)}. Prize counting depends on approved referrals after manual review; there is no public leaderboard and no automatic winner selection.</p>
          </div>
          <a class="btn btn--primary" href="/refer-and-win/terms/">Read campaign rules</a>
        </section>

        <section class="club-section" aria-label="How Refer and Win will work">
          <p class="section-kicker">How it works</p>
          <h2>Five steps</h2>
          <ol class="refer-steps">
            <li><strong>Create your referral link</strong><span>Enter a WhatsApp number or email on this page, or sign into My competitions for the full account version.</span></li>
            <li><strong>Share on WhatsApp</strong><span>Use the WhatsApp share button or copy your link for friends and family.</span></li>
            <li><strong>Friends visit Freehub</strong><span>Referral attribution may be captured when someone arrives from your valid referral link.</span></li>
            <li><strong>Friends join or follow</strong><span>Friends can create their own quick link, join My competitions or follow the WhatsApp channel.</span></li>
            <li><strong>Approved referrals count</strong><span>Only referrals approved through manual review count towards the July campaign.</span></li>
          </ol>
          <p class="refer-note">Only approved referrals count. Approval is subject to manual review. No purchase is required.</p>
        </section>

        <section class="club-section club-section--split" aria-label="Prize preview and approved referrals">
          <article>
            <p class="section-kicker">Prize</p>
            <h2>${escapeHtml(FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel)}</h2>
            <p>The first campaign prize is fulfilled as an airtime top-up or airtime voucher to a supported South African mobile number.</p>
            <p>A WhatsApp number or email lets Freehub contact you about your quick referral link. A supported South African mobile number may still be needed before airtime can be fulfilled if you are selected after review.</p>
          </article>
          <article>
            <p class="section-kicker">Approved referrals</p>
            <h2>What may count</h2>
            <ul class="refer-check-list">
              <li>The referred person is new to My competitions.</li>
              <li>The referred person arrives through a valid referral link or referral code.</li>
              <li>The referred person joins Freehub, follows the WhatsApp channel, or creates a quick referral lead that can be reviewed.</li>
              <li>The referral is not a self-referral.</li>
              <li>The referral is not duplicate, fake, automated or suspicious.</li>
              <li>The referral is approved through manual review.</li>
            </ul>
          </article>
        </section>

        <section class="club-section club-section--split" aria-label="Referral exclusions and fairness">
          <article>
            <p class="section-kicker">What does not count</p>
            <h2>Rejected referral examples</h2>
            <ul class="refer-check-list">
              <li>Self-referrals.</li>
              <li>Duplicate accounts.</li>
              <li>Fake or automated registrations.</li>
              <li>Incomplete or suspicious profiles.</li>
              <li>Referrals created by misleading users.</li>
              <li>Referrals that breach the rules or cannot be verified.</li>
            </ul>
          </article>
          <article>
            <p class="section-kicker">Fairness and review</p>
            <h2>Manual review comes first</h2>
            <p>Referrals are reviewed before they count. Suspicious activity may be rejected, and the highest count is not final until review is complete.</p>
            <p>Freehub may delay, reject or review referrals if there are technical, fraud, abuse or compliance concerns. Public winner announcements will only happen after confirmation.</p>
          </article>
        </section>

        <section class="club-section club-section--split" aria-label="Example leaderboard and privacy">
          <article class="refer-example-board">
            <p class="section-kicker">No public leaderboard</p>
            <h2>Review stays private</h2>
            <p>Freehub does not publish emails, mobile numbers, Firebase UIDs or private referral records. Admin review and provisional counts stay inside the private referral admin area.</p>
            <p>Winner confirmation happens only after Freehub checks referral quality, participant readiness and rule compliance.</p>
          </article>
          <article>
            <p class="section-kicker">Privacy</p>
            <h2>Personal details stay private</h2>
            <p>Freehub uses account and referral information to manage My competitions, referral tracking, campaign administration, fraud prevention, and prize fulfilment where applicable.</p>
            <p>Marketing messages are optional and require separate consent. Personal information is not shown publicly, and users can unsubscribe from marketing messages later if they opted in.</p>
          </article>
        </section>

        <section class="trust-faq" aria-label="Freehub Refer and Win FAQ">
          <div class="home-section__header">
            <div>
              <p class="section-kicker">FAQ</p>
              <h2 class="home-section__title">Refer &amp; Win questions</h2>
            </div>
          </div>
          ${faqItems
            .map(
              (item) => `<details class="trust-faq__item">
            <summary>${escapeHtml(item.question)}</summary>
            <p>${escapeHtml(item.answer)}</p>
          </details>`
            )
            .join("\n          ")}
        </section>
      </main>`,
  });
}

function renderReferAndWinTermsPage() {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/refer-and-win/terms/`;
  const title = "Freehub Refer & Win First Campaign Rules | Freehub";
  const description =
    "Read the Freehub Refer & Win first campaign rules for the R250 airtime referral campaign running from 18 June to 31 July 2026, including eligibility, manual review, prize fulfilment, privacy and tie-breaker details.";
  const sections = [
    {
      heading: "1. Promoter",
      paragraphs: [
        `${FREEHUB_REFER_WIN_CONFIG.promoterName} is the promoter of this Freehub Refer & Win campaign.`,
        `Campaign support contact: ${FREEHUB_REFER_WIN_CONFIG.promoterContactEmail}.`,
      ],
    },
    { heading: "2. Campaign name", paragraphs: ["Freehub Refer & Win."] },
    { heading: "3. Territory", paragraphs: ["South Africa."] },
    {
      heading: "4. Eligibility",
      list: [
        "Open to South African residents.",
        "Participants must be 18 years or older.",
        "Participants can create a quick referral link with a WhatsApp number or email, or use a valid Freehub account.",
        "Participants must accept these rules and provide a valid contact route for campaign administration and airtime fulfilment.",
        "Freehub may require a selected quick-link participant to confirm details or create/verify a Freehub account before prize fulfilment.",
        "Participants must comply with the rules.",
        "Freehub may exclude accounts involved in fraud, abuse, duplicate registrations or misleading referral activity.",
      ],
    },
    {
      heading: "5. Campaign period",
      paragraphs: [
        `The first campaign period is ${FREEHUB_REFER_WIN_CONFIG.campaignPeriodLabel}.`,
        `The next campaign is planned for ${FREEHUB_REFER_WIN_CONFIG.nextCampaignPeriodLabel}.`,
        "Only referrals attributed to the active campaign period can be considered for that campaign's prize.",
      ],
    },
    {
      heading: "6. Prize",
      paragraphs: [
        `The prize is ${FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel}.`,
        `${FREEHUB_REFER_WIN_CONFIG.prizeFulfilmentLabel}.`,
        "The prize is not transferable and is not exchangeable for cash unless Freehub confirms otherwise in writing.",
      ],
    },
    { heading: "7. No purchase required", paragraphs: ["No purchase is required to participate in Refer & Win. Paid SMS, shortcode entry and paid access are not part of this campaign."] },
    {
      heading: "8. How to participate",
      paragraphs: ["To participate in the first Refer & Win campaign:"],
      list: [
        "Create a quick referral link on the public Refer & Win page with a WhatsApp number or email, or join My competitions and use your referral link.",
        "Accept the Freehub Refer & Win rules and prize-contact consent.",
        "Get your referral link.",
        "Share your referral link.",
        "Referred users visit Freehub, follow the WhatsApp channel, create their own quick link or join My competitions through that link.",
        "Referrals are reviewed.",
        "Approved referrals count towards the active campaign period.",
      ],
    },
    {
      heading: "9. Referral link mechanic",
      paragraphs: [
        "Each quick-link participant or Freehub account holder receives a unique referral code. Referral links may look like /refer-and-win/?ref=FHXXXXX or /club/?ref=FHXXXXX.",
        "Referral attribution may be stored for a limited period. Only valid referral codes can be considered, and a click alone does not create an approved referral.",
      ],
    },
    {
      heading: "10. Approved referral definition",
      paragraphs: [
        "An approved referral is a referral reviewed and approved by Freehub or an authorised admin for the active campaign period.",
        "A referral is not approved just because someone clicked a link. A referral is not approved just because someone signed in.",
        "A referral is eligible only if the referrer accepted the rules, supplied a valid contact route, and passed manual review.",
      ],
    },
    {
      heading: "11. What does not count",
      list: [
        "Self-referrals.",
        "Duplicate accounts.",
        "Fake accounts.",
        "Automated or bot registrations.",
        "Misleading sharing.",
        "Incomplete or unverifiable sign-ups.",
        "Referrals that breach the rules.",
        "Referrals generated by abuse of the system.",
      ],
    },
    {
      heading: "12. Manual review",
      paragraphs: [
        "All referrals are subject to manual review. Status may be pending, approved or rejected.",
        "Freehub can reject suspicious referrals. Monthly totals are not final until review is complete.",
        "Admin approval is required before any referral counts towards the prize.",
      ],
    },
    {
      heading: "13. Winner selection",
      paragraphs: [
        "The eligible participant with the highest number of approved referrals in the active campaign period may be selected as the winner, subject to participant eligibility checks, manual referral review and final admin confirmation.",
        "No winner is selected automatically by the website.",
      ],
    },
    {
      heading: "14. Tie-breaker",
      paragraphs: [
        FREEHUB_REFER_WIN_CONFIG.tieBreakerLabel,
      ],
    },
    {
      heading: "15. Winner notification",
      list: [
        FREEHUB_REFER_WIN_CONFIG.winnerNotificationLabel,
        "A selected winner may need to confirm the mobile number and any reasonable information needed for prize fulfilment.",
        "Freehub will not ask winners for banking passwords, card PINs, one-time PINs or remote access.",
      ],
    },
    {
      heading: "16. Prize fulfilment",
      paragraphs: [
        `${FREEHUB_REFER_WIN_CONFIG.prizeFulfilmentLabel}.`,
        "Freehub may use a third-party airtime provider, voucher provider, mobile network product or manual airtime purchase route to fulfil the prize.",
        "Prize fulfilment depends on the mobile number and network being supported by the selected fulfilment method.",
      ],
    },
    {
      heading: "17. Mobile number use",
      paragraphs: [
        "A South African mobile number is preferred for Refer & Win because the prize is airtime and Freehub needs a valid number for prize fulfilment. Quick-link participants may provide an email address first, but a selected winner may still need to provide a supported South African mobile number before fulfilment.",
        "Freehub may use the supplied contact details to administer Refer & Win, prevent abuse, contact the participant if needed, verify prize readiness and fulfil airtime prizes where applicable.",
        "Mobile numbers and email addresses are not shown publicly.",
      ],
    },
    {
      heading: "18. Publicity",
      paragraphs: [
        "Freehub may publish anonymised winner information, such as a first name, province, masked referral code or non-identifying campaign summary.",
        "Personal details, emails, full mobile numbers and Firebase UIDs will not be published publicly.",
      ],
    },
    {
      heading: "19. Data protection and privacy",
      paragraphs: [
        "Freehub processes account, referral, quick-link, consent, email and mobile-number information for account management, referral tracking, campaign administration, fraud prevention, support, record keeping and prize fulfilment.",
        "Freehub does not publish emails, mobile numbers, Firebase UIDs or private referral records. Refer & Win does not improve a user's chance of winning third-party competitions listed on Freehub.",
      ],
    },
    {
      heading: "20. Marketing consent",
      paragraphs: [
        "Marketing consent is optional and is not required to participate.",
        "A participant can opt into Refer & Win without agreeing to receive Freehub marketing messages.",
      ],
    },
    {
      heading: "21. Changes, suspension or cancellation",
      paragraphs: [
        "Freehub may amend, pause or cancel the campaign if technical issues, fraud, abuse, operational constraints or legal/compliance concerns arise.",
        "Changes should be communicated clearly.",
      ],
    },
    {
      heading: "22. Contact/support",
      paragraphs: [`For Freehub support, contact ${FREEHUB_REFER_WIN_CONFIG.promoterContactEmail}.`],
    },
    {
      heading: "23. Record keeping",
      paragraphs: [
        "Freehub may keep referral, review, consent, eligibility and prize-fulfilment records needed to administer the campaign, prevent abuse, handle support queries and evidence manual review decisions.",
        "Referral review records remain private and are not a public leaderboard.",
      ],
    },
  ];

  return renderReferAndWinShell({
    title,
    description,
    canonicalUrl,
    pageType: "refer_win_terms",
    robots: "index, follow, max-image-preview:large",
    body: `
      ${renderModernHero({
        className: "hero--refer-win hero--collection hero--no-preview",
        eyebrow: "Campaign rules",
        heading: "Freehub Refer & Win First Campaign Rules",
        intro:
          "These rules apply to the first Freehub Refer & Win campaign, running from 18 June 2026 to 31 July 2026. The prize is R250 airtime and referrals only count after manual admin review.",
        updatedMarkup: renderReferWinStatusPill(),
        actions: [
          { label: "Back to Refer & Win", href: "/refer-and-win/", className: "btn--primary" },
          { label: "Create a Freehub account", href: "/club/", className: "btn--secondary" },
        ],
        trustItems: ["Free to enter", "R250 airtime", "Manual review required"],
      })}
      <main id="main-content" class="main-content refer-page refer-terms-page">
        <section class="club-section club-section--notice refer-status-notice">
          <div>
            <p class="section-kicker">Status notice</p>
            <h2>Live now</h2>
            <p>The first campaign period is ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.campaignPeriodLabel)}. The next campaign is planned for ${escapeHtml(FREEHUB_REFER_WIN_CONFIG.nextCampaignPeriodLabel)}. Referrals stay pending until reviewed by an authorised Freehub admin. No public leaderboard, automatic winner selection, SMS billing or shortcode entry is enabled.</p>
          </div>
          <a class="btn btn--primary" href="/club/dashboard/">View My competitions</a>
        </section>

        <section class="club-section refer-terms">
          ${sections.map(renderReferTermsSection).join("\n          ")}
        </section>
      </main>`,
  });
}

function renderReferAndWinShell({
  title,
  description,
  canonicalUrl,
  pageType,
  body,
  structuredDataScripts = "",
  robots = "index, follow, max-image-preview:large",
}) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="${escapeAttribute(robots)}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(title)}" />
    <meta property="og:description" content="${escapeAttribute(description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(title)}" />
    <meta name="twitter:description" content="${escapeAttribute(description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    ${structuredDataScripts}
    ${renderReferWinConfigScript()}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${GUEST_ADS_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: ${escapeScript(JSON.stringify(pageType))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "club" })}
      ${body}
      ${renderSiteFooter()}
    </div>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
    <script type="module" src="/shared/refer-win-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderReferWinConfigScript() {
  const clubConfig = {
    referWinCampaignEnabled: FREEHUB_REFER_WIN_CONFIG.referWinCampaignEnabled,
    campaignMonth: FREEHUB_REFER_WIN_CONFIG.campaignMonth,
    campaignStatusLabel: FREEHUB_REFER_WIN_CONFIG.campaignStatusLabel,
    monthlyPrizeLabel: FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel,
    mobileNumberRequiredForParticipation: FREEHUB_REFER_WIN_CONFIG.mobileNumberRequiredForParticipation,
    publicLeaderboardEnabled: FREEHUB_REFER_WIN_CONFIG.publicLeaderboardEnabled,
    adminReviewRequired: FREEHUB_REFER_WIN_CONFIG.adminReviewRequired,
    marketingConsentRequired: FREEHUB_REFER_WIN_CONFIG.marketingConsentRequired,
  };

  return `<script>window.FREEHUB_REFER_WIN_CONFIG = ${escapeScript(
    JSON.stringify(FREEHUB_REFER_WIN_CONFIG)
  )}; window.FREEHUB_CLUB_CONFIG = ${escapeScript(JSON.stringify(clubConfig))};</script>`;
}

function renderReferWinStatusPill(label = FREEHUB_REFER_WIN_CONFIG.campaignStatusLabel) {
  return `<p class="refer-status-pill">${escapeHtml(label)}</p>`;
}

function renderReferAndWinPreviewPanel() {
  return `<aside class="hero-preview-panel hero-preview-panel--refer" aria-label="Refer and Win status preview">
            <p class="hero-preview-panel__kicker">First campaign</p>
            <h2 class="hero-preview-panel__title">${escapeHtml(FREEHUB_REFER_WIN_CONFIG.monthlyPrizeLabel)}</h2>
            <p class="hero-preview-panel__intro">Free-to-enter monthly challenge for approved My competitions referrals.</p>
            <ul class="hero-preview-panel__list">
              <li><span>Mechanic</span><strong>Most approved referrals</strong></li>
              <li><span>Review</span><strong>Manual approval required</strong></li>
              <li><span>Privacy</span><strong>No public leaderboard</strong></li>
            </ul>
            <p class="hero-preview-panel__note">No purchase required. Marketing consent is optional.</p>
          </aside>`;
}

function renderPublicReferralSignup() {
  return `<section class="club-section public-referral-card" aria-label="Create a Freehub referral link">
          <div class="public-referral-card__header">
            <div>
              <p class="section-kicker">Quick referral link</p>
              <h2>Get your link without creating a full account</h2>
              <p>Enter a WhatsApp number or email so Freehub can contact you if your referral entries are selected. Your friends can use your link to join Freehub or follow the WhatsApp channel.</p>
            </div>
            <a class="btn btn--whatsapp" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer">Follow on WhatsApp</a>
          </div>
          <form class="public-referral-form" data-public-referral-form>
            <label>
              <span>WhatsApp number or email</span>
              <input type="text" inputmode="email" autocomplete="email tel" maxlength="160" placeholder="082 123 4567 or name@email.com" data-public-referral-contact required />
            </label>
            <label class="club-checkbox-row">
              <input type="checkbox" data-public-referral-terms required />
              <span>I accept the Freehub Refer &amp; Win rules and understand referrals only count after review.</span>
            </label>
            <label class="club-checkbox-row">
              <input type="checkbox" data-public-referral-prize-consent required />
              <span>I understand Freehub may use this contact for campaign administration, abuse prevention, winner contact and airtime fulfilment where applicable.</span>
            </label>
            <label class="club-checkbox-row">
              <input type="checkbox" data-public-referral-marketing />
              <span>I agree to receive Freehub competition updates. This is optional.</span>
            </label>
            <div class="club-form-actions">
              <button class="btn btn--primary" type="submit">Create my referral link</button>
              <p class="club-form-status" data-public-referral-status aria-live="polite"></p>
            </div>
          </form>
          <article class="public-referral-result" data-public-referral-result hidden>
            <div>
              <p class="section-kicker">Your referral code</p>
              <h3 data-public-referral-code>FHXXXXX</h3>
              <p>Saved for <span data-public-referral-contact-masked>your contact</span>. Share this link with friends so Freehub can track the referral source.</p>
            </div>
            <div class="club-copy-row">
              <input type="text" readonly data-public-referral-link aria-label="Your Freehub referral link" />
              <button class="btn btn--secondary" type="button" data-public-referral-action="copy">Copy</button>
              <button class="btn btn--whatsapp" type="button" data-public-referral-action="whatsapp">Share on WhatsApp</button>
              <a class="btn btn--secondary" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer" data-public-referral-channel-link data-public-referral-action="channel">Join channel</a>
            </div>
            <p class="refer-note">For stronger prize eligibility, you can still create a full Freehub account later using the same referral journey.</p>
          </article>
        </section>`;
}

function renderReferTermsSection(section) {
  const paragraphs = (section.paragraphs || [])
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("\n              ");
  const list = Array.isArray(section.list)
    ? `<ul>${section.list.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n                ")}</ul>`
    : "";

  return `<article class="refer-terms__section">
            <h2>${escapeHtml(section.heading)}</h2>
            ${paragraphs}
            ${list}
          </article>`;
}

function renderClubShell({ title, description, canonicalUrl, robots, pageType, body, structuredDataScripts = "" }) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="${escapeAttribute(robots)}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(title)}" />
    <meta property="og:description" content="${escapeAttribute(description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(title)}" />
    <meta name="twitter:description" content="${escapeAttribute(description)}" />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    ${structuredDataScripts}
    ${renderReferWinConfigScript()}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderGoogleTagManagerHead(`{ page_type: ${escapeScript(JSON.stringify(pageType))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: "club" })}
      ${body}
      ${renderSiteFooter({ includeAuthPanel: false })}
    </div>
    <script type="module" src="/shared/club-ui.js?v=${UI_ASSET_VERSION}"></script>
    <script type="module" src="/shared/club-tools.js"></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderClubPreviewPanel() {
  return `<aside class="hero-preview-panel hero-preview-panel--club" aria-label="My competitions preview">
            <p class="hero-preview-panel__eyebrow">Your shortlist</p>
            <h2 class="hero-preview-panel__title">Your competition shortlist</h2>
            <ul class="hero-preview-panel__list">
              <li><span>Interested</span><strong>Save before you enter</strong></li>
              <li><span>Entered</span><strong>Track what you have done</strong></li>
              <li><span>Skipped</span><strong>Clear out weak listings</strong></li>
            </ul>
            <p class="hero-preview-panel__note">Referral records stay pending until a campaign is live.</p>
          </aside>`;
}

function renderOfferSubmissionForm() {
  const categoryOptions = Object.entries(OFFER_CATEGORY_DEFINITIONS)
    .map(([value, definition]) => `<option value="${escapeAttribute(value)}">${escapeHtml(definition.label)}</option>`)
    .join("\n                  ");
  return `<section class="submission-panel submission-panel--offer" aria-labelledby="offerSubmissionTitle">
          <div class="submission-panel__header">
            <p class="section-kicker">Send a private review tip</p>
            <h2 class="anchor-target" id="offerSubmissionTitle">Offer details</h2>
            <p>Complete what you can confirm. Freehub will prepare a structured email that you can review before choosing whether to send it.</p>
          </div>
          <form class="submission-form" data-offer-submission-form>
            <div class="submission-form__grid">
              <label>
                <span>Your relationship to the offer</span>
                <select name="submitterRole" required>
                  <option value="">Select one</option>
                  <option value="customer">Customer or community member</option>
                  <option value="brand">Brand or retailer</option>
                  <option value="agency">Agency or partner</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                <span>Offer type</span>
                <select name="offerType" required>
                  <option value="">Select one</option>
                  <option value="coupon">Coupon code</option>
                  <option value="deal">Deal without a code</option>
                  <option value="unsure">Not sure</option>
                </select>
              </label>
              <label>
                <span>Brand or programme</span>
                <input name="brand" type="text" autocomplete="organization" maxlength="120" required />
              </label>
              <label>
                <span>Offer title</span>
                <input name="offerTitle" type="text" maxlength="180" required />
              </label>
              <label>
                <span>Coupon code <small>(if there is one)</small></span>
                <input name="couponCode" type="text" autocapitalize="characters" autocomplete="off" maxlength="80" />
              </label>
              <label>
                <span>Category</span>
                <select name="category" required>
                  <option value="">Select one</option>
                  ${categoryOptions}
                </select>
              </label>
              <label>
                <span>Official offer URL</span>
                <input name="officialUrl" type="url" inputmode="url" maxlength="500" required />
              </label>
              <label>
                <span>Terms URL <small>(optional)</small></span>
                <input name="termsUrl" type="url" inputmode="url" maxlength="500" />
              </label>
              <label>
                <span>Expiry date <small>(if published)</small></span>
                <input name="expiryDate" type="date" />
              </label>
            </div>
            <label>
              <span>How the saving works</span>
              <textarea name="offerDetails" rows="5" maxlength="1200" required placeholder="Include the discount, minimum spend, eligibility and how it is claimed."></textarea>
            </label>
            <label>
              <span>Extra source or review notes <small>(optional)</small></span>
              <textarea name="notes" rows="3" maxlength="800" placeholder="For example: where you found the official source or the relationship between an agency and brand."></textarea>
            </label>
            <label class="submission-form__consent">
              <input name="submissionConsent" type="checkbox" required />
              <span>I am sharing public offer information for manual review. I will not include customer records, payment details, passwords, one-time PINs, identity documents or private account information.</span>
            </label>
            <div class="submission-form__actions">
              <button class="btn btn--primary" type="submit">Prepare Offer Email</button>
              <p class="submission-form__status" data-contribution-status aria-live="polite"></p>
            </div>
          </form>
          <div class="offer-email-actions" data-email-actions hidden>
            <a class="btn btn--primary" data-email-draft href="mailto:hello@freehub.co.za">Open Email Draft</a>
            <button class="btn btn--secondary" type="button" data-copy-contribution>Copy Offer Details</button>
            <label data-copy-fallback hidden>
              <span>Copy these offer details</span>
              <textarea data-copy-text rows="12" readonly></textarea>
            </label>
          </div>
          <p class="submission-panel__privacy">Nothing is sent when you prepare the email. Your email app sends the information only after you choose Send. If the form is unavailable, email <a href="mailto:hello@freehub.co.za?subject=Coupon%20or%20deal%20for%20Freehub%20review">hello@freehub.co.za</a>.</p>
        </section>`;
}

function renderCompetitionSubmissionEmail() {
  return `<section class="submission-panel" aria-labelledby="competitionSubmissionTitle">
          <div class="submission-panel__header">
            <p class="section-kicker">Submit for review</p>
            <h2 id="competitionSubmissionTitle">Email your competition</h2>
            <p>Send public campaign details to <a href="mailto:hello@freehub.co.za">hello@freehub.co.za</a> for editorial review. Freehub does not accept consumer competition entries here.</p>
          </div>
          <p>Include your company or brand, contact name, competition title, official competition and terms URLs, closing date, prize details, entry method, costs and eligibility requirements, and an approved campaign image link.</p>
          <p><a class="btn btn--primary" href="mailto:hello@freehub.co.za?subject=Competition%20submission%20for%20Freehub">Email your competition</a></p>
          <p class="submission-panel__privacy">This opens your email app. Add the details and choose Send to submit. If no email app opens, compose an email to hello@freehub.co.za in your usual email service. Please do not include customer entries, identity documents, banking details or private winner information. Submission does not guarantee publication.</p>
        </section>`;
}

function getTrustPageResources(page) {
  const categories = Array.isArray(page.resourceCategories) ? page.resourceCategories : [];

  if (categories.length === 0) {
    return [];
  }

  return FREE_RESOURCES.filter((resource) => categories.includes(resource.category));
}

function getTrustPageLastmod(page) {
  const dates = [
    page.dateModified,
    ...getTrustPageResources(page).flatMap((resource) => [
      resource.dateModified,
      resource.lastReviewed,
    ]),
    ...(["free-samples-south-africa", "birthday-freebies"].includes(page.slug)
      ? approvedPublicOpportunities.flatMap((opportunity) => [
          opportunity.lastVerifiedAt,
          opportunity.updatedAt,
        ])
      : []),
  ]
    .map(normalizeIsoDateString)
    .filter(Boolean)
    .sort();

  return dates.length > 0 ? dates[dates.length - 1] : page.datePublished || BUILD_DATE_ISO;
}

function renderTrustChecklist(page) {
  const checklist = Array.isArray(page.checklist) ? page.checklist : [];
  const avoid = Array.isArray(page.avoid) ? page.avoid : [];

  if (checklist.length === 0 && avoid.length === 0) {
    return "";
  }

  return `<section class="free-resource-advice" aria-label="Free resource checks">
          ${renderTrustChecklistPanel(page.checklistTitle || "Before you sign up", checklist, "free-resource-advice__panel--positive")}
          ${renderTrustChecklistPanel(page.avoidTitle || "What to avoid", avoid, "free-resource-advice__panel--warning")}
        </section>`;
}

function renderTrustChecklistPanel(title, items, className) {
  if (!Array.isArray(items) || items.length === 0) {
    return "";
  }

  return `<article class="free-resource-advice__panel ${escapeAttribute(className)}">
            <h2>${escapeHtml(title)}</h2>
            <ul>
              ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n              ")}
            </ul>
          </article>`;
}

function renderTrustFaqSection(faqItems) {
  if (!Array.isArray(faqItems) || faqItems.length === 0) {
    return "";
  }

  return `<section class="detail-faq detail-faq--hub" aria-label="Free resource questions">
          <p class="detail-section-title">Common Questions</p>
          ${faqItems
            .map(
              (item) => `<details>
            <summary>${escapeHtml(item.question)}</summary>
            <p>${escapeHtml(item.answer)}</p>
          </details>`
            )
            .join("\n          ")}
        </section>`;
}

function buildTrustPageFaqStructuredData(faqItems) {
  if (!Array.isArray(faqItems) || faqItems.length === 0) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

function buildTrustPageServiceStructuredData(page, canonicalUrl) {
  if (!page || !page.service) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: page.service.name || page.heading,
    serviceType: page.service.serviceType || "Editorial review",
    description: page.description,
    url: canonicalUrl,
    areaServed: {
      "@type": "Country",
      name: "South Africa",
    },
    audience: page.service.audience
      ? {
          "@type": "BusinessAudience",
          audienceType: page.service.audience,
        }
      : undefined,
    provider: {
      "@type": "Organization",
      name: "Freehub",
      url: `${shared.CANONICAL_ORIGIN}/`,
      email: "hello@freehub.co.za",
    },
  };
}

function getTrustPageUsefulLinks(page) {
  if (Array.isArray(page.links) && page.links.length > 0) {
    return page.links.filter(isEditorialLinkAvailable);
  }

  return [
    { label: "How Freehub works", href: "/about/" },
    { label: "Browse competitions", href: "/" },
    { label: "Competitions ending soon", href: "/competitions-ending-soon/" },
    { label: "Car competitions", href: "/win-a-car/" },
    { label: "Free entry listings", href: "/tag/free-entry/" },
    { label: "Report a competition", href: "/report-a-competition/" },
  ];
}

function isEditorialLinkAvailable(link) {
  if (link.requiresOffers && !OFFERS_ENABLED) return false;
  const route = String(link.href || "").split(/[?#]/)[0];
  if (/^\/(?:deal|coupon)\//.test(route)) {
    return OFFERS_ENABLED && publicOffers.some((offer) => offerData.getOfferPath(offer) === route);
  }
  if (/^\/opportunity\//.test(route)) {
    return OPPORTUNITIES_ENABLED && approvedPublicOpportunities.some((opportunity) => opportunityData.getOpportunityDetailPath(opportunity) === route);
  }
  return true;
}

function renderNotFoundPage() {
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Page Not Found | Freehub</title>
    <meta name="description" content="This Freehub page could not be found. Browse live South African competitions, categories, safety guidance and contact options." />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Page Not Found | Freehub" />
    <meta property="og:description" content="This Freehub page could not be found. Browse live South African competitions, categories, safety guidance and contact options." />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Page Not Found | Freehub" />
    <meta name="twitter:description" content="This Freehub page could not be found. Browse live South African competitions, categories, safety guidance and contact options." />
    <meta name="twitter:image" content="${escapeAttribute(shared.DEFAULT_OG_IMAGE)}" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderGoogleTagManagerHead("{ page_type: '404' }")}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      ${renderModernHero({
        className: "hero--utility hero--not-found",
        mascotPose: "recover",
        eyebrow: "Freehub",
        heading: "Page not found",
        intro: "The page you opened is not available. You can return to live competitions, browse a category, or report a broken link.",
        actions: [
          { label: "Browse Competitions", href: "/competitions/", className: "btn--primary" },
          { label: "Report Link", href: "/report-a-competition/", className: "btn--secondary" },
        ],
        trustItems: ["Current listings remain active", "Helpful routes below", "Broken links can be reported"],
      })}

      <main id="main-content" class="main-content">
        <section class="internal-links" aria-label="Helpful links">
          <p class="internal-links__title">Keep Browsing</p>
          <div class="internal-links__list">
            <a class="internal-links__link" href="/">All competitions</a>
            <a class="internal-links__link" href="/win-a-car/">Car competitions</a>
            <a class="internal-links__link" href="/category/cash/">Cash competitions</a>
            <a class="internal-links__link" href="/category/vouchers/">Voucher competitions</a>
            <a class="internal-links__link" href="/tag/free-entry/">Free entry listings</a>
            <a class="internal-links__link" href="/tag/ending-soon/">Ending soon listings</a>
          </div>
        </section>

        <section class="state-card" aria-label="Report this page">
          <p class="state-card__title">Found a broken link?</p>
          <p class="state-card__text">If a Freehub link sent you here, please report it so the listing can be checked.</p>
          <a class="internal-links__link" href="/report-a-competition/">Report a competition or broken link</a>
        </section>
      </main>

      ${renderSiteFooter()}
    </div>

    <script src="/shared/page-data.js" defer></script>
    <script src="/app.js" defer></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function getFeaturedCompetitions(competitions, n) {
  const PRIORITY_CATEGORIES = ["Vouchers", "Cash", "Cars", "Holidays", "Tech"];

  const scored = competitions.map((c) => ({
    competition: c,
    score:
      (c.isHighValue ? 10 : 0) +
      (PRIORITY_CATEGORIES.includes(c.category) ? PRIORITY_CATEGORIES.length - PRIORITY_CATEGORIES.indexOf(c.category) : 0) +
      (Array.isArray(c.tags) && c.tags.includes("free-entry") ? 3 : 0) +
      (Array.isArray(c.tags) && c.tags.includes("high-value") ? 4 : 0) +
      (Array.isArray(c.tags) && c.tags.includes("ending-soon") ? 5 : 0) +
      (shared.isClosingWithinDays(c.closingDate, 7) ? 5 : 0),
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return new Date(a.competition.closingDate) - new Date(b.competition.closingDate);
  });

  // Prefer category diversity in the top N
  const result = [];
  const usedCategories = new Set();

  for (const { competition } of scored) {
    if (result.length >= n) break;
    if (!usedCategories.has(competition.category)) {
      result.push(competition);
      usedCategories.add(competition.category);
    }
  }

  for (const { competition } of scored) {
    if (result.length >= n) break;
    if (!result.includes(competition)) result.push(competition);
  }

  return result;
}

function getEndingSoonCompetitions(competitions, n) {
  return competitions
    .filter((c) => shared.isCompetitionEntryOpen(c))
    .sort((a, b) => shared.getCalendarDay(a.closingDate) - shared.getCalendarDay(b.closingDate))
    .slice(0, n);
}

function buildHowToEnterSteps(competition) {
  const type = (competition.entryType || "").toLowerCase();
  const brand = competition.brand || "the brand";
  const date = shared.formatDate(competition.closingDate);
  const tags = Array.isArray(competition.tags) ? competition.tags : [];
  const purchaseRequired = competition.purchaseRequired === true || tags.includes("purchase-required");

  if (type.includes("app")) {
    return [
      `Download or open the ${brand} app on your smartphone.`,
      "Log in or create your account if you don't have one.",
      `Navigate to the competition or promotions section and find this offer.`,
      purchaseRequired
        ? "Make the qualifying purchase or complete the required action to unlock your entry."
        : "Tap the entry tile and follow the in-app prompts to submit your entry.",
      "Confirm your entry has been submitted successfully.",
      `Competition closes ${date}. Winners will be notified via the app or email.`,
    ];
  }

  if (type.includes("sms")) {
    return [
      purchaseRequired
        ? `Purchase the qualifying product(s) from a participating ${brand} store.`
        : "Obtain your entry reference as per the competition terms.",
      "Keep your till slip or entry reference number safe.",
      "Compose an SMS with the required keyword and/or reference number as instructed.",
      "Send your SMS to the competition shortcode displayed in-store or on promotional material.",
      "Standard SMS rates apply. You will receive a confirmation SMS if your entry is valid.",
      `Entries close ${date}.`,
    ];
  }

  if (type.includes("in-store")) {
    return [
      `Visit a participating ${brand} store near you.`,
      purchaseRequired
        ? "Make the qualifying purchase as specified in the competition terms."
        : "Pick up an entry form at the customer service desk or till point.",
      "Complete the entry form with your details and, if required, attach your till slip.",
      "Drop your entry into the competition box in-store or hand it to a cashier.",
      "Keep a copy of your till slip as proof of your entry.",
      `Competition closes ${date}.`,
    ];
  }

  // Default: Online
  return [
    `Visit the official ${brand} competition page using the link below.`,
    "Complete the online entry form with your personal details.",
    purchaseRequired
      ? "Ensure you have made the qualifying purchase and have your proof of purchase ready."
      : "No purchase is necessary to enter — simply fill in and submit the form.",
    "Submit your entry before the closing date.",
    "Check your email for an entry confirmation.",
    `Competition closes ${date}.`,
  ];
}

function renderCompetitionDetailHero({ competition, heroTitle, heroSubline, formattedDate, expired, promotionEndedEarly }) {
  return `<header class="hero hero--competition-modern hero--compact"><h1 id="pageTitle">${escapeHtml(heroTitle)}</h1><p class="hero__text">${escapeHtml(heroSubline)}</p><p class="hero__closing">${promotionEndedEarly ? "Official terms date:" : expired ? "Closed" : "Closes"} ${escapeHtml(formattedDate)}</p>${renderUpdatedNotice()}</header>`;
}

function renderCompetitionDetailMedia(competition, imageUrl, altText = competition.title) {
  const hasSpecificVisual = isSpecificCompetitionVisual(competition);
  const mediaLayoutClass = getCompetitionMediaLayoutClass(competition);
  const imageMarkup = renderCompetitionImageStage(
    imageUrl,
    altText,
    "lazy",
    false
  );
  const mediaClass = hasSpecificVisual
    ? `competition-detail__media competition-detail__media--specific${mediaLayoutClass}`
    : "competition-detail__media";
  const placeholderMarkup = renderCompetitionVisualPlaceholder(competition, "competition-detail__placeholder");

  return `<div class="${mediaClass}">
            ${placeholderMarkup}
            ${imageMarkup}
          </div>`;
}

function isSpecificCompetitionVisual(competition) {
  return Boolean(competition && (competition.image || competition.imageFallback || getBrandAssociatedImage(competition)));
}

function renderCompetitionPage(competition, allCompetitions, generatedBrandSlugs = []) {
  const slug = shared.getCompetitionSlug(competition);
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/competition/${slug}/`;
  const formattedDate = shared.formatDate(competition.closingDate);
  const heroImage = getCompetitionVisualUrl(competition);
  const ogImage = getMetadataImageUrl(competition);
  const expired = shared.isExpiredCompetition(competition);
  const promotionEndedEarly = shared.isEditorialPromotionEnded(competition);
  const confirmedResult = expired && shared.hasVerifiedCompetitionResult(competition);
  const adsAllowed = shared.competitionAllowsAds(competition);
  const adScriptMarkup = adsAllowed ? GUEST_ADS_SCRIPT : "";
  const fallbackDescription = promotionEndedEarly
    ? "FreeHub has stopped promoting this competition because its closing hour is ambiguous. The official terms date is retained; check the promoter for confirmation."
    : expired
    ? `${competition.title} closed on ${formattedDate}. View the archived details, browse live competitions on FreeHub and follow our WhatsApp channel for updates.`
    : shared.buildCompetitionDescription(competition);
  const description = buildCompetitionSeoDescription(competition, expired, fallbackDescription);
  const pageTitle = promotionEndedEarly ? `${competition.title} | FreeHub promotion ended` : buildCompetitionSeoTitle(competition, expired);
  const relatedCompetitions = getRelatedCompetitions(competition, allCompetitions);

  const categorySlug = shared.CATEGORY_SLUGS.find(
    (key) => shared.CATEGORY_COPY[key].category === competition.category
  );
  const categoryPath = categorySlug
    ? normalizeStaticPath(shared.getCategoryRoute(competition.category))
    : "/";
  const heroTitle = confirmedResult
    ? `${competition.title} -- Winner Confirmed`
    : promotionEndedEarly ? `${competition.title} -- FreeHub promotion ended`
    : expired
      ? `${competition.title} -- Competition Closed`
      : competition.title;
  const indexable = shared.isActiveCompetition(competition) || shared.isIndexableClosedCompetition(competition);
  const robotsDirective = indexable ? "index, follow, max-image-preview:large" : "noindex, follow";
  const archivedReview = archiveSourceReviews[competition.id];
  const sourceReview = expired && archivedReview?.reviewedAt <= shared.getReferenceDate() ? archivedReview : undefined;
  const unavailableUrls = sourceReview?.unavailableUrls || [];
  const sourceUrl = getOfficialSourceUrl(competition);
  const officialSourceUrl = unavailableUrls.includes(sourceUrl) ? "" : sourceUrl;
  const termsUrl = unavailableUrls.includes(competition.termsUrl) ? "" : competition.termsUrl;
  const officialSource = getOfficialSourceDomain(competition);
  const lastChecked = formatOptionalDate(competition.lastChecked);

  const closingSoonBadge = !expired && shared.isClosingSoon(competition.closingDate)
    ? '<span class="badge badge--closing">&#x1F525; Closing Soon</span>'
    : "";
  const brandBadge = competition.brand
    ? `<span class="badge badge--category">${escapeHtml(competition.brand)}</span>`
    : "";
  const entryStepsMarkup = buildHowToEnterSteps(competition);
  const tagsMarkup = (competition.tags || []).length > 0
    ? `<div class="competition-detail__tags">
              ${competition.tags.map(tag => `<span class="badge badge--tag">${escapeHtml(tag)}</span>`).join(' ')}
            </div>`
    : "";
  const heroSubline = expired
    ? (competition.brand ? `Archived ${competition.brand} competition` : "Archived competition")
    : buildCompetitionHeroSubline(competition);
  const imageAltText = buildCompetitionImageAltText(competition, expired);
  const closingSoon = shared.isClosingSoon(competition.closingDate);
  const outPath = shared.getOutPath(competition) + "/";
  const ctaLabel = getDetailCtaLabel(competition);
  const automaticEntry = isAutomaticEntryCompetition(competition);
  const ctaAttributes = renderDetailCtaDataAttributes(competition, outPath, officialSource);
  const detailFactsMarkup = renderCompetitionDetailFacts(
    competition,
    formattedDate,
    officialSource,
    officialSourceUrl,
    closingSoon,
    expired,
    termsUrl
  );
  const breadcrumbMarkup = renderCompetitionBreadcrumb(competition, categorySlug, categoryPath);
  const trustStripMarkup = renderCompetitionTrustStrip(competition, officialSource, lastChecked);
  const beforeYouEnterMarkup = expired ? "" : renderBeforeYouEnterBlock(competition);
  const brandPrizeContextMarkup = expired ? "" : renderBrandPrizeContextSection(competition);
  const entryCostEligibilityMarkup = expired ? "" : renderEntryCostEligibilityNotes(competition);
  const officialEntryAccountsMarkup = expired ? "" : renderOfficialEntryAccounts(competition);
  const sourceBlockMarkup = renderCompetitionSourceBlock(officialSource, officialSourceUrl, termsUrl, lastChecked, expired, sourceReview);
  const resultConfirmationMarkup = renderCompetitionResultConfirmation(competition);
  const faqItems = buildCompetitionFaqItems(competition, officialSource, ctaLabel, expired, promotionEndedEarly);
  const faqMarkup = renderCompetitionFaq(faqItems);
  const authPanelMarkup = expired ? "" : renderCompetitionAuthPanel(competition, slug, canonicalUrl);

  const relatedCardsMarkup = relatedCompetitions.map((c) => renderCompetitionCard(c)).join("\n            ");
  const relatedSection = relatedCardsMarkup
    ? `<section class="competition-section" aria-label="Related Competitions">
          <div class="internal-links">
            <p class="internal-links__title">${expired ? "Current competitions you may like" : "Related Competitions"}</p>
          </div>
          <div class="competition-grid">
            ${relatedCardsMarkup}
          </div>
        </section>`
    : "";

  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${shared.CANONICAL_ORIGIN}/` },
      ...(categorySlug
        ? [{ "@type": "ListItem", position: 2, name: competition.category, item: `${shared.CANONICAL_ORIGIN}${categoryPath}` }]
        : []),
      { "@type": "ListItem", position: categorySlug ? 3 : 2, name: competition.title },
    ],
  };
  const webPageData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: heroTitle,
    description,
    url: canonicalUrl,
    inLanguage: "en-ZA",
    ...(confirmedResult ? { dateModified: competition.resultCheckedAt } : {}),
    isPartOf: {
      "@type": "WebSite",
      name: "FreeHub",
      url: `${shared.CANONICAL_ORIGIN}/`,
    },
    about: {
      "@type": "Thing",
      name: `${competition.category} competition`,
    },
  };
  const faqStructuredData = faqItems.length > 0
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqItems.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      }
    : null;
  const faqStructuredDataScript = faqStructuredData
    ? `<script id="structured-data-faq" type="application/ld+json">${escapeScript(JSON.stringify(faqStructuredData))}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeAttribute(description)}" />
    <meta name="robots" content="${robotsDirective}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(promotionEndedEarly ? `${competition.title} FreeHub promotion ended` : confirmedResult ? `${competition.title} Winner Confirmed` : expired ? `${competition.title} Closed` : competition.title)}" />
    <meta property="og:description" content="${escapeAttribute(description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(promotionEndedEarly ? `${competition.title} FreeHub promotion ended` : confirmedResult ? `${competition.title} Winner Confirmed` : expired ? `${competition.title} Closed` : competition.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(description)}" />
    <meta name="twitter:image" content="${escapeAttribute(ogImage)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(webPageData))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(breadcrumbData))}</script>
    ${faqStructuredDataScript}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref(RELATIVE_ASSET_PATH))}" />
    ${adScriptMarkup}
    ${renderGoogleTagManagerHead(`{ page_type: 'competition', competition_slug: ${escapeScript(JSON.stringify(slug))}, competition_category: ${escapeScript(JSON.stringify(competition.category))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body data-detail-closing-date="${escapeAttribute(shared.getEffectiveCompetitionEndDate(competition))}"${competition.closingAt !== undefined ? ` data-detail-closing-at="${escapeAttribute(competition.closingAt)}"` : ""} data-detail-editorial-cutoff="${shared.getEffectiveCompetitionEndDate(competition) !== competition.closingDate}" data-freehub-ad-surface="${expired ? "archive" : "none"}">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: shared.isVerifiedPaidEntryCompetition(competition) ? "paid-entry" : "competitions" })}
      ${renderCompetitionDetailHero({
        competition,
        heroTitle,
        heroSubline,
        formattedDate,
        closingSoon,
        expired,
        promotionEndedEarly,
        outPath,
        ctaAttributes,
        ctaLabel,
        heroImage,
      })}

      <main id="main-content" class="main-content">
        ${breadcrumbMarkup}

        ${expired ? `<section class="state-card closed-competition-promo" aria-label="${promotionEndedEarly ? "FreeHub promotion ended" : "Competition closed"}">
          <p class="state-card__title">${promotionEndedEarly ? "FreeHub has stopped promoting this competition." : "This competition has closed."}</p>
          <p class="state-card__text">Looking for your next chance to win? Visit the FreeHub homepage to see which competitions are live now.</p>
          <p class="state-card__text">Find your next competition through our WhatsApp channel. Tap Follow, then turn on the notification bell for alerts when we post.</p>
          <div class="hero__actions">
            <a class="btn btn--primary" href="/">See live competitions</a>
            <a class="btn btn--whatsapp" href="${escapeAttribute(WHATSAPP_CHANNEL_URL)}" target="_blank" rel="noopener noreferrer" data-whatsapp-placement="closed-competition">Follow on WhatsApp</a>
          </div>
          <p class="state-card__text">${promotionEndedEarly ? `The closing hour is ambiguous. FreeHub recommended entering by ${shared.formatDate(shared.getEffectiveCompetitionEndDate(competition))} and retains the official ${formattedDate} date as a reference. Check the promoter for confirmation.` : confirmedResult ? "The promoter has published an official winner announcement, which Freehub has checked and summarised below." : "This Freehub page is kept as an archive to help users confirm the prize, brand, closing date and official source. Browse current competitions below."}</p>
        </section>` : ""}

        <article class="competition-detail" aria-label="${escapeAttribute(competition.title)}">
          <div class="competition-detail__body">
            ${renderCompetitionQuickAnswer(competition, expired)}${resultConfirmationMarkup ? `\n            ${resultConfirmationMarkup}` : ""}
            <section class="detail-decision" aria-label="Deadline, cost and eligibility"><dl><div><dt>Closing date</dt><dd>${escapeHtml(formattedDate)}${competition.closingTimeLabel ? ` · ${escapeHtml(competition.closingTimeLabel)}` : ""}<span data-urgency-date="${escapeAttribute(competition.closingDate)}"></span></dd></div><div><dt>Cost</dt><dd>${escapeHtml(competition.entryCostSummary || competition.entryFeeLabel || shared.getEntryCostLabel(competition))}</dd></div><div><dt>Eligibility</dt><dd>${escapeHtml(competition.eligibilitySummary || competition.eligibility || "Check the official promoter rules")}</dd></div></dl></section>
            ${expired ? renderExpiredCompetitionActions(competition, categorySlug, generatedBrandSlugs, officialSourceUrl, promotionEndedEarly) : `<a class="competition-detail__cta" data-active-entry${competition.closingAt !== undefined ? ` hidden data-entry-path="${escapeAttribute(outPath)}"` : ` href="${escapeAttribute(outPath)}"`} target="_blank" rel="noopener noreferrer" ${ctaAttributes}>${escapeHtml(ctaLabel)}</a><p class="competition-detail__cta-note"${competition.closingAt !== undefined ? " hidden" : ""}>You will leave Freehub for the official promoter. Freehub does not collect your entry.</p>${competition.closingAt !== undefined ? '<noscript><p>Check the stated closing time and the official terms below. The entry button requires JavaScript to confirm that entries are still open.</p></noscript>' : ""}`}
            ${expired ? "" : `<section class="state-card" data-runtime-closed hidden aria-label="Promotion status"><h2>${competition.editorialActiveUntil ? "FreeHub promotion has ended." : "This competition has closed."}</h2><p>${competition.editorialActiveUntil ? "FreeHub stops promotion before the ambiguous closing hour. The official terms date remains above; check the promoter for confirmation." : "These are archived details. Confirm current information with the promoter."}</p>${renderExpiredCompetitionActions(competition, categorySlug, generatedBrandSlugs, officialSourceUrl, Boolean(competition.editorialActiveUntil))}</section>`}
            ${expired ? "" : renderWhatsAppChannelCta(null, { compact: true, placement: "competition-detail" })}
            ${renderCompetitionDetailMedia(competition, heroImage, imageAltText)}
            ${renderEditorialImageDisclosure(competition, unavailableUrls)}
            ${expired ? "" : renderCompetitionVideoFeature(competition)}
            ${entryStepsMarkup}
            ${detailFactsMarkup}
            ${officialEntryAccountsMarkup}
            ${beforeYouEnterMarkup}
            ${authPanelMarkup}
            <div class="competition-detail__summary">
              <p>${escapeHtml(description)}</p>
            </div>
            ${brandPrizeContextMarkup}
            ${editorialSections.renderListingDetails(listingEditorialDetails[competition.id])}
            ${tagsMarkup}
            ${trustStripMarkup}
            ${sourceBlockMarkup}
            ${faqMarkup}
            <a
              class="competition-detail__whatsapp"
              href="https://wa.me/?text=${encodeURIComponent(expired ? `View the archived ${competition.title} competition on Freehub - ${canonicalUrl}` : automaticEntry ? `View the ${competition.title} automatic-entry details on Freehub - ${canonicalUrl}` : `Enter the ${competition.title} competition - ${canonicalUrl}`)}"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Share on WhatsApp"
            >
              Share on WhatsApp
            </a>
          </div>
        </article>

        ${expired ? renderClosedCompetitionLinks(competition) : ""}
        <nav class="category-nav" aria-label="Competition categories">
          ${CATEGORY_LINKS.map((link) => renderNavLink(link, "/competition/")).join("\n          ")}
        </nav>

        <section class="popular-searches" aria-label="Popular searches">
          <p class="popular-searches__title">Popular Searches</p>
          <div class="popular-searches__links">
            ${TAG_LINKS.map((link) => renderPopularLink(link, "/competition/")).join("\n            ")}
          </div>
        </section>

        ${renderCompetitionInternalLinks(competition, categoryPath, generatedBrandSlugs)}
        ${renderRelatedOffersForCompetition(competition)}
        ${renderDatacostPromo({
          placement: `competition-${slug}`,
          compact: true,
          ussd: isTelecomOrMobileCompetition(competition),
        })}

        ${relatedSection}

        ${competition.brand ? `<section class="internal-links" aria-label="More from ${escapeAttribute(competition.brand)}">
          <p class="internal-links__title">More from ${escapeHtml(competition.brand)}</p>
          <div class="internal-links__list">
            <a class="internal-links__link" href="${escapeAttribute(categoryPath)}">Browse ${escapeHtml(competition.category)} competitions</a>
          </div>
        </section>` : ""}

      </main>

      ${renderSiteFooter()}
    </div>

    <script src="${RELATIVE_ASSET_PATH}shared/page-data.js" defer></script>
    <script src="${RELATIVE_ASSET_PATH}app.js" defer></script>
    <script type="module" src="${RELATIVE_ASSET_PATH}shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderCompetitionAuthPanel(competition, slug, canonicalUrl) {
  return `<section
              class="competition-auth"
              data-freehub-auth
              data-competition-id="${escapeAttribute(slug)}"
              data-competition-slug="${escapeAttribute(slug)}"
              data-competition-title="${escapeAttribute(competition.title)}"
              data-competition-brand="${escapeAttribute(competition.brand || "")}"
              data-competition-category="${escapeAttribute(competition.category)}"
              data-competition-closing-date="${escapeAttribute(competition.closingDate || "")}"
              data-competition-path="${escapeAttribute(canonicalUrl)}"
              aria-label="Optional Freehub account actions"
              hidden
            >
              <div class="competition-auth__copy">
                <p class="competition-auth__title">Optional: save this competition</p>
                <p class="competition-auth__text" data-auth-user>Sign in to save this listing or get alerts. Browsing and entry links stay open.</p>
              </div>
              <div class="competition-auth__actions">
                <button class="competition-auth__button" type="button" data-auth-action="save">Sign in to save</button>
                <button class="competition-auth__button competition-auth__button--secondary" type="button" data-auth-action="alerts">Get competition alerts</button>
                <button class="competition-auth__button competition-auth__button--ghost" type="button" data-auth-action="ignore">Sign in to hide</button>
                <button class="competition-auth__link" type="button" data-auth-action="signin">Sign in to save</button>
                <button class="competition-auth__link" type="button" data-auth-action="signout" hidden>Sign out</button>
              </div>
              <p class="competition-auth__status" data-auth-status aria-live="polite"></p>
            </section>`;
}

function renderCompetitionBreadcrumb(competition, categorySlug, categoryPath) {
  const categoryLink = categorySlug
    ? `<a href="${escapeAttribute(categoryPath)}">${escapeHtml(competition.category)}</a>`
    : `<span>${escapeHtml(competition.category)}</span>`;

  return `<nav class="breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <span aria-hidden="true">/</span>
          ${categoryLink}
          <span aria-hidden="true">/</span>
          <span aria-current="page">${escapeHtml(competition.title)}</span>
        </nav>`;
}

function renderCompetitionTrustStrip(competition, officialSource, lastChecked) {
  const items = [];

  if (shared.isVerifiedPaidEntryCompetition(competition)) {
    items.push("Verified paid-entry listing");
  }

  if (competition.verificationStatus === "published") {
    items.push("Verified listing");
  }

  if (lastChecked) {
    items.push(`Last checked: ${lastChecked}`);
  }

  if (officialSource) {
    items.push(`Official source: ${officialSource}`);
  }

  if (items.length === 0) {
    return "";
  }

  return `<div class="detail-trust-strip" aria-label="Listing trust details">
              ${items.map((item) => `<span>${escapeHtml(item)}</span>`).join("\n              ")}
              <a href="/about/">How Freehub checks and lists competitions</a>
            </div>`;
}

function hasPurchaseRequiredSignal(competition) {
  const tags = Array.isArray(competition && competition.tags) ? competition.tags : [];
  const entryCostType = String((competition && competition.entryCostType) || "").toLowerCase();

  return (
    competition &&
    (competition.purchaseRequired === true ||
      entryCostType === "purchase-required" ||
      tags.includes("purchase-required") ||
      tags.includes("till-slip") ||
      tags.includes("till-slip-required") ||
      tags.includes("qualifying-products"))
  );
}

function hasPaidEntrySignal(competition) {
  const tags = Array.isArray(competition && competition.tags) ? competition.tags : [];
  const entryCostType = String((competition && competition.entryCostType) || "").toLowerCase();

  return (
    competition &&
    (entryCostType === "paid-entry" ||
      Number(competition.entryFeeAmount) > 0 ||
      tags.includes("paid-entry") ||
      tags.includes("raffle"))
  );
}

function renderBeforeYouEnterBlock(competition) {
  const costLabel = shared.getEntryCostLabel(competition);
  const entryCostType = String(competition.entryCostType || "").toLowerCase();
  const entryChannel = String(competition.entryChannel || competition.entryType || "").toLowerCase();
  const helpLinks = [
    { label: "How to enter safely", href: "/how-to-enter-competitions-safely/" },
    { label: "Spot scam competitions", href: "/how-to-spot-a-scam-competition/" },
  ];
  const items = [
    "Read the official promoter terms before entering.",
    "Make sure the page you enter on belongs to the official promoter.",
    "Confirm the closing date on the official terms or promoter page.",
    "Freehub lists this competition but does not run it or collect your entry.",
  ];

  if (hasPurchaseRequiredSignal(competition)) {
    items.push("Keep your receipt or proof of purchase.");
    helpLinks.push({ label: "Purchase required guide", href: "/purchase-required-competitions-explained/" });
    if (competition.requiredProduct) {
      items.push("Check the qualifying products and participating stores.");
    }
    if (competition.minimumSpend || competition.minimumSpendAmount) {
      items.push("Confirm the minimum spend before buying.");
    }
  }

  if (hasPaidEntrySignal(competition) || costLabel === "Paid entry") {
    if (shared.isVerifiedPaidEntryCompetition(competition)) {
      items.push("This listing passed Freehub's additional paid-entry evidence review.");
    }
    items.push("Check the ticket price and official payment flow.");
    items.push("Only buy through the official promoter or ticketing page.");
    if (competition.paidEntryRegulatoryReference) {
      items.push(`Check the promoter's stated regulatory reference: ${competition.paidEntryRegulatoryReference}.`);
    }
    helpLinks.push({ label: "Paid entry guide", href: "/paid-entry-competitions-explained/" });
  }

  if (/sms|ussd|whatsapp/.test(entryChannel)) {
    items.push("Use only the official number or code shown by the promoter.");
    items.push("Standard network or data rates may apply.");
  }

  if (competition.category === "Cars" || competition.driverLicenceRequired) {
    items.push("Check whether a valid driver's licence or nominated driver is required.");
  }

  return `<section class="detail-checklist" aria-label="Before you enter">
              <p class="detail-section-title">Before you enter</p>
              <p>Check the promoter's official terms, closing date and entry requirements before entering. Freehub summarises competitions to help users compare them, but the promoter's official page is the source of truth.</p>
              <ul>
                ${items.slice(0, 8).map((item) => `<li>${escapeHtml(item)}</li>`).join("\n                ")}
              </ul>
              <div class="internal-links__list">
                ${helpLinks
                  .map(
                    (link) =>
                      `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
                  )
                  .join("\n                ")}
              </div>
            </section>`;
}

function buildCompetitionSeoTitle(competition, expired) {
  if (expired && shared.hasVerifiedCompetitionResult(competition)) {
    return `${competition.title} Winner Confirmed | Freehub`;
  }

  if (expired && competition.archiveSeoTitle) {
    return competition.archiveSeoTitle;
  }

  if (!expired && competition.seoTitle) {
    return competition.seoTitle;
  }

  return expired
    ? `${competition.title} Closed | Current Alternatives on Freehub`
    : `${competition.title} | ${competition.brand} Competition in South Africa | Freehub`;
}

function buildCompetitionSeoDescription(competition, expired, fallbackDescription) {
  if (expired && shared.hasVerifiedCompetitionResult(competition)) {
    return competition.resultSummary;
  }

  if (expired && competition.archiveSeoDescription) {
    return competition.archiveSeoDescription;
  }

  if (!expired && competition.seoDescription) {
    return competition.seoDescription;
  }

  if (expired) {
    return fallbackDescription;
  }

  const prize = competition.prizeName || competition.prize || shared.getPrizeCue(competition);
  const pieces = [
    `See the ${competition.title}`,
    prize ? `including ${prize} prize details` : "including prize details",
    competition.closingDate ? "closing date" : "",
    competition.eligibilitySummary || competition.eligibility ? "eligibility notes" : "",
    "and the official terms",
  ].filter(Boolean);

  return `${pieces.join(", ")}.`;
}

function renderCompetitionQuickAnswer(competition, expired = false) {
  const quickAnswer = expired ? competition.archiveQuickAnswer : competition.quickAnswer;

  if (!quickAnswer) {
    return "";
  }

  return `<section class="detail-context detail-context--quick-answer" aria-labelledby="quick-answer-heading">
              <h2 class="detail-section-title" id="quick-answer-heading">Quick answer</h2>
              <p>${escapeHtml(quickAnswer)}</p>
            </section>`;
}

function buildCompetitionHeroSubline(competition) {
  const parts = [
    competition.region === "International"
      ? "International competition open to eligible South Africans"
      : competition.brand ? `${competition.brand} competition in South Africa` : "Competition in South Africa",
    competition.category,
  ].filter(Boolean);

  return parts.join(" - ");
}

function buildCompetitionImageAltText(competition, expired = false) {
  if (listingImages[competition.id]) return listingImages[competition.id].alt;
  const parts = [
    competition.title,
    competition.prizeName || competition.prize,
    competition.category ? `${competition.category} competition` : "",
    expired ? "closed archive page" : "Freehub listing",
  ].filter(Boolean);

  return parts.join(" - ");
}

function renderEntryCostEligibilityNotes(competition) {
  const notes = [
    competition.entryCostSummary ? { label: "Entry cost note", value: competition.entryCostSummary } : null,
    competition.eligibilitySummary ? { label: "Eligibility note", value: competition.eligibilitySummary } : null,
  ].filter(Boolean);

  if (notes.length === 0) {
    return "";
  }

  return `<section class="detail-context detail-context--notes" aria-labelledby="entry-notes-heading">
              <h2 class="detail-section-title" id="entry-notes-heading">Entry cost and eligibility notes</h2>
              ${notes.map((note) => `<p><strong>${escapeHtml(note.label)}:</strong> ${escapeHtml(note.value)}</p>`).join("\n              ")}
            </section>`;
}

function renderBrandPrizeContextSection(competition) {
  const paragraphs = [competition.brandContext, competition.prizeContext].filter(Boolean);
  if (!paragraphs.length) return "";
  return `<section class="detail-context" aria-label="Brand and competition context">
    <h2 class="detail-section-title">About this competition</h2>
    ${paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("\n")}
  </section>`;
}

function renderCompetitionSourceBlock(officialSource, officialSourceUrl, termsUrl, lastChecked, expired, sourceReview) {
  const sourceLabel = expired ? "View archived official terms/source" : "View official terms";
  const termsMarkup = termsUrl
    ? `<p><strong>Terms and conditions:</strong> <a href="${escapeAttribute(termsUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(sourceLabel)}</a></p>`
    : sourceReview ? "" : "<p><strong>Terms and conditions:</strong> Check the official promoter page for full terms.</p>";
  const sourceMarkup = officialSourceUrl
    ? `<p><strong>Official source:</strong> <a href="${escapeAttribute(officialSourceUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(officialSource)}</a></p>`
    : `<p><strong>Original official source:</strong> ${escapeHtml(officialSource)}</p>`;
  const archiveNote = sourceReview
    ? `<p>FreeHub could not verify a working link to the original campaign rules on ${escapeHtml(formatOptionalDate(sourceReview.reviewedAt))}.</p>`
    : "";
  const contextMarkup = sourceReview?.contextUrl
    ? `<p><a href="${escapeAttribute(sourceReview.contextUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(sourceReview.contextLabel)}</a></p>`
    : "";

  return `<section class="detail-source" aria-labelledby="source-terms-heading">
              <h2 class="detail-section-title" id="source-terms-heading">Source and terms</h2>
              ${sourceMarkup}
              ${termsMarkup}${archiveNote ? `
              ${archiveNote}${contextMarkup ? `
              ${contextMarkup}` : ""}` : ""}
              ${lastChecked ? `<p><strong>Last checked:</strong> ${escapeHtml(lastChecked)}</p>` : ""}
              <p><strong>Report an issue:</strong> <a href="/report-a-competition/">Tell Freehub about a broken, expired or suspicious listing</a></p>
            </section>`;
}

function renderCompetitionResultConfirmation(competition) {
  if (!shared.hasVerifiedCompetitionResult(competition)) {
    return "";
  }

  const fulfilmentCopy = competition.resultFulfilmentStatus === "fulfilled"
    ? "The promoter's announcement confirms that prize fulfilment was completed."
    : "The promoter confirms the winner and prize; it does not confirm completed prize fulfilment.";

  return `<section class="detail-context" aria-labelledby="winner-result-heading">
              <h2 class="detail-section-title" id="winner-result-heading">Winner confirmed</h2>
              <p>${escapeHtml(competition.resultSummary)}</p>
              <p><strong>Winner named by the promoter:</strong> ${escapeHtml(competition.winnerDisplayName)}</p>
              <p><strong>Confirmed prize:</strong> ${escapeHtml(competition.resultPrize)}</p>
              <p><strong>Fulfilment status:</strong> ${escapeHtml(fulfilmentCopy)}</p>
              <p><a href="${escapeAttribute(competition.resultSourceUrl)}" rel="nofollow noopener" target="_blank">Read the official winner announcement</a></p>
              <p><strong>Result checked:</strong> ${escapeHtml(formatOptionalDate(competition.resultCheckedAt))}</p>
            </section>`;
}

function buildCompetitionFaqItems(competition, officialSource, ctaLabel, expired = false, promotionEndedEarly = false) {
  const items = [];
  const costLabel = shared.getEntryCostLabel(competition);
  const automaticEntry = isAutomaticEntryCompetition(competition);

  if (promotionEndedEarly) return [
    {
      question: "Why has FreeHub stopped promoting this competition?",
      answer: `The closing hour is ambiguous. FreeHub recommended entering by ${shared.formatDate(shared.getEffectiveCompetitionEndDate(competition))}; the official terms date remains ${shared.formatDate(competition.closingDate)}.`,
    },
    {
      question: "Is entry still available from the promoter?",
      answer: "FreeHub has stopped showing entry links. Check the promoter for confirmation of the exact closing time and availability.",
    },
  ];

  if (expired) {
    const confirmedResultItems = shared.hasVerifiedCompetitionResult(competition)
      ? [
          {
            question: `Who won the ${competition.title}?`,
            answer: `${competition.winnerDisplayName} was named as the winner by the official promoter. The confirmed prize was ${competition.resultPrize}.`,
          },
          {
            question: "Has Freehub confirmed that the prize was delivered?",
            answer: competition.resultFulfilmentStatus === "fulfilled"
              ? "The official promoter source confirms that the prize was fulfilled."
              : "No. The official promoter source confirms the winner and prize, but Freehub has not seen official confirmation that fulfilment is complete.",
          },
        ]
      : [];

    return [
      ...confirmedResultItems,
      {
        question: "Is this competition still open?",
        answer: "No. This competition has closed and is kept on Freehub as an archive page.",
      },
      {
        question: "Can I still enter this competition?",
        answer: "No. Freehub does not show an enter button for closed competitions. Browse current competitions instead.",
      },
      {
        question: "Where can I find current competitions like this?",
        answer: `Use the current competitions, category and related listings on this page to find active South African competitions${competition.category ? ` in ${competition.category}` : ""}.`,
      },
      {
        question: "Why does Freehub keep closed competition pages?",
        answer: "Freehub keeps useful closed pages so users can confirm the prize, brand, closing date and official source after a competition has ended.",
      },
    ];
  }

  if (competition.entryCostType || typeof competition.purchaseRequired === "boolean" || competition.entryFeeLabel) {
    items.push({
      question: "Is this competition free to enter?",
      answer: buildFreeEntryAnswer(competition, costLabel),
    });
  }

  if (typeof competition.purchaseRequired === "boolean" || competition.requiredProduct || competition.minimumSpend) {
    items.push({
      question: "Do I need to buy something to enter?",
      answer: buildPurchaseRequirementAnswer(competition),
    });
  }

  if (officialSource && automaticEntry) {
    items.push({
      question: "Is there a separate competition entry form?",
      answer: `No. Eligible participants are entered automatically after completing the qualifying action in the official terms. Use ${officialSource} to check the membership, benefit and competition conditions.`,
    });
  } else if (officialSource) {
    items.push({
      question: "Where do I enter?",
      answer: `Use the official entry link on this page to enter on ${officialSource}.`,
    });
  }

  if (competition.driverLicenceRequired) {
    items.push({
      question: "Do I need a driver's licence?",
      answer: buildDriverLicenceAnswer(competition),
    });
  }

  items.push({
    question: "Is this competition run by Freehub?",
    answer: "No. Freehub lists the competition and links to the official promoter. Freehub does not run the competition or collect your entry.",
  });

  return items.slice(0, 5);
}

function buildFreeEntryAnswer(competition, costLabel) {
  if (competition.entryCostSummary) return competition.entryCostSummary;

  if (competition.purchaseRequired === true) {
    return "No. This listing requires a qualifying purchase before entry. There may be no separate entry fee, but it is not a free-entry competition.";
  }

  if (costLabel === "Paid entry") {
    return `No. This listing uses paid entry${competition.entryFeeLabel ? ` (${competition.entryFeeLabel})` : ""}.`;
  }

  if (costLabel === "SMS/data rates may apply") {
    return "There may be no purchase requirement shown, but SMS, USSD or data rates may apply. Check the promoter's terms before entering.";
  }

  if (costLabel === "App required") {
    return "Entry appears to require the official app. Check the app and promoter terms for any costs or account requirements.";
  }

  if (costLabel === "Account required") {
    return "No unrestricted free entry. An eligible account, client relationship or qualifying account action is required; check the official terms for the exact conditions.";
  }

  if (costLabel === "Membership required") {
    return "No unrestricted free entry. Eligible membership and the promoter's membership conditions are required.";
  }

  if (costLabel === "Free entry") {
    return "This listing is marked as free entry based on the available Freehub data. Always confirm the latest terms on the official promoter page.";
  }

  return "The entry cost is unclear from the available data. Check the official promoter page before entering.";
}

function buildPurchaseRequirementAnswer(competition) {
  if (competition.entryCostSummary) return competition.entryCostSummary;

  if (competition.purchaseRequired === true) {
    const parts = ["Yes. This competition requires a qualifying purchase"];
    if (competition.requiredProduct) {
      parts.push(` involving ${competition.requiredProduct}`);
    }
    if (competition.minimumSpend) {
      parts.push(` with ${competition.minimumSpend}`);
    }
    return `${parts.join("")}. Keep your proof of purchase for verification.`;
  }

  if (competition.entryCostType === "account-required") {
    return "This is not presented as a standard retail-purchase competition, but an eligible account, client relationship or qualifying account action is required. Check the official terms for any related transaction or service conditions.";
  }

  if (competition.entryCostType === "membership-required") {
    return "Eligible membership is required. Check the official terms to confirm whether using the qualifying member benefit also involves a booking, transaction or purchase.";
  }

  return "The available Freehub data does not show a purchase requirement for this listing. Check the official promoter page before entering.";
}

function buildDriverLicenceAnswer(competition) {
  const requirement = formatDriverLicenceRequirement(competition.driverLicenceRequired);

  if (requirement) {
    return `The current listing shows: ${requirement}. Check the official terms for the promoter's exact licence or nominated-driver rules.`;
  }

  return "Freehub does not currently have a specific driver's licence requirement for this car competition. Check the official terms before entering.";
}

function renderCompetitionFaq(items) {
  if (items.length === 0) {
    return "";
  }

  return `<section class="detail-faq" aria-labelledby="competition-questions-heading">
              <h2 class="detail-section-title" id="competition-questions-heading">Quick questions</h2>
              ${items
                .map(
                  (item) => `<details>
                    <summary>${escapeHtml(item.question)}</summary>
                    <p>${escapeHtml(item.answer)}</p>
                  </details>`
                )
                .join("\n              ")}
            </section>`;
}

function renderLegacyCompetitionPage(competition) {
  const slug = shared.getCompetitionSlug(competition);
  const title = competition.title || "Competition details";
  const sourceUrl = getOfficialSourceUrl(competition);
  const sourceDomain = getOfficialSourceDomain(competition);
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/competition/${slug}/`;
  const archiveDate = formatOptionalDate(competition.archivedAt);
  const closingDate = formatOptionalDate(competition.closingDate);
  const sourceLink = sourceUrl
    ? {
        label: `Reference source: ${sourceDomain}`,
        href: sourceUrl,
        className: "btn--secondary",
        target: "_blank",
        rel: "nofollow noopener",
      }
    : null;
  const actions = [
    { label: "Browse current competitions", href: "/competitions/", className: "btn--primary" },
    ...(sourceLink ? [sourceLink] : []),
  ];
  const sourceReferenceMarkup = sourceUrl
    ? `<p class="state-card__text">
            Official source reference:
            <a href="${escapeAttribute(sourceUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(
              sourceDomain
            )}</a>
          </p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)} | Closed Competition | Freehub</title>
    <meta name="description" content="This competition listing is no longer active on Freehub. Use the official source link to confirm current promoter information." />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref(RELATIVE_ASSET_PATH))}" />
    ${renderGoogleTagManagerHead(`{ page_type: 'inactive_competition', competition_slug: ${escapeScript(JSON.stringify(slug))}, competition_category: ${escapeScript(JSON.stringify(competition.category))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body>
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: shared.isVerifiedPaidEntryCompetition(competition) ? "paid-entry" : "competitions" })}
      ${renderModernHero({
        className: "hero--utility hero--closed-listing",
        eyebrow: "Inactive listing",
        heading: title,
        intro: "This listing is not active on Freehub. It is kept as a legacy reference, but it is not shown as a current competition or open entry.",
        actions,
        trustItems: ["Not active on Freehub", "No active entry shown", "Source details can change"],
      })}

      <main id="main-content" class="main-content">
        <section class="state-card">
          <p class="state-card__title">This listing is not active on Freehub</p>
          <p class="state-card__text">${closingDate ? `Original closing date: ${escapeHtml(closingDate)}. ` : ""}${
            archiveDate ? `Archived on ${escapeHtml(archiveDate)}. ` : ""
          }Do not treat this page as open for entry. Browse current competitions instead.</p>
          ${sourceReferenceMarkup}
          <p class="state-card__text">
            <a href="/competitions/">Browse current competitions</a>
          </p>
        </section>
      </main>
    </div>
  </body>
</html>
`;
}

function renderOpportunityDetailPage(opportunity, lifecycleState) {
  const detailPath = opportunityData.getOpportunityDetailPath(opportunity);
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}${detailPath}`;
  const metadata = opportunityRouteRenderer.getMetadata(opportunity, lifecycleState);
  const structuredData = opportunityRouteRenderer.buildStructuredData(opportunity, lifecycleState);
  const active = lifecycleState === "active";
  const robots = active ? "index, follow, max-image-preview:large" : "noindex, follow";
  const eyebrow = active ? "Verified opportunity" : "Opportunity status";
  const productTesting = opportunity.type === "product_testing";
  const opportunityParent = opportunity.type === "birthday_freebie"
    ? { label: "Birthday Freebies", href: "/birthday-freebies/" }
    : { label: "Free Samples", href: "/free-samples-south-africa/" };
  const detailTrustItems = productTesting
    ? ["Verified official source", "Selection required", "Creator tasks stated"]
    : ["Verified official source", "Costs stated clearly", "Provider approval required"];

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(metadata.title)}</title>
    <meta name="description" content="${escapeAttribute(metadata.description)}" />
    <meta name="robots" content="${robots}" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttribute(metadata.title)}" />
    <meta property="og:description" content="${escapeAttribute(metadata.description)}" />
    <meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttribute(active && listingImages[opportunity.id] ? `${shared.CANONICAL_ORIGIN}${listingImages[opportunity.id].src}` : shared.DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttribute(metadata.title)}" />
    <meta name="twitter:description" content="${escapeAttribute(metadata.description)}" />
    <meta name="twitter:image" content="${escapeAttribute(active && listingImages[opportunity.id] ? `${shared.CANONICAL_ORIGIN}${listingImages[opportunity.id].src}` : shared.DEFAULT_OG_IMAGE)}" />
    <script id="structured-data-webpage" type="application/ld+json">${escapeScript(JSON.stringify(structuredData.webPage))}</script>
    <script id="structured-data-breadcrumb" type="application/ld+json">${escapeScript(JSON.stringify(structuredData.breadcrumb))}</script>
    ${structuredData.thing ? `<script id="structured-data-opportunity" type="application/ld+json">${escapeScript(JSON.stringify(structuredData.thing))}</script>` : ""}
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${renderGoogleTagManagerHead(`{ page_type: 'opportunity_detail', opportunity_id: ${escapeScript(JSON.stringify(opportunity.id))}, opportunity_type: ${escapeScript(JSON.stringify(opportunity.type))}, opportunity_lifecycle: ${escapeScript(JSON.stringify(lifecycleState))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body data-opportunity-detail-page-version="1" data-opportunity-page-type="opportunity_detail" data-opportunity-id="${escapeAttribute(opportunity.id)}" data-opportunity-type="${escapeAttribute(opportunity.type)}" data-opportunity-lifecycle="${escapeAttribute(lifecycleState)}">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      ${renderModernHero({
        className: "hero--utility hero--trust",
        eyebrow,
        heading: opportunity.title,
        intro: active
          ? "Check the provider, selection rules, required tasks, privacy and current verification facts before continuing to the official application."
          : "This noindex trust page records why the opportunity is not currently available.",
        actions: [
          { label: `Browse ${opportunityParent.label}`, href: opportunityParent.href, className: "btn--secondary" },
        ],
        trustItems: active
          ? detailTrustItems
          : ["No application link", "Noindex historical page", "Current offers stay separate"],
      })}

      <main id="main-content" class="main-content opportunity-detail-page">
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a><span aria-hidden="true">/</span>
          <a href="${escapeAttribute(opportunityParent.href)}">${escapeHtml(opportunityParent.label)}</a><span aria-hidden="true">/</span>
          <span aria-current="page">${escapeHtml(opportunity.title)}</span>
        </nav>
        ${active ? renderListingHeroImage(opportunity) : ""}
        ${opportunityRouteRenderer.renderDetailContent(opportunity, lifecycleState)}
      </main>

      ${renderSiteFooter()}
    </div>
    <script src="/shared/discovery-analytics.js"></script>
    <script src="/shared/opportunity-analytics.js"></script>
    <script type="module" src="/shared/auth-ui.js?v=20260917-account-save-v2"></script>
  </body>
</html>
`;
}

function renderOpportunityExitPage(opportunity) {
  const exitPath = opportunityData.getOpportunityExitPath(opportunity);
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}${exitPath}`;
  const sourceUrl = new URL(opportunity.sourceUrl);
  const sourceDomain = sourceUrl.hostname.toLowerCase().replace(/^www\./, "");
  const destinationPath = sourceUrl.pathname || "/";
  const productTesting = opportunity.type === "product_testing";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Continue to ${escapeHtml(opportunity.provider)} | Freehub</title>
    <meta name="description" content="Freehub is handing you to the official ${escapeAttribute(opportunity.provider)} source. Freehub does not collect or assess the application." />
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref("/"))}" />
    ${GUEST_ADS_SCRIPT}
    ${OUTBOUND_HANDOFF_SCRIPT}
    ${renderGoogleTagManagerHead(`{ page_type: 'opportunity_exit', opportunity_id: ${escapeScript(JSON.stringify(opportunity.id))}, opportunity_type: ${escapeScript(JSON.stringify(opportunity.type))} }`)}
    ${renderMetaPixelHead()}
  </head>
  <body data-opportunity-exit-page-version="1" data-opportunity-page-type="opportunity_exit" data-opportunity-id="${escapeAttribute(opportunity.id)}" data-opportunity-type="${escapeAttribute(opportunity.type)}" data-opportunity-lifecycle="active" data-opportunity-target-url="${escapeAttribute(opportunity.sourceUrl)}" data-opportunity-source-domain="${escapeAttribute(sourceDomain)}" data-opportunity-destination-path="${escapeAttribute(destinationPath)}">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation()}
      ${renderModernHero({
        className: "hero--utility hero--outbound",
        eyebrow: "Official source",
        heading: "You are leaving Freehub",
        intro: `Taking you to ${sourceDomain} for ${opportunity.title}.`,
        mascotPose: "direct",
        actions: [
          { label: "Back to Opportunity Details", href: opportunityData.getOpportunityDetailPath(opportunity), className: "btn--secondary" },
        ],
        trustItems: [
          "External provider page",
          productTesting ? "Provider selects participants" : "Provider approves requests",
          "Freehub collects no application data",
        ],
      })}

      <main id="main-content" class="main-content opportunity-exit-page">
        ${opportunityRouteRenderer.renderExitContent(opportunity)}
      </main>

      ${renderSiteFooter({ includeAuthPanel: false })}
    </div>
    <script src="/shared/discovery-analytics.js"></script>
    <script src="/shared/opportunity-analytics.js"></script>
  </body>
</html>
`;
}

function renderOutPage(competition) {
  const slug = shared.getCompetitionSlug(competition);
  const externalUrl = getOfficialSourceUrl(competition);
  const sourceDomain = getOfficialSourceDomain(competition);
  const canonicalUrl = `${shared.CANONICAL_ORIGIN}/out/${slug}/`;
  const adScriptMarkup = shared.competitionAllowsAds(competition) ? GUEST_ADS_SCRIPT : "";
  const handoffGateMarkup = adScriptMarkup ? OUTBOUND_HANDOFF_SCRIPT : "";
  const timed = competition.closingAt !== undefined;
  const redirectNotice = adScriptMarkup
    ? `You will be taken to ${sourceDomain} shortly after Freehub checks whether you are signed in.`
    : `You will be taken to ${sourceDomain} in 2 seconds.`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Redirecting to ${escapeHtml(competition.title)} | Free Hub SA</title>
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="stylesheet" href="${escapeAttribute(getStylesheetHref(RELATIVE_ASSET_PATH))}" />
    ${adScriptMarkup}
    ${handoffGateMarkup}
    ${renderGoogleTagManagerHead(`{ page_type: 'outbound', competition_slug: ${escapeScript(JSON.stringify(slug))}, competition_category: ${escapeScript(JSON.stringify(competition.category))} }`)}
    ${renderMetaPixelHead()}
    <script src="/shared/page-data.js?v=${UI_ASSET_VERSION}" defer></script>
    <script src="/shared/competition-handoff.js?v=${UI_ASSET_VERSION}" defer></script>
  </head>
  <body data-out-closing-date="${escapeAttribute(shared.getEffectiveCompetitionEndDate(competition))}"${timed ? ` data-out-closing-at="${escapeAttribute(competition.closingAt)}"` : ""} data-out-target="${escapeAttribute(externalUrl)}" data-out-slug="${escapeAttribute(slug)}" data-out-title="${escapeAttribute(competition.title)}" data-out-category="${escapeAttribute(competition.category)}" data-out-source-domain="${escapeAttribute(sourceDomain)}">
    ${renderGoogleTagManagerNoScript()}
    ${renderMetaPixelNoScript()}
    <div class="site-shell">
      ${renderTopNavigation({ active: shared.isVerifiedPaidEntryCompetition(competition) ? "paid-entry" : "competitions" })}
      ${renderModernHero({
        className: "hero--utility hero--outbound",
        eyebrow: "Official source",
        heading: "You are leaving Freehub",
        intro: `Taking you to ${sourceDomain} for ${competition.title}. If you are not redirected automatically, use the link below.`,
        mascotPose: "direct",
        actions: [
          { label: "Continue", href: timed ? null : externalUrl, className: "btn--primary", target: "_blank", rel: "nofollow noopener", attributes: `data-outbound-destination${timed ? " hidden" : ""}` },
          { label: "Back to Competitions", href: "/competitions/", className: "btn--secondary" },
        ],
        trustItems: ["External promoter page", "Terms apply at source", "Freehub does not collect entries"],
      })}

      <main id="main-content" class="main-content">
        <section class="state-card outbound-notice" data-outbound-open aria-label="Redirect notice">
          <p class="state-card__title">Continue to the official promoter</p>
          <p class="state-card__text">
            ${escapeHtml(redirectNotice)} Freehub does not run this competition or collect your entry.
          </p>
          <p class="state-card__text">Always check the promoter's terms before entering.</p>
          <a class="competition-detail__cta" data-outbound-destination${timed ? " hidden" : ` href="${escapeAttribute(externalUrl)}"`} rel="nofollow noopener" target="_blank">
            Continue to official promoter page
          </a>
          <p class="competition-detail__cta-note">If the redirect does not work, use the button above as the manual fallback link.</p>
        </section>
        <section class="state-card" data-outbound-closed hidden aria-live="polite">
          <h2>Entry is no longer available</h2>
          <p>The entry deadline has passed or could not be confirmed. This page will not send you to an entry flow.</p>
          <a href="${escapeAttribute(shared.getCompetitionPath(competition))}">View competition details</a>
          <a href="/competitions/">Browse current competitions</a>
        </section>
        ${timed ? `<noscript><p>This competition has a specific closing time. JavaScript is needed to confirm that entries are still open. <a href="${escapeAttribute(shared.getCompetitionPath(competition))}">Read the closing details and official terms</a>.</p></noscript>` : ""}
      </main>

      ${renderSiteFooter({ includeAuthPanel: false })}
    </div>
  </body>
</html>
`;
}

function renderCompetitionInternalLinks(competition, categoryPath, generatedBrandSlugs = []) {
  const links = [{ label: `All ${competition.category} competitions`, href: categoryPath }];
  const entryCostType = String(competition.entryCostType || "").toLowerCase();
  const brandSlug = shared.getBrandSlugForCompetition(competition, generatedBrandSlugs);
  const slug = shared.getCompetitionSlug(competition);

  if (brandSlug) {
    links.push({ label: `More ${competition.brand} competitions`, href: `/brand/${brandSlug}/` });
  }

  if (competition.category === "Cars" || String(competition.prizeType || "").toLowerCase() === "car") {
    links.push({ label: "Win a car competitions", href: "/win-a-car/" });
  }

  if (slug === "clere-share-of-r1-million-cash-2026") {
    links.push({ label: "Clere For Men competition", href: "/competition/clere-for-men-play-it-smooth-2026/" });
    links.push({ label: "Alpha 52 competition", href: "/competition/alpha-pharm-alpha-52-cash-2026/" });
    links.push({ label: "Knorr competition 2026", href: "/competition/knorr-win-r5000-weekly-2026/" });
  }
  if (slug === "clere-for-men-play-it-smooth-2026") {
    links.push({ label: "Clere competition 2026", href: "/competition/clere-share-of-r1-million-cash-2026/" });
  }
  if (slug === "knorr-win-r5000-weekly-2026") {
    links.push({ label: "Clere competition 2026", href: "/competition/clere-share-of-r1-million-cash-2026/" });
  }

  if (hasPurchaseRequiredSignal(competition)) {
    links.push({ label: "Purchase required competitions", href: "/purchase-required-competitions/" });
  } else if (hasPaidEntrySignal(competition)) {
    links.push({ label: "Paid entry competitions", href: "/paid-entry-competitions/" });
  } else if (entryCostType === "free-entry") {
    links.push({ label: "Free competitions", href: "/free-competitions/" });
    if (competition.region === "International" && competition.southAfricanEligibilityVerified === true) {
      links.push({ label: "International competitions open to South Africans", href: "/international-competitions/" });
    }
  }

  links.push({ label: "How to enter competitions safely", href: "/how-to-enter-competitions-safely/" });
  links.push({ label: "How to spot scam competitions", href: "/how-to-spot-a-scam-competition/" });
  links.push({ label: "Competitions ending soon", href: "/competitions-ending-soon/" });

  return `<section class="internal-links" aria-label="Explore More">
          <p class="internal-links__title">Explore More</p>
          <div class="internal-links__list">
            ${links
              .map(
                (link) =>
                  `<a class="internal-links__link" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`
              )
              .join("\n            ")}
          </div>
        </section>`;
}

function renderExpiredCompetitionActions(competition, categorySlug, generatedBrandSlugs = [], officialSourceUrl = "", promotionEndedEarly = false) {
  const links = [
    { label: "Browse Current Competitions", href: "/competitions/", className: "competition-detail__cta" },
  ];
  const brandSlug = shared.getBrandSlugForCompetition(competition, generatedBrandSlugs);

  if (brandSlug) {
    links.push({ label: `Browse ${competition.brand} competitions`, href: `/brand/${brandSlug}/`, className: "btn btn--secondary" });
  }

  if (categorySlug) {
    links.push({
      label: `Browse ${competition.category} competitions`,
      href: normalizeStaticPath(shared.getCategoryRoute(competition.category)),
      className: "btn btn--secondary",
    });
  }

  links.push(
    { label: "Competitions ending soon", href: "/competitions-ending-soon/", className: "btn btn--secondary" },
    { label: "Free competitions", href: "/free-competitions/", className: "btn btn--secondary" }
  );

  const actionMarkup = links
    .map((link) => `<a class="${escapeAttribute(link.className)}" href="${escapeAttribute(link.href)}">${escapeHtml(link.label)}</a>`)
    .join("\n              ");
  const sourceMarkup = officialSourceUrl
    ? `<p class="competition-detail__cta-note"><a href="${escapeAttribute(officialSourceUrl)}" rel="nofollow noopener" target="_blank">View archived official terms/source</a></p>`
    : "";

  return `<div class="competition-archive-actions" aria-label="Archived competition actions">
              ${actionMarkup}
              <p class="competition-detail__cta-note">${promotionEndedEarly ? "FreeHub has stopped promoting this competition because the closing hour is ambiguous. Check the promoter for confirmation." : "This competition has closed, so Freehub no longer links to the official entry flow as the main action."}</p>
              ${sourceMarkup}
            </div>`;
}

function getRelatedCompetitions(competition, allCompetitions) {
  const currentSlug = shared.getCompetitionSlug(competition);
  const competitionTagSet = new Set([
    ...(competition.tags || []),
    ...(competition.sportsTags || []),
    ...(competition.teamTags || []),
  ]);

  const scored = allCompetitions
    .filter((c) => shared.getCompetitionSlug(c) !== currentSlug)
    .map((c) => {
      let score = 0;
      if (c.brand && competition.brand && c.brand === competition.brand) score += 6;
      if (c.category === competition.category) score += 3;
      if (shared.isHighValueCompetition(c)) score += 1;
      [...(c.tags || []), ...(c.sportsTags || []), ...(c.teamTags || [])].forEach((tag) => {
        if (competitionTagSet.has(tag)) score += 1;
      });
      return { competition: c, score };
    })
    .sort((a, b) => b.score - a.score || new Date(a.competition.closingDate) - new Date(b.competition.closingDate));

  return scored.slice(0, 5).map((item) => item.competition);
}

function renderCompetitionDetailFacts(competition, formattedDate, officialSource, officialSourceUrl, closingSoon, expired, termsUrl) {
  const facts = [
    { label: "Prize", value: competition.prizeName || shared.getPrizeCue(competition) },
    { label: "Prize value", value: formatPrizeValue(competition) },
    { label: "Number of prizes", value: competition.numberOfPrizes },
    { label: "Competition period", value: competition.competitionPeriod },
    { label: "Brand", value: competition.brand || "Official promotion" },
    { label: "Category", value: competition.category },
    {
      label: "Closing date",
      value: `${formattedDate}${closingSoon && !expired ? " · ending soon" : ""}`,
      urgent: closingSoon && !expired,
    },
    { label: "Entry cost", value: shared.getEntryCostLabel(competition) },
    { label: "Entry fee", value: competition.entryFeeLabel },
    {
      label: "Purchase required",
      value:
        typeof competition.purchaseRequired === "boolean"
          ? competition.purchaseRequired
            ? "Yes"
            : ["account-required", "membership-required"].includes(competition.entryCostType)
              ? (competition.entryCostSummary || "Check the qualifying account or membership conditions below")
              : "No"
          : "",
    },
    { label: "Minimum spend", value: competition.minimumSpend },
    { label: "Product required", value: competition.requiredProduct },
    { label: "Entry channel", value: competition.entryChannel },
    { label: "Eligibility", value: competition.eligibility },
    { label: "Driver's licence requirement", value: formatDriverLicenceRequirement(competition.driverLicenceRequired) },
    { label: "Region", value: competition.region },
    {
      label: "Official terms",
      value: termsUrl ? (expired ? "View archived official terms/source" : "View terms") : "",
      html: termsUrl
        ? `<a href="${escapeAttribute(termsUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(expired ? "View archived official terms/source" : "View terms")}</a>`
        : "",
    },
    {
      label: "Official source",
      value: officialSource,
      html: officialSourceUrl
        ? `<a href="${escapeAttribute(officialSourceUrl)}" rel="nofollow noopener" target="_blank">${escapeHtml(officialSource)}</a>`
        : escapeHtml(officialSource),
    },
  ].filter((fact) => fact.value !== undefined && fact.value !== null && String(fact.value).trim() !== "");

  return `<div class="competition-detail__info">
              ${facts
                .map(
                  (fact) =>
                    `<p class="${escapeAttribute(getDetailFactClassName(fact))}"><strong>${escapeHtml(
                      fact.label
                    )}:</strong> ${fact.html || escapeHtml(fact.value)}</p>`
                )
                .join("\n              ")}
            </div>`;
}

function getDetailFactClassName(fact) {
  const normalizedLabel = String(fact.label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const classes = ["competition-detail__fact"];

  if (normalizedLabel) {
    classes.push(`competition-detail__fact--${normalizedLabel}`);
  }

  if (fact.urgent) {
    classes.push("competition-detail__info--urgent");
  }

  return classes.join(" ");
}

function formatPrizeValue(competition) {
  return shared.formatPrizeAmount(competition);
}

function formatDriverLicenceRequirement(value) {
  switch (value) {
    case "yes":
      return "Yes";
    case "no":
      return "No";
    case "winner-or-nominated-driver":
      return "Winner or nominated driver";
    default:
      return value || "";
  }
}

const REQUIRED_FIELDS = ["id", "title", "brand", "category", "closingDate", "url"];

function validateCompetition(entry, index) {
  const missing = REQUIRED_FIELDS.filter(
    (field) => !entry[field] || String(entry[field]).trim() === ""
  );
  if (missing.length > 0) {
    console.warn(`[SKIP] Entry at index ${index} missing required fields: ${missing.join(", ")}`);
    return false;
  }
  return true;
}

function runDataSafetyChecks(competitions) {
  const errors = [];
  const warnings = [];
  const seenSlugs = new Map();
  const seenVideoSlugs = new Map();

  competitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    const label = `${competition.title} (${slug})`;
    const tags = Array.isArray(competition.tags) ? competition.tags : [];
    const prizeType = String(competition.prizeType || "").toLowerCase();
    const headline = shared.getCardHeadline(competition);
    const costLabel = shared.getEntryCostLabel(competition);
    const previewUrlFields = ["entryUrl", "url", "sourceUrl"].filter((field) => isPreviewOrStagingUrl(competition[field]));
    if (competition.editorialActiveUntil &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(competition.editorialActiveUntil) ||
         !Number.isFinite(shared.getCalendarDay(competition.editorialActiveUntil)) ||
         shared.getCalendarDay(competition.editorialActiveUntil) >= shared.getCalendarDay(competition.closingDate))) {
      errors.push(`Editorial active cutoff must be a valid date earlier than the official closing date: ${label}.`);
    }

    if (seenSlugs.has(slug)) {
      errors.push(`Duplicate competition slug "${slug}" for "${seenSlugs.get(slug)}" and "${competition.title}".`);
    } else {
      seenSlugs.set(slug, competition.title);
    }

    if (competition.featuredVideo) {
      const video = competition.featuredVideo;
      const videoSlug = String(video.slug || "").trim();
      const requiredVideoFields = ["youtubeId", "slug", "title", "description", "uploadDate", "durationSeconds", "thumbnailUrl", "summary"];
      const missingVideoFields = requiredVideoFields.filter((field) => {
        const value = video[field];
        return value === undefined || value === null || String(value).trim() === "";
      });

      if (missingVideoFields.length > 0) {
        errors.push(`Featured video is missing required fields for ${label}: ${missingVideoFields.join(", ")}.`);
      }
      if (!/^[A-Za-z0-9_-]{11}$/.test(String(video.youtubeId || ""))) {
        errors.push(`Featured video has an invalid YouTube ID for ${label}.`);
      }
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(videoSlug)) {
        errors.push(`Featured video has an invalid slug for ${label}: ${videoSlug || "missing"}.`);
      } else if (seenVideoSlugs.has(videoSlug)) {
        errors.push(`Duplicate featured video slug "${videoSlug}" for "${seenVideoSlugs.get(videoSlug)}" and "${competition.title}".`);
      } else {
        seenVideoSlugs.set(videoSlug, competition.title);
      }
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(String(video.uploadDate || ""))) {
        errors.push(`Featured video uploadDate must be an ISO 8601 datetime with a time zone for ${label}.`);
      }
      if (!Number.isInteger(Number(video.durationSeconds)) || Number(video.durationSeconds) < 1 || Number(video.durationSeconds) > 28800) {
        errors.push(`Featured video has an invalid durationSeconds for ${label}.`);
      }
      if (!/^https:\/\/i\.ytimg\.com\/vi\//.test(String(video.thumbnailUrl || ""))) {
        errors.push(`Featured video must use a stable YouTube thumbnail URL for ${label}.`);
      }
      if (shared.isPaidEntryCompetition(competition) && competition.adsAllowed !== false) {
        errors.push(`Paid-entry competition with a featured video must set adsAllowed=false: ${label}.`);
      }
    }

    if (previewUrlFields.length > 0 && competition.verificationStatus === "published") {
      errors.push(`Preview/staging entry URL detected. Confirm live public entry URL before publishing. ${label}; fields: ${previewUrlFields.join(", ")}`);
    } else if (previewUrlFields.length > 0) {
      warnings.push(`Preview/staging entry URL detected. Confirm live public entry URL before publishing. ${label}; fields: ${previewUrlFields.join(", ")}`);
    }

    if (competition.publicationStatus === "published" && competition.verificationStatus !== "published") {
      errors.push(`publicationStatus is published but verificationStatus is not published: ${label}.`);
    }

    if (competition.verificationStatus === "published" && competition.doNotPublish === true) {
      errors.push(`Published record has doNotPublish=true: ${label}.`);
    }

    if (competition.verificationStatus === "published" && !competition.sourceUrl) {
      warnings.push(`Published record is missing sourceUrl: ${label}.`);
    }

    if (competition.verificationStatus === "published" && !competition.termsUrl) {
      warnings.push(`Published record is missing termsUrl: ${label}.`);
    }

    if (competition.visibility && !["public", "noindex", "club_only"].includes(String(competition.visibility).trim().toLowerCase())) {
      errors.push(`Invalid visibility value for ${label}: ${competition.visibility}.`);
    }

    if (competition.riskLevel && !["low", "medium", "high"].includes(String(competition.riskLevel).trim().toLowerCase())) {
      errors.push(`Invalid riskLevel value for ${label}: ${competition.riskLevel}.`);
    }

    if (competition.adsAllowed !== undefined && typeof competition.adsAllowed !== "boolean") {
      errors.push(`adsAllowed must be boolean when present: ${label}.`);
    }

    if (competition.requiresAgeGate !== undefined && typeof competition.requiresAgeGate !== "boolean") {
      errors.push(`requiresAgeGate must be boolean when present: ${label}.`);
    }

    if (
      String(competition.visibility || "").trim().toLowerCase() === "public" &&
      shared.isPaidEntryCompetition(competition)
    ) {
      if (!shared.isVerifiedPaidEntryCompetition(competition)) {
        errors.push(`Public paid-entry listing is missing paidEntryReviewStatus=approved: ${label}.`);
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(competition.paidEntryReviewCheckedAt || ""))) {
        errors.push(`Public paid-entry listing is missing a valid paidEntryReviewCheckedAt date: ${label}.`);
      }
      if (competition.adsAllowed !== false) {
        errors.push(`Public paid-entry listing must set adsAllowed=false: ${label}.`);
      }
      if (!competition.entryFeeLabel && !competition.entryFeeAmount) {
        errors.push(`Public paid-entry listing is missing its entry price: ${label}.`);
      }
      if (!competition.termsUrl) {
        errors.push(`Public paid-entry listing is missing official terms: ${label}.`);
      }
      if (
        (tags.includes("raffle") || tags.includes("charity-raffle")) &&
        !competition.paidEntryRegulatoryReference
      ) {
        errors.push(`Public raffle listing is missing a regulatory reference: ${label}.`);
      }
    }

    if (competition.verificationStatus !== "published") {
      return;
    }

    if (/\bCash\b/i.test(headline) && prizeType !== "cash") {
      errors.push(`Misleading card headline for ${label}: "${headline}" but prizeType is "${prizeType || "missing"}".`);
    }

    if (competition.purchaseRequired === true && costLabel === "Free entry") {
      errors.push(`Purchase-required listing shows Free entry cost label: ${label}.`);
    }

    if (
      competition.entryFeeAmount &&
      competition.prizeValueAmount &&
      Number(competition.entryFeeAmount) === Number(competition.prizeValueAmount) &&
      prizeType !== "cash"
    ) {
      errors.push(`Entry fee amount may be used as prize value for ${label}.`);
    }

    if (
      competition.minimumSpendAmount &&
      competition.prizeValueAmount &&
      Number(competition.minimumSpendAmount) === Number(competition.prizeValueAmount) &&
      prizeType !== "cash"
    ) {
      errors.push(`Minimum spend amount may be used as prize value for ${label}.`);
    }

    if (tags.includes("paid-entry") && !competition.entryFeeLabel && !competition.entryFeeAmount) {
      warnings.push(`Paid-entry tag has no entryFeeLabel or entryFeeAmount: ${label}.`);
    }

    if (tags.includes("purchase-required") && competition.purchaseRequired !== true) {
      warnings.push(`purchase-required tag is present but purchaseRequired is not true: ${label}.`);
    }

    if ((competition.isHighValue || tags.includes("high-value")) && !competition.prizeType) {
      warnings.push(`Published high-value listing is missing prizeType: ${label}.`);
    }

    if (competition.category === "Cars" && !competition.prizeName) {
      warnings.push(`Published car listing is missing prizeName: ${label}.`);
    }
  });

  warnings.forEach((warning) => console.warn(`[WARN] ${warning}`));

  if (errors.length > 0) {
    throw new Error(`[Data safety checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function isPreviewOrStagingUrl(value) {
  const url = String(value || "").trim().toLowerCase();

  return Boolean(url) && (
    url.includes("display.wayin.com/preview") ||
    url.includes("stagemode=true") ||
    url.includes("/preview/")
  );
}

function isExpired(dateString) {
  return shared.getCalendarDay(dateString) < shared.getCalendarDay(LIFECYCLE_REFERENCE_DATE_ISO);
}

function buildHowToEnterSteps(competition) {
  if (shared.isExpiredCompetition(competition) || shared.hasVerifiedCompetitionResult(competition)) {
    const historicalSteps = Array.isArray(competition.entrySteps) ? competition.entrySteps : [];
    return historicalSteps.length ? renderHowToEnterList(historicalSteps, true, shared.isEditorialPromotionEnded(competition)) : "";
  }
  if (Array.isArray(competition.entrySteps) && competition.entrySteps.length > 0) {
    return renderHowToEnterList(competition.entrySteps);
  }

  if (typeof competition.entrySteps === "string" && competition.entrySteps.trim()) {
    return renderHowToEnterList([competition.entrySteps.trim()]);
  }

  const type = (competition.entryType || "").toLowerCase();
  let steps;

  if (type.includes("sms")) {
    steps = [
      "Buy a qualifying product from the participating retailer.",
      "SMS the required keyword and your details to the competition number.",
      "Keep your receipt as proof of purchase.",
      "Winners are drawn at random and contacted directly.",
    ];
  } else if (type.includes("app")) {
    steps = [
      `Download or open the ${competition.brand || "brand"} app.`,
      "Navigate to the competition or promotions section.",
      "Follow the in-app entry instructions.",
      "Submit your entry before the closing date.",
    ];
  } else if (type.includes("in-store") || type.includes("purchase")) {
    steps = [
      `Purchase a qualifying product at a participating ${competition.brand || "brand"} store.`,
      "Collect your receipt or any on-pack promotional material.",
      "Follow the in-store or on-pack entry instructions.",
      "Submit your entry before the closing date.",
    ];
  } else if (type.includes("survey") || type.includes("form")) {
    steps = [
      "Visit the official competition page using the link below.",
      "Complete the entry form with your details.",
      "Submit the form before the closing date.",
      "Check your email — winners are notified directly.",
    ];
  } else if (type.includes("social")) {
    steps = [
      "Follow the brand on their official social media account.",
      "Like or share the competition post as instructed.",
      "Tag any required friends in the comments.",
      "Winners are selected and announced on the brand's social page.",
    ];
  } else {
    steps = [
      "Visit the official competition page using the link below.",
      "Read the entry requirements and terms carefully.",
      "Complete and submit your entry.",
      "Winners are notified by the promoter — check back for results.",
    ];
  }

  return renderHowToEnterList(steps);
}

function renderHowToEnterList(steps, historical = false, promotionEndedEarly = false) {
  return `<section class="competition-detail__steps" aria-labelledby="how-to-enter-heading">
              <h2 class="competition-detail__steps-title" id="how-to-enter-heading">${promotionEndedEarly ? "Original entry instructions" : historical ? "Original entry instructions (closed)" : "How to enter"}</h2>${historical ? `\n              <p>${promotionEndedEarly ? "These instructions are retained as a reference after FreeHub’s promotion cutoff. Confirm availability with the promoter." : "These instructions are retained as a historical record. Entries have closed."}</p>` : ""}
              <ol class="competition-detail__steps-list">
                ${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("\n                ")}
              </ol>
            </section>`;
}

function renderOfficialEntryAccounts(competition) {
  const accounts = Array.isArray(competition.officialEntryAccounts)
    ? competition.officialEntryAccounts.filter(
        (account) => account && account.platform && account.account && account.url
      )
    : [];

  if (accounts.length === 0) {
    return "";
  }

  const isVnn = competition.id === "vodacom-value-news-network-2026";
  return `<section class="competition-detail__entry-accounts" aria-labelledby="official-entry-accounts-heading">
              <h2 class="competition-detail__steps-title" id="official-entry-accounts-heading">${isVnn ? "Official VNN accounts" : "Official entry accounts"}</h2>
              <p>${isVnn ? "Use the latest VNN episode post on one of these Vodacom accounts:" : "Find the campaign post on the promoter's official account:"}</p>
              <ul class="competition-detail__entry-accounts-list">
                ${accounts
                  .map(
                    (account) =>
                      `<li><a href="${escapeAttribute(account.url)}" rel="nofollow noopener" target="_blank"><strong>${escapeHtml(account.platform)}</strong><span>${escapeHtml(account.account)}</span></a></li>`
                  )
                  .join("\n                ")}
              </ul>
              <p class="competition-detail__entry-accounts-note">${isVnn ? "Check the episode post for its question and episode-specific deadline before entering." : "Complete every action in the campaign post and check its closing date before entering."}</p>
            </section>`;
}

function generateSitemap(competitions, routeContexts, sitemapCompetitions = competitions, sitemapOpportunities = [], sitemapOffers = []) {
  const origin = shared.CANONICAL_ORIGIN;

  const unverifiedEntries = publicUnderReviewCompetitions.length >= MIN_INDEXABLE_UNVERIFIED_COMPETITIONS
    ? [renderSitemapUrl({
        loc: `${origin}${unverifiedCompetitionData.PUBLIC_PATH}`,
        lastmod: getUnverifiedPageLastmod(publicUnderReviewCompetitions),
      })]
    : [];

  unverifiedEntries.push(...publicUnderReviewCompetitions.map((record) => renderSitemapUrl({
    loc: `${origin}${unverifiedCompetitionData.getDetailPath(record)}`,
    lastmod: record.lastChecked,
  })));

  const resourceEntries = RESOURCE_GUIDES.map(({ resource }) => renderSitemapUrl({
    loc: `${origin}${getResourceDetailPath(resource)}`,
    lastmod: resource.dateModified,
    images: listingImages[resource.id] ? [origin + listingImages[resource.id].src] : [],
  }));
  const staticEntries = routeContexts
    .filter((routeContext) => routeContext.noindex !== true)
    .map((routeContext) => {
      const loc = routeContext.path === "/" ? `${origin}/` : `${origin}${routeContext.path}`;
      return renderSitemapUrl({
        loc,
        lastmod: getRouteLastmod(routeContext, competitions),
      });
    });
  const trustPageEntries = getPublicTrustPageDefinitions().filter((page) => !page.noindex).map((page) => {
    return renderSitemapUrl({
      loc: `${origin}/${page.slug}/`,
      lastmod: getTrustPageLastmod(page),
    });
  });
  const contentPageEntries = getContentSitemapEntries().map((entry) =>
    renderSitemapUrl({
      loc: `${origin}/${entry.slug}/`,
      lastmod: BUILD_DATE_ISO,
    })
  );
  const clubEntries = [
    ...(airtimeDashSettings.enabled ? [renderSitemapUrl({ loc: `${origin}/play/airtime-dash/`, lastmod: BUILD_DATE_ISO })] : []),
    renderSitemapUrl({
      loc: `${origin}/club/`,
      lastmod: BUILD_DATE_ISO,
    }),
  ];
  const referAndWinEntries = [
    renderSitemapUrl({
      loc: `${origin}/refer-and-win/`,
      lastmod: BUILD_DATE_ISO,
    }),
    renderSitemapUrl({
      loc: `${origin}/refer-and-win/terms/`,
      lastmod: BUILD_DATE_ISO,
    }),
  ];
  const videoEntries = [
    renderSitemapUrl({
      loc: `${origin}/videos/${BIRTHDAY_FREEBIES_VIDEO.slug}/`,
      lastmod: BIRTHDAY_FREEBIES_VIDEO.uploadDate,
      video: BIRTHDAY_FREEBIES_VIDEO,
    }),
    ...getCompetitionFeaturedVideos(competitions).map(({ video }) =>
      renderSitemapUrl({
        loc: `${origin}/videos/${video.slug}/`,
        lastmod: video.uploadDate,
        video,
      })
    ),
  ];

  const competitionEntries = sitemapCompetitions
    .filter((competition) =>
      shared.isActiveCompetition(competition) || shared.isIndexableClosedCompetition(competition)
    )
    .map((competition) => {
      const slug = shared.getCompetitionSlug(competition);
      return renderSitemapUrl({
        loc: `${origin}/competition/${slug}/`,
        lastmod: getCompetitionLastmod(competition),
        images: getSitemapImagesForCompetition(competition),
      });
    });

  const opportunityEntries = sitemapOpportunities.map((opportunity) =>
    renderSitemapUrl({
      loc: `${origin}${opportunityData.getOpportunityDetailPath(opportunity)}`,
      lastmod: getOpportunityLastmod(opportunity),
    })
  );

  const latestOfferUpdate = sitemapOffers.map((offer) => offer.updatedAt || offer.lastChecked).sort().pop() || BUILD_DATE_ISO;
  const offerCollectionPaths = sitemapOffers.length === 0 ? [] : [
    getOfferCollectionPath({ type: "all" }),
    ...(sitemapOffers.some((offer) => offer.type === "coupon") ? [getOfferCollectionPath({ type: "coupon" })] : []),
    ...(sitemapOffers.some((offer) => offer.type === "deal") ? [getOfferCollectionPath({ type: "deal" })] : []),
    ...[...new Set(sitemapOffers.map((offer) => offer.category))]
      .filter((category) => isIndexableOfferLanding(sitemapOffers.filter((offer) => offer.category === category), { category }))
      .map((category) => getOfferCollectionPath({ category })),
    ...[...new Set(sitemapOffers.map((offer) => offer.brandSlug))]
      .filter((brandSlug) => isIndexableOfferLanding(sitemapOffers.filter((offer) => offer.brandSlug === brandSlug), { brandSlug }))
      .map((brandSlug) => getOfferCollectionPath({ brandSlug })),
  ];
  const offerCollectionEntries = offerCollectionPaths.map((offerPath) => renderSitemapUrl({
    loc: `${origin}${offerPath}`,
    lastmod: latestOfferUpdate,
  }));
  const offerEntries = sitemapOffers.map((offer) => renderSitemapUrl({
    loc: `${origin}${offerData.getOfferPath(offer)}`,
    lastmod: offer.updatedAt || offer.lastChecked || BUILD_DATE_ISO,
  }));

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${[...staticEntries, ...resourceEntries, ...unverifiedEntries, ...trustPageEntries, ...contentPageEntries, ...clubEntries, ...referAndWinEntries, ...videoEntries, ...competitionEntries, ...opportunityEntries, ...offerCollectionEntries, ...offerEntries].join("\n")}
</urlset>
`;
}

function getOpportunityLastmod(opportunity) {
  return [opportunity.publishedAt, opportunity.lastVerifiedAt, opportunity.updatedAt]
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")))
    .sort()
    .pop() || BUILD_DATE_ISO;
}

function getContentSitemapEntries() {
  return [...CONTENT_INDEX_PAGES, { slug: MONTHLY_GUIDE_SLUG }, { slug: SLANG_SLUG }];
}

function renderSitemapUrl({ loc, lastmod, images = [], video = null }) {
  const imageMarkup = images
    .map((imageUrl) => `\n    <image:image>\n      <image:loc>${escapeXml(imageUrl)}</image:loc>\n    </image:image>`)
    .join("");
  const lastmodMarkup = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : "";
  const videoMarkup = video
    ? `\n    <video:video>\n      <video:thumbnail_loc>${escapeXml(video.thumbnailUrl)}</video:thumbnail_loc>\n      <video:title>${escapeXml(video.title)}</video:title>\n      <video:description>${escapeXml(video.description)}</video:description>\n      <video:player_loc>${escapeXml(video.embedUrl)}</video:player_loc>\n      <video:duration>${escapeXml(video.durationSeconds)}</video:duration>\n      <video:publication_date>${escapeXml(video.uploadDate)}</video:publication_date>\n    </video:video>`
    : "";

  return `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmodMarkup}${imageMarkup}${videoMarkup}\n  </url>`;
}

function getRouteLastmod(routeContext, competitions) {
  if (routeContext.type === "brand-index") {
    return getCompetitionListLastmod(competitions) || BUILD_DATE_ISO;
  }

  const filteredCompetitions = getRouteCompetitions(competitions, routeContext);
  const listingLastmod = getCompetitionListLastmod(filteredCompetitions);
  const contentLastmod = normalizeIsoDateString(
    routeContext.type === "category"
      ? shared.CATEGORY_COPY[routeContext.slug]?.dateModified
      : routeContext.type === "hub"
        ? shared.HUB_COPY[routeContext.slug]?.dateModified
        : ""
  );
  const discoveryLastmod =
    routeContext.type === "category" && routeContext.slug === "vouchers"
      ? [
          ...getCurrentVoucherResources().flatMap((resource) => [resource.dateModified, resource.lastReviewed]),
          ...getCurrentVoucherOpportunities().flatMap((opportunity) => [
            opportunity.lastVerifiedAt,
            opportunity.updatedAt,
          ]),
        ]
          .map(normalizeIsoDateString)
          .filter(Boolean)
          .sort()
          .pop() || ""
      : "";
  return [listingLastmod, contentLastmod, discoveryLastmod].filter(Boolean).sort().pop() || BUILD_DATE_ISO;
}

function getCompetitionListLastmod(competitions) {
  const dates = competitions
    .map(getCompetitionLastmod)
    .filter(Boolean)
    .sort();

  return dates.length > 0 ? dates[dates.length - 1] : "";
}

function getCompetitionLastmod(competition) {
  return (shared.hasVerifiedCompetitionResult(competition) ? normalizeIsoDateString(competition.resultCheckedAt) : "")
    || normalizeIsoDateString(competition.lastChecked)
    || BUILD_DATE_ISO;
}

function normalizeIsoDateString(value) {
  const rawValue = String(value || "").trim();

  if (!rawValue) {
    return "";
  }

  const parsed = new Date(rawValue);

  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return parsed.toISOString().slice(0, 10);
}

function getSitemapImagesForCompetition(competition) {
  const imageUrl = competition.image || "";

  if (!/^https?:\/\//i.test(imageUrl)) {
    return [];
  }

  return [imageUrl];
}

function renderRobotsTxt() {
  return `User-agent: *
Allow: /

Sitemap: ${shared.CANONICAL_ORIGIN}/sitemap.xml
`;
}

function runVideoPageStaticChecks(activeCompetitions = []) {
  const video = BIRTHDAY_FREEBIES_VIDEO;
  const relativePath = path.join("videos", video.slug, "index.html");
  const videoPagePath = path.join(ROOT_DIR, relativePath);
  const birthdayPagePath = path.join(ROOT_DIR, "birthday-freebies", "index.html");
  const sitemapPath = path.join(ROOT_DIR, "sitemap.xml");
  const expectedCanonical = `${shared.CANONICAL_ORIGIN}/videos/${video.slug}/`;
  const errors = [];

  if (!fs.existsSync(videoPagePath)) {
    errors.push(`Video watch page was not generated: ${relativePath}`);
  } else {
    const html = fs.readFileSync(videoPagePath, "utf8");
    if (!html.includes(`<link rel="canonical" href="${expectedCanonical}"`)) {
      errors.push("Video watch page canonical is missing or incorrect.");
    }
    if (!html.includes('id="structured-data-video"') || !html.includes('"@type":"VideoObject"')) {
      errors.push("Video watch page is missing VideoObject structured data.");
    }
    if (!html.includes(escapeAttribute(video.privacyEmbedUrl))) {
      errors.push("Video watch page is missing the privacy-enhanced YouTube embed.");
    }
    if (!html.includes(video.transcript)) {
      errors.push("Video watch page is missing the visible transcript.");
    }
  }

  if (!fs.existsSync(birthdayPagePath) || !fs.readFileSync(birthdayPagePath, "utf8").includes(`/videos/${video.slug}/`)) {
    errors.push("Birthday freebies page is missing the internal video link.");
  }

  if (!fs.existsSync(sitemapPath)) {
    errors.push("Sitemap was not generated for video validation.");
  } else {
    const sitemap = fs.readFileSync(sitemapPath, "utf8");
    if (!sitemap.includes(`<loc>${expectedCanonical}</loc>`)) {
      errors.push("Video watch page is missing from the sitemap.");
    }
    if (!sitemap.includes(`<video:player_loc>${escapeXml(video.embedUrl)}</video:player_loc>`)) {
      errors.push("Video sitemap metadata is missing the player URL.");
    }
  }

  getCompetitionFeaturedVideos(activeCompetitions).forEach(({ competition, video: competitionVideo }) => {
    const competitionVideoRelativePath = path.join("videos", competitionVideo.slug, "index.html");
    const competitionVideoPagePath = path.join(ROOT_DIR, competitionVideoRelativePath);
    const competitionPagePath = path.join(ROOT_DIR, "competition", competitionVideo.competitionSlug, "index.html");
    const competitionVideoCanonical = `${shared.CANONICAL_ORIGIN}/videos/${competitionVideo.slug}/`;

    if (!fs.existsSync(competitionVideoPagePath)) {
      errors.push(`Competition video watch page was not generated: ${competitionVideoRelativePath}`);
      return;
    }

    const videoHtml = fs.readFileSync(competitionVideoPagePath, "utf8");
    if (!videoHtml.includes(`<link rel="canonical" href="${competitionVideoCanonical}"`)) {
      errors.push(`Competition video canonical is missing or incorrect: ${competitionVideo.slug}.`);
    }
    if (!videoHtml.includes('id="structured-data-video"') || !videoHtml.includes('"@type":"VideoObject"')) {
      errors.push(`Competition video page is missing VideoObject structured data: ${competitionVideo.slug}.`);
    }
    if (!videoHtml.includes(escapeAttribute(competitionVideo.privacyEmbedUrl))) {
      errors.push(`Competition video page is missing its privacy-enhanced YouTube embed: ${competitionVideo.slug}.`);
    }
    if (!videoHtml.includes(escapeHtml(competitionVideo.summary))) {
      errors.push(`Competition video page is missing its visible summary: ${competitionVideo.slug}.`);
    }
    if (videoHtml.includes(GUEST_ADS_SCRIPT_SRC)) {
      errors.push(`Competition video page must remain ad-free: ${competitionVideo.slug}.`);
    }
    const expectedActiveNavigationPath = shared.isPaidEntryCompetition(competition)
      ? "/paid-entry-competitions/"
      : "/competitions/";
    if (!videoHtml.includes(`href="${expectedActiveNavigationPath}" aria-current="page"`)) {
      errors.push(`Competition video page is missing the expected active navigation state: ${competitionVideo.slug}.`);
    }
    if (competitionVideo.alternateWatchUrl) {
      const alternateId = String(competitionVideo.alternateWatchUrl).split("/").filter(Boolean).pop();
      if (alternateId && videoHtml.includes(`/embed/${alternateId}`)) {
        errors.push(`Competition video page must embed only the primary video: ${competitionVideo.slug}.`);
      }
    }

    if (!fs.existsSync(competitionPagePath)) {
      errors.push(`Competition source page is missing for video: ${competitionVideo.competitionSlug}.`);
    } else {
      const competitionHtml = fs.readFileSync(competitionPagePath, "utf8");
      if (!competitionHtml.includes(`/videos/${competitionVideo.slug}/`)) {
        errors.push(`Competition page is missing its dedicated video link: ${competitionVideo.competitionSlug}.`);
      }
      if (!competitionHtml.includes(escapeAttribute(competitionVideo.privacyEmbedUrl))) {
        errors.push(`Competition page is missing its primary video embed: ${competitionVideo.competitionSlug}.`);
      }
      if (shared.isPaidEntryCompetition(competition) && (competitionHtml.includes(GUEST_ADS_SCRIPT_SRC) || competition.adsAllowed !== false)) {
        errors.push(`Paid-entry competition page with video must remain ad-free: ${competitionVideo.competitionSlug}.`);
      }
    }

    if (fs.existsSync(sitemapPath)) {
      const sitemap = fs.readFileSync(sitemapPath, "utf8");
      if (!sitemap.includes(`<loc>${competitionVideoCanonical}</loc>`)) {
        errors.push(`Competition video page is missing from the sitemap: ${competitionVideo.slug}.`);
      }
      if (!sitemap.includes(`<video:player_loc>${escapeXml(competitionVideo.embedUrl)}</video:player_loc>`)) {
        errors.push(`Competition video sitemap metadata is missing the player URL: ${competitionVideo.slug}.`);
      }
    }
  });

  if (errors.length > 0) {
    throw new Error(`[Video page checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function getSafeHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (_error) {
    return "official promoter site";
  }
}

function getOfficialSourceUrl(competition) {
  return competition.sourceUrl || competition.url;
}

function getOfficialSourceDomain(competition) {
  if (competition.sourceDomain) {
    return String(competition.sourceDomain).replace(/^www\./, "");
  }

  return getSafeHostname(getOfficialSourceUrl(competition));
}

function formatOptionalDate(dateString) {
  if (!dateString) {
    return "";
  }

  return shared.formatDate(dateString);
}

function getAbsoluteClosingLabel(date) { return `Closes ${shared.formatDate(date)}`; }

function getLocalIsoDate(date) {
  return shared.getSouthAfricanDate(date);
}

function getDetailCtaLabel(competition) {
  if (competition.officialDestinationType === "terms") return "View official terms";
  if (competition.officialDestinationType === "instructions") return "View official entry instructions";
  const entryCostType = String(competition.entryCostType || "").toLowerCase();
  const entryText = [competition.entryType, competition.entryChannel, ...(competition.tags || [])].join(" ").toLowerCase();

  if (isAutomaticEntryCompetition(competition)) {
    return "View official terms";
  }

  if (entryCostType === "paid-entry" || shared.getEntryCostLabel(competition) === "Paid entry") {
    return "Buy ticket on official page";
  }

  if (entryText.includes("whatsapp")) {
    return "Enter via official WhatsApp";
  }

  if (entryText.includes("ussd")) {
    return "Enter using official USSD code";
  }

  if (entryCostType === "app-required" || /\bapp\b/.test(entryText)) {
    return "Enter in the official app";
  }

  if (isSimpleBrandName(competition.brand)) {
    return `Enter on ${competition.brand}${getPossessiveSuffix(competition.brand)} site`;
  }

  return "View official entry page";
}

function isAutomaticEntryCompetition(competition) {
  const entryText = [competition.entryType, competition.entryChannel, ...(competition.tags || [])]
    .join(" ")
    .toLowerCase();
  return entryText.includes("automatic entry") || entryText.includes("automatic-entry");
}

function isSimpleBrandName(brand) {
  if (!brand) {
    return false;
  }

  const trimmed = String(brand).trim();
  return trimmed.length <= 24 && /^[A-Za-z0-9 .'-]+$/.test(trimmed) && !/[\/&()+]/.test(trimmed);
}

function getPossessiveSuffix(value) {
  return /s$/i.test(String(value).trim()) ? "'" : "'s";
}

function renderDetailCtaDataAttributes(competition, outPath, sourceDomain) {
  const attributes = {
    "data-competition-slug": shared.getCompetitionSlug(competition),
    "data-competition-title": competition.title,
    "data-brand": competition.brand || "",
    "data-category": competition.category || "",
    "data-entry-cost-type": competition.entryCostType || shared.getEntryCostLabel(competition),
    "data-entry-method": competition.entryChannel || competition.entryType || "",
    "data-source-domain": sourceDomain || "",
    "data-destination-path": outPath,
  };

  return Object.entries(attributes)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "")
    .map(([name, value]) => `${name}="${escapeAttribute(value)}"`)
    .join(" ");
}

function removeStaleCompetitionDirectories(validCompetitionSlugs, validOutSlugs) {
  removeStaleSlugDirectories(path.join(ROOT_DIR, "competition"), validCompetitionSlugs, "competition");
  removeStaleSlugDirectories(path.join(ROOT_DIR, "out"), validOutSlugs, "out", {
    preservedSlugs: new Set(["opportunity", "student", "resources"]),
  });
}

function removeStaleOpportunityDirectories(validDetailSlugs, validExitSlugs) {
  const detailDirectory = path.join(ROOT_DIR, "opportunity");
  const exitDirectory = path.join(ROOT_DIR, "out", "opportunity");
  removeStaleSlugDirectories(detailDirectory, validDetailSlugs, "Opportunity detail");
  removeStaleSlugDirectories(exitDirectory, validExitSlugs, "Opportunity exit");
  removeDirectoryIfEmpty(detailDirectory);
  removeDirectoryIfEmpty(exitDirectory);
}

function removeStaleSlugDirectories(managedDirectory, validSlugs, label, options = {}) {
  if (!fs.existsSync(managedDirectory)) {
    return;
  }
  const preservedSlugs = options.preservedSlugs instanceof Set ? options.preservedSlugs : new Set();

  fs.readdirSync(managedDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .forEach((entry) => {
      if (validSlugs.has(entry.name) || preservedSlugs.has(entry.name)) {
        return;
      }

      const resolvedManaged = path.resolve(managedDirectory);
      const stalePath = path.resolve(resolvedManaged, entry.name);
      const workspaceRelative = path.relative(ROOT_DIR, resolvedManaged);
      if (!workspaceRelative || workspaceRelative.startsWith("..") || path.isAbsolute(workspaceRelative)
        || path.dirname(stalePath) !== resolvedManaged || fs.lstatSync(stalePath).isSymbolicLink()
        || fs.realpathSync(stalePath) !== stalePath) {
        throw new Error(`Refusing cleanup outside the managed workspace directory: ${stalePath}`);
      }
      fs.rmSync(stalePath, { recursive: true, force: true });
      console.log(`[generate-pages] Removed stale ${label} directory: ${stalePath}`);
    });
}

function removeDirectoryIfEmpty(directoryPath) {
  if (fs.existsSync(directoryPath) && fs.readdirSync(directoryPath).length === 0) {
    fs.rmdirSync(directoryPath);
  }
}

function removeStaleTagDirectories(routeContexts) {
  const validTagSlugs = new Set(
    routeContexts.filter((routeContext) => routeContext.type === "tag").map((routeContext) => routeContext.slug)
  );
  const tagDirectory = path.join(ROOT_DIR, "tag");

  if (!fs.existsSync(tagDirectory)) {
    return;
  }

  fs.readdirSync(tagDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .forEach((entry) => {
      if (validTagSlugs.has(entry.name)) {
        return;
      }

      const stalePath = path.join(tagDirectory, entry.name);
      fs.rmSync(stalePath, { recursive: true, force: true });
      console.log(`[generate-pages] Removed stale tag directory: ${stalePath}`);
    });
}

function removeStaleBrandDirectories(generatedBrandPages) {
  const validBrandSlugs = new Set(generatedBrandPages.map((brandPage) => brandPage.slug));
  const brandDirectory = path.join(ROOT_DIR, "brand");

  if (!fs.existsSync(brandDirectory)) {
    return;
  }

  fs.readdirSync(brandDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .forEach((entry) => {
      if (validBrandSlugs.has(entry.name)) {
        return;
      }

      const stalePath = path.join(brandDirectory, entry.name);
      fs.rmSync(stalePath, { recursive: true, force: true });
      console.log(`[generate-pages] Removed stale brand directory: ${stalePath}`);
    });
}

function removeStaleVerticalDirectories(generatedVerticalPages) {
  const validVerticalSlugs = new Set(generatedVerticalPages.map((page) => page.slug));

  VERTICAL_PAGE_SLUGS.forEach((slug) => {
    if (validVerticalSlugs.has(slug)) {
      return;
    }

    const stalePath = path.join(ROOT_DIR, slug);
    if (!fs.existsSync(stalePath)) {
      return;
    }

    fs.rmSync(stalePath, { recursive: true, force: true });
    console.log(`[generate-pages] Removed stale vertical directory: ${stalePath}`);
  });
}

function removeLegacyHomeDirectory() {
  const legacyHomeDirectory = path.join(ROOT_DIR, "home");

  if (!fs.existsSync(legacyHomeDirectory)) {
    return;
  }

  fs.rmSync(legacyHomeDirectory, { recursive: true, force: true });
  console.log(`[generate-pages] Removed stale directory: ${legacyHomeDirectory}`);
}

function removeLegacyNestedSiteDirectory() {
  const legacyNestedSiteDirectory = path.join(ROOT_DIR, "free-hub");

  if (!fs.existsSync(legacyNestedSiteDirectory)) {
    return;
  }

  const nestedSiteLooksGenerated =
    fs.existsSync(path.join(legacyNestedSiteDirectory, "index.html")) &&
    fs.existsSync(path.join(legacyNestedSiteDirectory, "sitemap.xml")) &&
    fs.existsSync(path.join(legacyNestedSiteDirectory, "competition"));

  if (!nestedSiteLooksGenerated) {
    console.warn(
      `[generate-pages] Skipped removing unexpected nested directory: ${legacyNestedSiteDirectory}`
    );
    return;
  }

  fs.rmSync(legacyNestedSiteDirectory, { recursive: true, force: true });
  console.log(`[generate-pages] Removed stale directory: ${legacyNestedSiteDirectory}`);
}

function runStaticSeoChecks(routeContexts = []) {
  const errors = [];
  const sitemapPath = path.join(ROOT_DIR, "sitemap.xml");
  const sitemap = fs.readFileSync(sitemapPath, "utf8");
  const locMatches = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1].trim());

  routeContexts.forEach((routeContext) => {
    const filePath = routeContext.path === "/"
      ? path.join(ROOT_DIR, "index.html")
      : path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html");
    const html = fs.readFileSync(filePath, "utf8");
    const loaderCount = html.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
    const paidEntryHub = routeContext.type === "hub" && routeContext.slug === "paid-entry-competitions";
    const expectedCount = routeContext.noindex === true || paidEntryHub ? 0 : 1;

    if (loaderCount !== expectedCount) {
      errors.push(`Guest-ad loader count is ${loaderCount}; expected ${expectedCount} in: ${filePath}`);
    }
  });

  getContentIndexFiles().forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");
    const loaderCount = html.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
    if (loaderCount !== 1) {
      errors.push(`Public content index guest-ad loader count is ${loaderCount}; expected 1 in: ${filePath}`);
    }
  });

  if (locMatches.some((url) => url.includes("/out/"))) {
    errors.push("Sitemap contains /out/ URLs, which must stay non-indexable.");
  }

  locMatches.forEach((url) => {
    const pathname = new URL(url).pathname;
    if (pathname !== "/" && !pathname.endsWith("/")) {
      errors.push(`Sitemap URL missing trailing slash (likely redirect): ${url}`);
    }

    const filePath =
      pathname === "/"
        ? path.join(ROOT_DIR, "index.html")
        : path.join(ROOT_DIR, pathname.replace(/^\//, ""), "index.html");

    if (!fs.existsSync(filePath)) {
      errors.push(`Sitemap URL points to missing file: ${url}`);
      return;
    }

    const html = fs.readFileSync(filePath, "utf8");
    const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)"/i);
    if (!canonicalMatch) {
      errors.push(`Missing canonical tag in: ${filePath}`);
      return;
    }

    if (canonicalMatch[1] !== url) {
      errors.push(`Canonical mismatch for ${url}. Found: ${canonicalMatch[1]}`);
    }
  });

  const htmlFiles = [
    path.join(ROOT_DIR, "index.html"),
    ...routeContexts
      .filter((routeContext) => routeContext.type !== "home")
      .map((routeContext) => path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "competition")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "opportunity")),
    ...getPublicTrustPageDefinitions().map((page) => path.join(ROOT_DIR, page.slug, "index.html")),
    ...getContentIndexFiles(),
  ];

  htmlFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");
    const guestAdLoaderCount = html.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
    if (guestAdLoaderCount > 1) {
      errors.push(`Duplicate guest-ad loader found in: ${filePath}`);
    }
    if (containsAdsterraVendorUrl(html)) {
      errors.push(`Adsterra vendor URL was emitted directly into generated HTML: ${filePath}`);
    }
    const badStructuredDataUrl = html.match(/"url":"https:\/\/freehub\.co\.za\/competition\/[^"]*[^\/]"/);
    if (badStructuredDataUrl) {
      errors.push(`Structured data competition URL missing trailing slash in: ${filePath}`);
    }

    const internalHrefRegex = /href="(\/(?:competition|opportunity|out\/opportunity|category|tag|brand|brands)\/[^"]*)"/g;
    const internalHrefMatches = [...html.matchAll(internalHrefRegex)];
    internalHrefMatches.forEach((match) => {
      const href = match[1];
      if (!href.endsWith("/")) {
        errors.push(`Internal href missing trailing slash in ${filePath}: ${href}`);
      }
    });
  });

  if (errors.length > 0) {
    throw new Error(`[SEO checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }

  runFreeResourceChecks();
}

function runFreeResourceChecks() {
  const errors = [];
  const seenNames = new Set();
  const requiredFields = [
    "name",
    "category",
    "categoryLabel",
    "officialUrl",
    "bestFor",
    "freeDetails",
    "requirements",
    "watchOut",
    "datePublished",
    "lastReviewed",
    "dateModified",
  ];
  const resourceCategoriesUsed = new Set(
    getPublicTrustPageDefinitions().flatMap((page) => (Array.isArray(page.resourceCategories) ? page.resourceCategories : []))
  );

  FREE_RESOURCES.forEach((resource) => {
    const label = resource.name || "(unnamed free resource)";

    if (seenNames.has(label)) {
      errors.push(`Duplicate free resource name: ${label}`);
    }
    seenNames.add(label);

    requiredFields.forEach((field) => {
      if (!resource[field]) {
        errors.push(`Free resource missing ${field}: ${label}`);
      }
    });

    ["datePublished", "lastReviewed", "dateModified"].forEach((field) => {
      if (resource[field] && !normalizeIsoDateString(resource[field])) {
        errors.push(`Free resource has invalid ${field}: ${label}`);
      }
    });

    try {
      const url = new URL(resource.officialUrl);
      if (!["http:", "https:"].includes(url.protocol)) {
        errors.push(`Free resource URL must be http or https: ${label}`);
      }
    } catch (error) {
      errors.push(`Free resource has invalid officialUrl: ${label}`);
    }
  });

  resourceCategoriesUsed.forEach((category) => {
    if (!FREE_RESOURCES.some((resource) => resource.category === category)) {
      errors.push(`Trust page references free-resource category with no resources: ${category}`);
    }
  });

  getPublicTrustPageDefinitions().filter((page) => Array.isArray(page.resourceCategories) && page.resourceCategories.length > 0).forEach(
    (page) => {
      if (!page.datePublished || !page.dateModified) {
        errors.push(`Free-resource page must define explicit datePublished and dateModified: ${page.slug}`);
      }

      const isReviewedSamplesEditorialDate =
        page.slug === "free-samples-south-africa" && ["2026-07-23", "2026-07-31", "2026-10-02"].includes(page.dateModified);
      const isReviewedCourseEditorialDate =
        page.slug === COURSE_GUIDE.slug && ["2026-10-05", "2026-11-26", "2026-12-03"].includes(page.dateModified);
      const isReviewedFreeStuffEditorialDate =
        page.slug === "free-stuff-south-africa" && ["2026-10-11", "2026-11-02"].includes(page.dateModified);
      if (page.dateModified === BUILD_DATE_ISO && page.dateModified !== page.datePublished && !isReviewedSamplesEditorialDate && !isReviewedCourseEditorialDate && !isReviewedFreeStuffEditorialDate) {
        errors.push(`Free-resource page dateModified appears to be using build date by default: ${page.slug}`);
      }
    }
  );

  if (errors.length > 0) {
    throw new Error(`[Free resource checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function runCrawlerVisibleTextChecks(routeContexts = []) {
  const errors = [];
  const crawlerVisibleStrings = [
    "No competitions match",
    "Loading competitions",
    "Unable to load competitions",
    "ad placeholder",
  ];
  const htmlFiles = [
    path.join(ROOT_DIR, "index.html"),
    path.join(ROOT_DIR, "404.html"),
    ...routeContexts
      .filter((routeContext) => routeContext.type !== "home")
      .map((routeContext) => path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "competition")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "opportunity")),
    ...getPublicTrustPageDefinitions().map((page) => path.join(ROOT_DIR, page.slug, "index.html")),
    ...getContentIndexFiles(),
  ].filter((filePath) => fs.existsSync(filePath));

  htmlFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");
    crawlerVisibleStrings.forEach((text) => {
      if (html.includes(text)) {
        errors.push(`Crawler-visible placeholder or false empty-state text found in ${filePath}: ${text}`);
      }
    });
  });

  if (errors.length > 0) {
    throw new Error(`[Crawler-visible text checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function runLifecycleStaticChecks(
  allCompetitions,
  activeCompetitions,
  noindexActiveCompetitions,
  expiredArchiveCompetitions,
  expiredLowValueCompetitions,
  routeContexts = [],
  activeOpportunities = [],
  tombstoneOpportunities = []
) {
  const errors = [];
  const activeSlugs = new Set(activeCompetitions.map((competition) => shared.getCompetitionSlug(competition)));
  const noindexActiveSlugs = new Set(noindexActiveCompetitions.map((competition) => shared.getCompetitionSlug(competition)));
  const expiredCompetitions = [...expiredArchiveCompetitions, ...expiredLowValueCompetitions];
  const expiredSlugs = new Set(expiredCompetitions.map((competition) => shared.getCompetitionSlug(competition)));
  const confirmedResultSlugs = new Set(
    expiredArchiveCompetitions
      .filter(shared.isIndexableConfirmedResultCompetition)
      .map((competition) => shared.getCompetitionSlug(competition))
  );
  const sitemap = fs.readFileSync(path.join(ROOT_DIR, "sitemap.xml"), "utf8");

  activeCompetitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    const outPath = path.join(ROOT_DIR, "out", slug, "index.html");

    if (!sitemap.includes(`/competition/${slug}/`)) {
      errors.push(`Active published competition is missing from sitemap: ${slug}`);
    }

    if (!fs.existsSync(detailPath)) {
      errors.push(`Active published competition detail page missing: ${slug}`);
      return;
    }

    const html = fs.readFileSync(detailPath, "utf8");
    if (!html.includes('name="robots" content="index, follow, max-image-preview:large"')) {
      errors.push(`Active published competition missing index robots directive: ${slug}`);
    }
    const guestAdLoaderCount = html.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
    const expectedGuestAdLoaderCount = shared.competitionAllowsAds(competition) ? 1 : 0;
    if (guestAdLoaderCount !== expectedGuestAdLoaderCount) {
      errors.push(
        `Active competition guest-ad loader count is ${guestAdLoaderCount}; expected ${expectedGuestAdLoaderCount}: ${slug}`
      );
    }
    if (!fs.existsSync(outPath)) {
      errors.push(`Active competition outbound page missing: ${slug}`);
    } else {
      const outHtml = fs.readFileSync(outPath, "utf8");
      const outboundLoaderCount = outHtml.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
      const outboundHandoffGateCount = outHtml.split(`src="${OUTBOUND_HANDOFF_SCRIPT_SRC}"`).length - 1;
      if (outboundLoaderCount !== expectedGuestAdLoaderCount) {
        errors.push(
          `Active competition outbound guest-ad loader count is ${outboundLoaderCount}; expected ${expectedGuestAdLoaderCount}: ${slug}`
        );
      }
      if (outboundHandoffGateCount !== expectedGuestAdLoaderCount) {
        errors.push(
          `Active competition outbound handoff-gate count is ${outboundHandoffGateCount}; expected ${expectedGuestAdLoaderCount}: ${slug}`
        );
      }
      if (containsAdsterraVendorUrl(outHtml)) {
        errors.push(`Active competition outbound page emits an Adsterra vendor URL directly: ${slug}`);
      }
    }
  });

  noindexActiveCompetitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    const outPath = path.join(ROOT_DIR, "out", slug, "index.html");

    if (sitemap.includes(`/competition/${slug}/`)) {
      errors.push(`Noindex competition page is included in sitemap: ${slug}`);
    }

    if (!fs.existsSync(detailPath)) {
      errors.push(`Noindex active competition detail page missing: ${slug}`);
      return;
    }

    const html = fs.readFileSync(detailPath, "utf8");
    if (!html.includes('name="robots" content="noindex, follow"')) {
      errors.push(`Noindex active competition missing noindex robots directive: ${slug}`);
    }
    if (
      html.includes("/shared/guest-ads.js") ||
      containsAdsterraVendorUrl(html) ||
      html.includes("ad-slot")
    ) {
      errors.push(`Noindex active competition includes ad markup: ${slug}`);
    }
    if (fs.existsSync(outPath)) {
      const outHtml = fs.readFileSync(outPath, "utf8");
      if (
        outHtml.includes("/shared/guest-ads.js") ||
        outHtml.includes("/shared/outbound-handoff.js") ||
        containsAdsterraVendorUrl(outHtml)
      ) {
        errors.push(`Noindex active competition outbound page includes guest-ad markup: ${slug}`);
      }
    }
  });

  expiredCompetitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    const confirmedResult = shared.isIndexableConfirmedResultCompetition(competition);
    const indexableClosed = shared.isIndexableClosedCompetition(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    const outPath = path.join(ROOT_DIR, "out", slug, "index.html");

    if (!fs.existsSync(detailPath)) {
      errors.push(`Expired archive page was not generated: ${slug}`);
      return;
    }

    const html = fs.readFileSync(detailPath, "utf8");
    const archiveLeadSection = html.split("Current competitions you may like")[0] || html;
    const expectedClosedBanner = shared.isEditorialPromotionEnded(competition)
      ? "FreeHub has stopped promoting this competition." : "This competition has closed.";
    if (!html.includes(expectedClosedBanner)) {
      errors.push(`Expired archive page missing closed banner: ${slug}`);
    }
    const expectedRobots = indexableClosed
      ? 'name="robots" content="index, follow, max-image-preview:large"'
      : 'name="robots" content="noindex, follow"';
    if (!html.includes(expectedRobots)) {
      errors.push(`Expired competition page has the wrong robots directive: ${slug}`);
    }
    const expiredLoaderCount = html.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
    const expectedExpiredLoaderCount = shared.competitionAllowsAds(competition) ? 1 : 0;
    if (expiredLoaderCount !== expectedExpiredLoaderCount) {
      errors.push(
        `Expired competition guest-ad loader count is ${expiredLoaderCount}; expected ${expectedExpiredLoaderCount}: ${slug}`
      );
    }
    if (containsAdsterraVendorUrl(html)) {
      errors.push(`Expired competition page emits an Adsterra vendor URL directly: ${slug}`);
    }
    if (confirmedResult) {
      if (!html.includes("Winner confirmed") || !html.includes(escapeAttribute(competition.resultSourceUrl))) {
        errors.push(`Confirmed result page is missing visible result evidence: ${slug}`);
      }
    }
    if (!html.includes("Current competitions you may like")) {
      errors.push(`Expired archive page missing active related section: ${slug}`);
    }
    if (/(Closing soon|Trending|Last chance|Ends today|Ends in \d+ day)/i.test(archiveLeadSection)) {
      errors.push(`Expired archive page still exposes active status messaging: ${slug}`);
    }
    if (
      /href="\/out\//.test(archiveLeadSection) ||
      /<a[^>]*>\s*Enter (Competition|Now|on|via|using)/i.test(archiveLeadSection)
    ) {
      errors.push(`Expired archive page still exposes active entry CTA: ${slug}`);
    }
    if (fs.existsSync(outPath)) {
      errors.push(`Expired competition has generated /out/ page: ${slug}`);
    }
    const resultIsInSitemap = sitemap.includes(`/competition/${slug}/`);
    if (indexableClosed && !resultIsInSitemap) {
      errors.push(`Closed public competition page is missing from sitemap: ${slug}`);
    }
    if (!indexableClosed && resultIsInSitemap) {
      errors.push(`Restricted expired competition page is included in sitemap: ${slug}`);
    }
  });

  expiredLowValueCompetitions.forEach((competition) => {
    const slug = shared.getCompetitionSlug(competition);
    if (sitemap.includes(`/competition/${slug}/`)) {
      errors.push(`Low-value expired page is included in sitemap: ${slug}`);
    }
  });

  const collectionFiles = [
    path.join(ROOT_DIR, "index.html"),
    ...routeContexts
      .filter((routeContext) => routeContext.type !== "home")
      .map((routeContext) => path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html")),
  ].filter((filePath) => fs.existsSync(filePath));

  const homepagePath = path.join(ROOT_DIR, "index.html");
  if (fs.existsSync(homepagePath)) {
    const homepageHtml = fs.readFileSync(homepagePath, "utf8");
    const topPickCardCount = (homepageHtml.match(/class="top-pick-card"/g) || []).length;
    const topPickSlugs = [...homepageHtml.matchAll(/<article class="top-pick-card"[\s\S]*?href="\/competition\/([^/]+)\//g)].map(
      (match) => match[1]
    );
    const duplicateTopPickSlugs = topPickSlugs.filter((slug, index) => topPickSlugs.indexOf(slug) !== index);

    if (topPickCardCount > 3) {
      errors.push(`Homepage has more than 3 top-pick cards: ${topPickCardCount}`);
    }

    if (duplicateTopPickSlugs.length > 0) {
      errors.push(`Homepage top picks contain duplicate competitions: ${Array.from(new Set(duplicateTopPickSlugs)).join(", ")}`);
    }
  }

  collectionFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8").replace(/<section[^>]*data-closed-competition-links[\s\S]*?<\/section>/g, "");
    expiredSlugs.forEach((slug) => {
      if (html.includes(`/competition/${slug}/`)) {
        const isConfirmedResultHubLink =
          filePath === path.join(ROOT_DIR, "competitions", "index.html") &&
          confirmedResultSlugs.has(slug) &&
          html.includes("Recently confirmed competition results");
        if (isConfirmedResultHubLink) {
          return;
        }
        errors.push(`Expired competition leaks into active listing page ${filePath}: ${slug}`);
      }
    });
    noindexActiveSlugs.forEach((slug) => {
      if (html.includes(`/competition/${slug}/`)) {
        errors.push(`Noindex competition leaks into public listing page ${filePath}: ${slug}`);
      }
    });
  });

  allCompetitions
    .filter((competition) => !activeSlugs.has(shared.getCompetitionSlug(competition)))
    .filter((competition) => !noindexActiveSlugs.has(shared.getCompetitionSlug(competition)))
    .filter(
      (competition) =>
        competition.verificationStatus !== "published" ||
        competition.doNotPublish === true ||
        competition.publicationStatus === "held" ||
        shared.isClubOnlyCompetition(competition)
    )
    .forEach((competition) => {
      const slug = shared.getCompetitionSlug(competition);
      const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
      if (fs.existsSync(detailPath)) {
        errors.push(`Held or unverified competition generated a public detail page: ${slug}`);
      }
    });

  activeOpportunities.forEach(({ opportunity }) => {
    const detailRoute = opportunityData.getOpportunityDetailPath(opportunity);
    const exitRoute = opportunityData.getOpportunityExitPath(opportunity);
    const detailPath = path.join(ROOT_DIR, detailRoute.replace(/^\//, ""), "index.html");
    const exitPath = path.join(ROOT_DIR, exitRoute.replace(/^\//, ""), "index.html");
    if (!fs.existsSync(detailPath)) errors.push(`Active Opportunity detail page missing: ${opportunity.slug}`);
    if (!fs.existsSync(exitPath)) errors.push(`Active Opportunity exit page missing: ${opportunity.slug}`);
    if (!sitemap.includes(`${shared.CANONICAL_ORIGIN}${detailRoute}`)) {
      errors.push(`Active Opportunity is missing from sitemap: ${opportunity.slug}`);
    }
    if (sitemap.includes(`${shared.CANONICAL_ORIGIN}${exitRoute}`)) {
      errors.push(`Opportunity exit route is included in sitemap: ${opportunity.slug}`);
    }
    if (fs.existsSync(detailPath)) {
      const html = fs.readFileSync(detailPath, "utf8");
      if (!html.includes('name="robots" content="index, follow, max-image-preview:large"')) {
        errors.push(`Active Opportunity detail is not indexable: ${opportunity.slug}`);
      }
      if (!html.includes(`href="${exitRoute}"`)) {
        errors.push(`Active Opportunity detail CTA bypasses exit route: ${opportunity.slug}`);
      }
      if (html.includes("/shared/guest-ads.js") || containsAdsterraVendorUrl(html)) {
        errors.push(`Active Opportunity detail page includes guest-ad markup: ${opportunity.slug}`);
      }
    }
    if (fs.existsSync(exitPath)) {
      const exitHtml = fs.readFileSync(exitPath, "utf8");
      const loaderCount = exitHtml.split(`src="${GUEST_ADS_SCRIPT_SRC}"`).length - 1;
      const handoffGateCount = exitHtml.split(`src="${OUTBOUND_HANDOFF_SCRIPT_SRC}"`).length - 1;
      if (loaderCount !== 1 || handoffGateCount !== 1 || containsAdsterraVendorUrl(exitHtml)) {
        errors.push(`Active Opportunity exit page does not contain exactly one first-party guest-ad gate: ${opportunity.slug}`);
      }
    }
  });

  tombstoneOpportunities.forEach(({ opportunity, lifecycleState }) => {
    const detailRoute = opportunityData.getOpportunityDetailPath(opportunity);
    const exitRoute = opportunityData.getOpportunityExitPath(opportunity);
    const detailPath = path.join(ROOT_DIR, detailRoute.replace(/^\//, ""), "index.html");
    const exitPath = path.join(ROOT_DIR, exitRoute.replace(/^\//, ""), "index.html");
    if (!fs.existsSync(detailPath)) {
      errors.push(`${lifecycleState} Opportunity tombstone missing: ${opportunity.slug}`);
      return;
    }
    const html = fs.readFileSync(detailPath, "utf8");
    if (!html.includes('name="robots" content="noindex, follow"')) {
      errors.push(`${lifecycleState} Opportunity tombstone is not noindex: ${opportunity.slug}`);
    }
    if (html.includes(opportunity.sourceUrl) || html.includes(exitRoute) || html.includes('id="structured-data-opportunity"')) {
      errors.push(`${lifecycleState} Opportunity tombstone exposes an active campaign path or schema: ${opportunity.slug}`);
    }
    if (fs.existsSync(exitPath)) errors.push(`${lifecycleState} Opportunity retained an exit route: ${opportunity.slug}`);
    if (sitemap.includes(`${shared.CANONICAL_ORIGIN}${detailRoute}`)) {
      errors.push(`${lifecycleState} Opportunity tombstone is included in sitemap: ${opportunity.slug}`);
    }
  });

  if (errors.length > 0) {
    throw new Error(`[Lifecycle checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function runGlobalCtaChecks(routeContexts = []) {
  const errors = [];
  const htmlFiles = [
    path.join(ROOT_DIR, "index.html"),
    path.join(ROOT_DIR, "404.html"),
    ...routeContexts
      .filter((routeContext) => routeContext.type !== "home")
      .map((routeContext) => path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html")),
    ...getPublicTrustPageDefinitions().map((page) => path.join(ROOT_DIR, page.slug, "index.html")),
    ...getContentIndexFiles(),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "competition")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "opportunity")),
  ].filter((filePath, index, files) => fs.existsSync(filePath) && files.indexOf(filePath) === index);

  htmlFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");

    if (!html.includes(WHATSAPP_CHANNEL_URL)) {
      errors.push(`Public content page missing WhatsApp Channel link: ${filePath}`);
    }

    if (!html.includes(FACEBOOK_PAGE_URL)) {
      errors.push(`Public content page missing Facebook Page link: ${filePath}`);
    }

    if (!html.includes("data-freehub-auth")) {
      errors.push(`Public content page missing Google/email alert signup panel: ${filePath}`);
    }

    if (!html.includes("/shared/auth-ui.js")) {
      errors.push(`Public content page missing auth UI script: ${filePath}`);
    }
  });

  if (errors.length > 0) {
    throw new Error(`[Global CTA checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function runImageQualityChecks(routeContexts = []) {
  const errors = [];
  const htmlFiles = [
    path.join(ROOT_DIR, "index.html"),
    ...routeContexts
      .filter((routeContext) => routeContext.type !== "home")
      .map((routeContext) => path.join(ROOT_DIR, routeContext.path.replace(/^\//, "").replace(/\/$/, ""), "index.html")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "competition")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "opportunity")),
    ...getContentIndexFiles(),
  ];

  const dataUriImageRegex = /<img[^>]+src="data:image\/svg\+xml/i;
  const dataUriBgRegex = /background-image:\s*url\('data:image\/svg\+xml/i;

  htmlFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");

    if (dataUriImageRegex.test(html)) {
      errors.push(`Rendered SVG data URI image found in: ${filePath}`);
    }

    if (dataUriBgRegex.test(html)) {
      errors.push(`Rendered SVG data URI background image found in: ${filePath}`);
    }
  });

  if (errors.length > 0) {
    throw new Error(`[Image QA checks failed]\n${errors.map((error) => `- ${error}`).join("\n")}`);
  }
}

function getNestedIndexFiles(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(directory, entry.name, "index.html"))
    .filter((filePath) => fs.existsSync(filePath));
}

function getContentIndexFiles() {
  return getContentSitemapEntries().map((entry) => path.join(ROOT_DIR, entry.slug, "index.html"));
}

function normalizeStaticPath(pathname) {
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function escapeScript(value) {
  return String(value).replace(/<\/script/gi, "<\\/script");
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getGroceryRenderer(preview = false) {
  return grocery.createGroceryRenderer({
    escapeHtml, escapeAttribute, escapeScript, images: listingImages,
    stylesheet: getStylesheetHref("/"), navigation: renderTopNavigation({ active: "offers" }),
    footer: renderSiteFooter({ includeAuthPanel: !preview }), preview,
    trackingHead: GUEST_ADS_SCRIPT + renderGoogleTagManagerHead("{ page_type: 'grocery_savings' }") + renderMetaPixelHead(),
    trackingBody: renderGoogleTagManagerNoScript() + renderMetaPixelNoScript(),
  });
}

function writeGroceryPreview() {
  const registry = JSON.parse(fs.readFileSync(OFFERS_PATH, "utf8"));
  grocery.validateGroceryData(registry, listingImages);
  const prices = grocery.getGroceryPrices(registry, { asOfDate: LIFECYCLE_REFERENCE_DATE_ISO, preview: true });
  const renderer = getGroceryRenderer(true);
  // Remove only these managed preview deals before applying today's review gate.
  for (const price of grocery.settings.priceChecks) {
    const offer = registry.find(item => item.id === price.offerId);
    const target = path.join(ROOT_DIR, offerData.getOfferPath(offer), "index.html");
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
  const write = (route, html) => {
    const directory = path.resolve(ROOT_DIR, route);
    if (!directory.startsWith(ROOT_DIR + path.sep)) throw new Error("Invalid grocery preview path");
    fs.mkdirSync(directory, { recursive: true });
    writeGeneratedFile(path.join(directory, "index.html"), html);
  };
  grocery.getGroceryPages({ preview: true }).forEach(page => write(page.slug, renderer.renderPage(page, prices)));
  prices.forEach(price => write(`deal/${price.offer.slug}`, renderer.renderOffer(price)));
  for (const route of ["offers", "guides", "blog"]) {
    const file = path.join(ROOT_DIR, route, "index.html");
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, "utf8")
      .replace(/<section class="offer-trust" data-grocery-preview>[\s\S]*?<\/section>/g, "")
      .replace(/(<main[^>]*>)/, '$1<section class="offer-trust" data-grocery-preview><strong>Grocery Savings — private preview.</strong> <a href="/grocery-savings/">Explore the new guides and price-checked finds →</a></section>');
    fs.writeFileSync(file, html);
  }
  return { pages: grocery.settings.pages.length, priceChecks: prices.length, publicationStatus: grocery.settings.publicationStatus };
}

if (require.main === module) main();
module.exports = { writeGroceryPreview };
