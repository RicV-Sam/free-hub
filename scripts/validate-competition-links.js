const fs = require("fs");
const path = require("path");
const shared = require("../shared/page-data.js");
const archiveSourceReviews = require("../data/archive/competition-source-reviews.json");
const { parseHtml } = require("./lib/baseline-utils.js");
const { applyCompetitionRetirements } = require("./lib/competition-retirements.js");
const {
  compareWarningBaseline,
  loadWarningBaseline,
  normalizeCompetitionWarning,
  printWarningComparison,
} = require("./lib/warning-baseline.js");
const { getCiNetworkInconclusiveReason } = require("./lib/ci-network-policy.js");

const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT_DIR, "data", "competitions.json");
const SITEMAP_PATH = path.join(ROOT_DIR, "sitemap.xml");

const args = new Set(process.argv.slice(2));
const publishedOnly = args.has("--published-only");
const jsonOnly = args.has("--json");
const allowCiNetworkInconclusive = args.has("--allow-ci-network-inconclusive");
const timeoutArg = process.argv.find((arg) => arg.startsWith("--timeout="));
const concurrencyArg = process.argv.find((arg) => arg.startsWith("--concurrency="));
const baselineArg = process.argv.find((arg) => arg.startsWith("--baseline="));
const timeoutMs = timeoutArg ? Number(timeoutArg.split("=")[1]) : 25000;
const concurrency = concurrencyArg ? Number(concurrencyArg.split("=")[1]) : 8;
const baselinePath = baselineArg ? baselineArg.slice("--baseline=".length) : "";
const manualRecheckDays = 30;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36 FreeHubValidator/1.0";
const REVIEWED_ARCHIVE_URLS = new Map([
  ["algoa-fm-eastern-cape-motors-fuel-vouchers-2026", [
    "https://www.algoafm.co.za/competition/win-a-fuel-voucher-with-eastern-cape-motors-ford-william-moffett"
  ]],
  ["algoa-montego-radio-cash-2026", [
    "https://www.algoafm.co.za/competition/win-with-montego-pet-nutrition"
  ]],
  ["algoa-proteas-australia-tickets-october-2026", [
    "https://www.algoafm.co.za/competition/win-10-tickets-to-see-the-proteas-take-on-australia"
  ]],
  ["mtn-algoa-big-walk-for-cancer-2026", [
    "https://www.algoafm.co.za/competition/win-up-to-r6-000-with-mtn-proud-telecommunications-partner-to-the-big-walk-for-cancer",
    "https://www.algoafm.co.za/assets/CompetitionTermsandConditions_%20MTN%20x%20Algoa%20FM.pdf"
  ]],
  ["ackermans-beauty-survey-december-2026", [
    "https://www.ackermans.co.za/blogs/blog/ackermans-beauty-survey-competition"
  ]],
  ["bed-bath-home-november-voucher-signup-2026", [
    "https://bedbathhome.co.za/pages/newsletter-signup"
  ]],
  ["dough-couture-christmas-giveaway-2026", [
    "https://doughcouture.co.za/pages/christmas-giveaway"
  ]],
  ["himalaya-winter-colouring-competition-2026", [
    "https://himalayawellness.co.za/pages/colour-and-win-with-himalaya"
  ]],
  ["lush-galactico-christmas-hunt-2026", [
    "https://lush.co.za/pages/12-days-of-christmas"
  ]],
  ["mally-win-your-cart-november-2026", [
    "https://mally.co.za/pages/win-your-cart-competition-terms-conditions"
  ]],
  ["water-filter-factory-october-2026", [
    "https://thewaterfilterfactory.co.za/pages/competition"
  ]]
]);
const APPROVED_MANUAL_OK_URLS = new Map([
  // Exact Clicks listings and Leroy Merlin Cornubia sections checked in Chrome on 22 December 2026.
  ["clicks-customer-satisfaction-survey-2027", "https://clicks.co.za/clubcard/competitions/customer-satisfaction-survey-competition"],
  ["clicks-feel-good-summer-cashback-2026", "https://clicks.co.za/clubcard/competitions/its-a-feel-good-summer-competition"],
  ["clicks-festive-beauty-box-2026", "https://clicks.co.za/clubcard/competitions/festive-beauty-box-competition"],
  ["clicks-have-your-say-december-january-clubcard-magazine", "https://clicks.co.za/clubcard/competitions/clubcard-magazine-december-2026-to-january-2027-have-your-say-competition"],
  ["clicks-la-roche-posay-anthelios-sun-2026", "https://clicks.co.za/clubcard/competitions/la-roche-posay-sun-competition"],
  ["clicks-trolley-dash-december-2026", "https://clicks.co.za/clubcard/competitions/clicks-trolley-dash-competition"],
  ["leroy-merlin-cornubia-vouchers-2026", "https://leroymerlin.co.za/terms-and-conditions#comp-homeowner"],
  ["leroy-merlin-cornubia-pro-hilux-2027", "https://leroymerlin.co.za/terms-and-conditions#comp-bakkie-cornubia"],
  // Exact Absolute Pets Spend & Win page and rules rendered in connected Chrome on 20 December 2026.
  ["absolute-pets-cat-in-the-hat-spend-and-win-2026", "https://www.absolutepets.com/cat-in-the-hat-competition"],
  // Exact Toughees and PEP campaign pages rendered in connected Chrome on 20 December 2026.
  ["toughees-tough-like-us-back-to-school-2027", "https://toughees.co.za/pages/back-to-school-competition-terms-conditions"],
  ["pep-plusmore-local-money-transfers-2027", "https://www.pepstores.com/pages/stand-to-win-your-share-of-r200-000"],
  // On 18 December the two public articles returned full rules (HTTP 200) while automated checks returned 403.
  ["admyt-festive-referral-2026", "https://support.admyt.com/hc/en-us/articles/41249962314013-Festive-Referral-Competition-Terms-and-Conditions-December-2026"],
  ["admyt-win10k-inactive-user-2026", "https://support.admyt.com/hc/en-us/articles/41250080858525-Inactive-User-Competition-Terms-Conditions-December-2026"],
  // Exact existing campaign rules reviewed in connected Chrome on 13 December 2026.
  ["computer-mania-festive-gift-guide-2026", "https://computermania.co.za/pages/win-r100-000-in-cash-festive-gift-guide"],
  ["techexchange-iphone-11-pro-256gb-draw", "https://techexchange.co.za/pages/competition-rules"],
  // Exact combined campaign page and rules reviewed in connected Chrome on 13 December 2026.
  ["algoa-pnp-care-like-champion-2026", "https://www.algoafm.co.za/care-like-a-champion-and-win-with-pick-n-pay"],
  // Official PDFs rendered in connected Chrome and read in full on 7 December 2026.
  ["capitec-connect-swiitchweek-recharge-2026", "https://www.capitecbank.co.za/globalassets/pages/competition-and-conditions/competitions/2026/sw26-capitec-connect-competition-tcs.pdf#page=1"],
  ["capitec-swiitchweek-jelly-bag-2026", "https://www.capitecbank.co.za/globalassets/pages/competition-and-conditions/competitions/2026/sw26-jelly-bag-giveaway-tcs.pdf#page=1"],
  // Exact existing competition URLs reviewed in connected Chrome on 6 December 2026.
  ["buco-festive-hilux-2026","https://www.buco.co.za/buco-win-a-toyota-hilux"],
  ["flysafair-first-car-rental-citroen-basalt","https://app.viralsweep.com/sweeps/full/ad14c7-243710?framed=1"],
  ["news24-good-news-gives-back-2026","https://specialprojects.news24.com/good-news-gives-back/index.html"],
  // Exact existing campaign pages and full terms rechecked on 30 November 2026.
  ["ackermans-a-plus-shop-spin-win-wardrobe-2026", "https://www.ackermans.co.za/blogs/financial-services/shop-spin-and-win-ackermans-a-competition"],
  ["verimark-road-to-200k-vouchers-2026", "https://www.verimark.co.za/road-to-200k/"],
  // Exact public campaign pages and full terms reviewed in the owner's Chrome
  // on 29 November 2026; source-access denials remain errors without this review.
  ["admyt-park-more-win-more-2026", "https://support.admyt.com/hc/en-us/articles/40376251454493-PARK-MORE-WIN-MORE-COMPETITION-RULES"],
  ["onedayonly-november-wallet-credit-2026", "https://deals.onedayonly.co.za/client_customize/onedayonly_cee/competition_pages/4/"],
  ["capitec-pay-canva-pro-november-2026", "https://www.capitecbank.co.za/personal/transact/capitec-pay/win-a-1-year-canva-pro-subscription/"],
  ["capitec-sw26-survey-2026", "https://www.capitecbank.co.za/blog/events/2026/swiitchbeauty-and-capitec/"],
  ["sorbet-turns-21-vouchers-2026", "https://www.instagram.com/reel/DdUHZv1nSoO/"],
  // Exact official Facebook entry posts and full promoter rules inspected on 25 October 2026.
  ["everest-wealth-holiday-2026", "https://www.facebook.com/reel/1629086925671821/"],
  ["first-choice-moms-got-the-power-2026", "https://www.facebook.com/FirstChoiceSA/videos/moms-dont-do-small-moves-they-do-power-moves-the-kind-nobody-sees-but-everybody-/2199509164780452/"],
  // Official campaign pages, complete public rules and entry routes inspected in-browser on 24 October 2026.
  ["mambos-suzuki-swift-2026","https://mambos.co.za/win-a-car/"],
  ["1up-mangia-vouchers-2026","https://1uponline.co.za/index.php?route=information/oneupcompetition"],
  ["ctm-australia-trip-competition-2026","https://www.ctm.co.za/win-a-trip-for-2-to-australia-in-2027"],
  ["ster-kinekor-street-fighter-watch-win-2026","https://www.sterkinekor.com/competition/street-fighter-watch-and-win-competition"],
  // Official verified-account post and linked full rules reviewed on 18 October 2026.
  ["superbalist-live-superb-cash-2026", "https://www.instagram.com/superbalist/reel/DeRIybWs-3x/"],
  ["edgars-at-our-school-2026", "https://www.edgars.co.za/pages/supersport-schools"],
  ["glowming-cape-town-getaway-2026", "https://glowming.co.za/pages/win-cape-town"],
  ["jockey-150-2026", "https://jockey.co.za/pages/competition-terms-conditions"],
  ["burnt-horse-power-in-store-2026", "https://burnt.co.za/pages/terms-and-conditions"],
  ["deskstand-three-winner-giveaway-2026", "https://www.deskstand.com/pages/give-away-3-winners"],
  ["degrendel-haus-wine-homeware-2026", "https://degrendel.co.za/blogs/news/r20000-giveaway-haus-wine-homeware"],
  ["ackermans-layby-samsung-a07-2026", "https://www.ackermans.co.za/blogs/financial-services/lay-by-win-a-samsung-a07-ts-cs"],
  ["fox-king-of-the-whip-2026", "https://www.foxracing.co.za/pages/fox-kotw-ticket-giveaway"],
  ["news24-myhomesa-art-competition-2026", "https://specialprojects.news24.com/news24-myhomesa-competition/"],
  ["nespray-always-giving-more-2026", "https://www.nestle-esar.com/nestle-nespray-always-giving-more-0"],
  ["milo-checkers-summer-2026", "https://www.nestle-esar.com/nestle-milo-x-checkers-summer-promotion-2026"],
  ["dis-chem-vaseline-sun-city-2026", "https://www.dischem.co.za/cera-glow-vaseline-summer-2026-competition"],
  ["maxi-cosi-baby-city-photo-2026", "https://www.dischem.co.za/maxi-cosi-september-competition"],
  ["avbob-poetry-2026", "https://www.avbobpoetry.co.za/Content/HowToEnter"],
  ["sony-single-image-2027", "https://www.worldphoto.org/sony-world-photography-awards/single-image"],
  ["staedtler-creative-challenge-2026", "https://www.staedtler.com/intl/en/discover/staedtler-international-creative-challenge-2026/"],
  ["writers-of-the-future-q1-2027", "https://writersofthefuture.com/enter-writer-contest/"],
  ["icaw-poster-contest-2027", "https://compostfoundation.org/icaw-2027-poster-contest-entry-form/"],
  ["fao-world-food-day-poster-2026", "https://www.fao.org/world-food-day/contest/submit-form/en"],
  ["bargain-books-christmas-hampers-2027", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-scorpio-rising-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-hollow-bones-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-cheslin-kolbe-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-court-splintered-harmony-2026", "https://bargainbooks.co.za/competitions"],
  ["dis-chem-energizer-october-december-2026", "https://www.dischem.co.za/energizer-october-2026-competition"],
  ["dis-chem-garnier-soft-life-2026", "https://www.dischem.co.za/garnier-soft-life-competition"],
  ["lancewood-spread-scoop-competition-2026", "https://lancewood.co.za/terms-conditions/spread-scoop-competition-terms/"],
  ["dis-chem-oral-b-apple-combo-2026", "https://www.dischem.co.za/oral-b-september-2026-competition"],
  ["cadbury-made-to-share-2026", "https://cadbury-made-to-share.co.za/"],
  ["penguin-random-house-terbodore-100k-2026", "https://www.penguinrandomhouse.co.za/competitions/win-100k-giveaway-with-terbodore-x-penguin/"],
  ["penguin-random-house-art-of-hosting-2026", "https://www.penguinrandomhouse.co.za/competitions/win-set-the-table-set-the-mood-the-art-of-hosting/"],
  ["penguin-random-house-penguin-post-44-2026", "https://www.penguinrandomhouse.co.za/competitions/win-penguin-post-44-competition/"],
  ["ackermans-baby-of-the-year-2026", "https://www.ackermans.co.za/blogs/baby/ackermans-baby-of-the-year-2026-ts-cs"],
  ["ackermans-hisense-tech-vouchers-2026", "https://www.ackermans.co.za/blogs/cellular/win-your-share-of-r150k-in-tech-accessories-ts-cs"],
  ["takealot-heritage-design-challenge-2026", "https://www.takealot.com/competitions/takealot-heritage-design-challenge-2026-terms-conditions"],
  ["takealot-delivered-in-your-language-2026", "https://www.takealot.com/competitions/11943"],
  ["flight-centre-new-york-flights-2026", "https://www.flightcentre.co.za/deals/spiderman-adventure"],
  ["bargain-books-kitsie-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-taipei-story-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-gruffalo-granny-2026", "https://bargainbooks.co.za/competitions"],
  ["bargain-books-20-minute-meals-2026", "https://bargainbooks.co.za/competitions"],
  ["clicks-baby-essentials-hamper-2026", "https://www.clicks.co.za/clubcard/competitions/babyclub-magazine-september-issue-of-2026"],
  ["clicks-bath-body-survey-cashback-2026", "https://www.clicks.co.za/clubcard/competitions/clicks-bath-and-body-survey-competition"],
  ["penguin-random-house-roald-dahl-day-2026", "https://www.penguinrandomhouse.co.za/competitions/win-roald-dahl-day-competition/"],
  ["edgars-win-jaecoo-j5-family-car-2026", "https://www.edgars.co.za/pages/edgars-account"],
  ["penguin-random-house-hyatt-great-escapes-2026", "https://www.penguinrandomhouse.co.za/competitions/win-great-stories-great-escapes/"],
  ["wanderlust-reader-travel-awards-prize-draw-2026", "https://wanderlusttravelawards.com/"],
  ["astron-energy-own-golf-8-gti-2026", "https://www.astronenergy.co.za/win-a-gti"],
  ["imana-superspar-polofields-potjie-dash-2026", "https://www.imana.co.za/superspar-polofields-potjie-dash-competition"],
  ["tinkies-distraction-levels-competition-2026", "https://www.spar.co.za/My-SPAR/Competitions/View/Tinkies-Distraction-Levels-Competition"],
  [
    "1life-be-the-1-to-win-funeral-2026",
    "https://www.1life.co.za/competitions/be-the-1-to-win-sept-funeral",
  ],
  [
    "beares-corduroy-couch-2026",
    "https://www.beares.co.za/facebook-competition",
  ],
  [
    "beares-russell-hobbs-fridge-2026",
    "https://www.beares.co.za/facebook-competition",
  ],
  [
    "food-lovers-market-supersport-heritage-day-2026",
    "https://campaigns.supersport.com/competitions/3584",
  ],
  [
    "jetour-win-your-way-to-brazil-2026",
    "https://jetour.co.za/win-your-way-to-brazil-ts-and-cs/",
  ],
  [
    "nedbank-appventure-map-your-future-2026",
    "https://personal.nedbank.co.za/legal/terms-and-conditions/appventure-map-your-future-competition.html",
  ],
  [
    "penguin-random-house-grandest-games-2026",
    "https://www.penguinrandomhouse.co.za/tos/tscs-win-the-grandest-games-competition/",
  ],
  [
    "samsung-august-rate-and-review-2026",
    "https://www.samsung.com/za/offer/rate-and-review/",
  ],
  [
    "samsung-supersport-rugbys-greatest-rivalry-2026",
    "https://campaigns.supersport.com/competitions/3554",
  ],
  [
    "spar-nutrifresh-spin-and-win-2026",
    "https://www.spar.co.za/SPAR-Nutrifresh-Competition",
  ],
  [
    "sprite-summer-music-festivals-2026",
    "https://www.coca-cola.com/za/en/legal/terms-and-conditions-sprite-summer-music-festivals-2026",
  ],
  [
    "ster-kinekor-spa-weekend-watch-and-win-2026",
    "https://www.sterkinekor.com/competition/spa-weekend-watch-and-win-competition",
  ],
  [
    "ackermans-account-summer-wardrobe-competition-2026",
    "https://www.ackermans.co.za/blogs/financial-services/win-a-wardrobe-competition-south-africa",
  ],
  [
    "ackermans-samsung-device-cash-competition-2026",
    "https://www.ackermans.co.za/blogs/cellular/samsung-deals-stand-a-chance-to-win-r10-000-ts-cs",
  ],
  [
    "cameraland-68th-birthday-om-system-camera-2026",
    "https://cameraland.co.za/pages/promotional-page",
  ],
  [
    "lite-glo-braai-day-weber-giveaway-2026",
    "https://www.liteglo.co.za/competitions/",
  ],
  [
    "curaprox-house-of-mouth-competition-2026",
    "https://enjoy.curaprox.com/en-za/curaprox-house-of-mouth-competition",
  ],
  [
    "easylife-kitchens-smeg-coffee-hamper-giveaway-2026",
    "https://www.instagram.com/p/Dac2X2RAIpp/",
  ],
  [
    "etr-construction-bathroom-renovation-giveaway-2026",
    "https://www.instagram.com/p/DcaXmRKlp6w/",
  ],
  [
    "mukango-safaris-kruger-living-nyati-giveaway-2026",
    "https://www.instagram.com/p/DcMISmcsqlc/",
  ],
  [
    "onedayonly-elephant-walk-tented-camp-getaway-2026",
    "https://www.instagram.com/p/Db-eUj6ILOq/",
  ],
  [
    "sa-guide-dogs-suzuki-across-car-raffle-2026",
    "https://guidedog.org.za/product/south-african-guide-dogs-association-for-the-blind-car-raffle/",
  ],
  [
    "silvercap-defy-6l-colour-airfryer-giveaway-2026",
    "https://www.instagram.com/p/DbfJWTZjMuH/",
  ],
  [
    "wanderout-south-african-conservation-safari-giveaway-2026",
    "https://www.instagram.com/p/Db8kM_gjZ1j/",
  ],
  [
    "mybroadband-pre-black-friday-survey-r2000-2026",
    "https://mybroadband.co.za/news/industrynews/663847-win-r2000-complete-the-mybroadband-2026-pre-black-friday-survey.html",
  ],
  [
    "aldo-football-club-competition-2026",
    "https://www.aldoshoes.co.za/in-store-ts-cs/",
  ],
  [
    "takealot-back-to-school-voucher-2026",
    "https://www.facebook.com/Takealot/posts/pfbid0XYY5E79N56xE1UxiMHXZixeKfLSKxSH1bCAnSKtx1CKGU6CphEUW6uGp81Ypd6mvl",
  ],
  [
    "takealot-shop-automotive-win-big-2026",
    "https://www.takealot.com/competitions/shop-automotive-win-big-competition-terms-conditions-2",
  ],
  [
    "honor-takealot-bafana-bafana-jersey-2026",
    "https://www.takealot.com/competitions/honor-technologies-africa-pty-ltd-terms-conditions-honor-takealot-bafana-bafana-signed-jersey-campaign",
  ],
  [
    "domestos-power-foam-win-suzuki-jimny-2026",
    "https://www.takealot.com/competitions/domestos-power-foam-win-a-suzuki-jimny-campaign-terms-conditions-august-2026",
  ],
  [
    "centrum-takealot-womens-month-2026",
    "https://www.takealot.com/competitions/centrum-takealot-womens-month-competition-terms-and-conditions-august-2026",
  ],
  [
    "vodacom-green-gold-fieldbar-cooler-competition",
    "https://www.facebook.com/Vodacom/posts/pfbid0GKoPb7hGXeGiaZtnUsayHgLxYorcRoJkpgywHoFtJarnE7EC3ybvW8tJfW948aEPl",
  ],
  [
    "kitkat-f1-monza-competition-2026",
    "https://www.nestle-esar.com/2026-kitkat%C2%AE-south-africa-breaks-full-throttle-promotion-terms-conditions-conditions-entry",
  ],
  [
    "mobile-world-live-satellite-ntn-survey-ipad-draw-2026",
    "https://gsma.co1.qualtrics.com/jfe/form/SV_aafYIcTV5FSxuC2",
  ],
  [
    "clere-share-of-r1-million-cash-2026",
    "https://clere.co.za/competitions/",
  ],
  [
    "clere-for-men-play-it-smooth-2026",
    "https://clere.co.za/play-it-smooth-competition/",
  ],
  [
    "capitec-moneyup-academy-competition-2026",
    "https://www.capitecbank.co.za/globalassets/pages/competition-and-conditions/competitions/2026/moneyup-academy-competition-rules-2026.pdf",
  ],
  [
    "capitec-tactical-flexi-voucher-2026",
    "https://www.capitecbank.co.za/competitions-and-conditions/",
  ],
  [
    "clicks-clubcard-scan-win",
    "https://clicks.co.za/competitions/view/clubcard-scan-win-2026",
  ],
  [
    "clicks-sorbet-voucher-2026",
    "https://clicks.co.za/clubcard/competitions/clubcard-magazine-april-may-issue-of-2026-sorbet-voucher-competition",
  ],
  [
    "clicks-babyclub-competition",
    "https://clicks.co.za/clubcard/competitions/win-with-babyclub-competition",
  ],
  [
    "clicks-dark-and-lovely-best-for-braids-2026",
    "https://clicks.co.za/clubcard/competitions/dark-and-lovely-best-for-braids-competition1",
  ],
  [
    "clicks-clubcard-have-your-say-june-july-2026",
    "https://clicks.co.za/clubcard/competitions/clubcard-mag-june-july-2026-have-your-say-competition",
  ],
  [
    "clicks-clubcard-fragrance-giveaway-june-july-2026",
    "https://www.clicks.co.za/clubcard/competitions/clubcard-magazine-june-july-issue-of-2026-fragrance-giveaway-competition",
  ],
  [
    "clicks-clubcard-portia-m-hamper-june-july-2026",
    "https://clicks.co.za/clubcard/competitions/clubcard-mag-june-july-2026-portia-m-hamper-competition",
  ],
  [
    "clicks-clubcard-mens-wellness-hamper-june-july-2026",
    "https://clicks.co.za/clubcard/competitions/clubcard-magazine-june-july-issue-of-2026-mens-wellness-hamper-competition",
  ],
  [
    "clicks-clubcard-newness-hamper-june-july-2026",
    "https://clicks.co.za/clubcard/competitions/clubcard-magazine-june-july-issue-of-2026-fragrance-giveaway-competition1",
  ],
  [
    "clicks-cashback-haul-competition",
    "https://clicks.co.za/clubcard/competitions/cashback-haul-competition",
  ],
  [
    "revlon-matric-dance-vouchers",
    "https://clicks.co.za/clubcard/competitions/revlon-fragrance-take-scentre-stage-matric-dance-2026-competition",
  ],
  [
    "clicks-protex-protect-their-future-2026",
    "https://clicks.co.za/clubcard/competitions/protex-protect-their-future-competition",
  ],
  [
    "clicks-nivea-men-broscape-cash-card-2026",
    "https://clicks.co.za/clubcard/competitions/nivea-men-broscape-clicks-clubcard-competition",
  ],
  [
    "dis-chem-protex-fund-the-future-2026",
    "https://www.dischem.co.za/protex-fund-the-future-june-2026-competition",
  ],
  [
    "dis-chem-garnier-pure-active-june-2026-competition",
    "https://www.dischem.co.za/garnier-pure-active-june-2026-competition",
  ],
  [
    "dis-chem-power-gro-trust-the-process-2026",
    "https://www.dischem.co.za/power-gro-trust-the-process-july-2026-competition",
  ],
  [
    "dis-chem-fishermans-friend-luxury-retreat-2026",
    "https://www.dischem.co.za/fisherman-s-friend-win-a-luxury-retreat-or-an-adventure-day-july-2026-competition",
  ],
  [
    "dis-chem-catrice-skin-like-moisturizer-2026",
    "https://www.dischem.co.za/dis-chem-better-magazine-winter-issue-catrice-hd-foundation-skin-like-moisturizer-july-2026-competition",
  ],
  [
    "nestle-milo-meet-the-champ-2026",
    "https://www.nestle-esar.com/nestle-milo-meet-champ-campaign-2026",
  ],
  [
    "bridgestone-toyota-corolla-cross-2026",
    "https://www1.bridgestone.co.za/win-a-car",
  ],
  [
    "dragon-energy-xtreme-comp-2026",
    "https://www.dragon.co.za/xtreme-comp-2026/",
  ],
  [
    "parmalat-everything-needs-cheese-2026",
    "https://lactalis.co.za/pieces/cms/69d77101348ee.pdf",
  ],
  [
    "spur-family-cruises-with-spur-2026",
    "https://www.spursteakranches.com/za/promotions",
  ],
  [
    "spur-ultimate-springboks-match-day-experience-2026",
    "https://www.spursteakranches.com/za/promotions/win-the-ultimate-springboks-match-day-experience",
  ],
  [
    "mcdonalds-nazo-meals-airtime-data-rewards-2026",
    "https://www.mcdonalds.co.za/airtime-data-rewards-ts-cs",
  ],
  [
    "sanlam-reality-lekkeslaap-voucher-2026",
    "https://www.sanlamreality.co.za/terms-condition/competitions/",
  ],
]);

function loadCompetitions() {
  if (process.env.FREEHUB_AS_OF_TIME) shared.setReferenceTime(process.env.FREEHUB_AS_OF_TIME);
  else shared.setReferenceDate(process.env.FREEHUB_AS_OF_DATE || "");
  const primary = JSON.parse(fs.readFileSync(DATA_PATH, "utf8")).filter(Boolean);
  const archive = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "data", "archive", "competitions-expired.json"), "utf8"));
  return applyCompetitionRetirements(primary, archive).primary;
}

function getLinkValidationScope(competitions) {
  const withUrls = competitions.filter((competition) => competition && competition.url);

  if (publishedOnly) {
    return withUrls.filter(shared.isPublishedCompetition);
  }

  return withUrls;
}

function getLifecycle(competition) {
  if (shared.isActiveCompetition(competition)) {
    return "active";
  }

  if (
    shared.isExpiredArchiveEligibleCompetition(competition) ||
    shared.isArchivedLowValueCompetition(competition)
  ) {
    return "expired-archive";
  }

  if (!shared.isPublishedCompetition(competition) || competition.publicationStatus === "held" || competition.doNotPublish === true) {
    return "held-private";
  }

  if (shared.isExpiredCompetition(competition)) {
    return "expired-unarchived";
  }

  return "unknown";
}

function classifyResult(status, finalUrl, bodyText) {
  const content = String(bodyText || "").toLowerCase();
  const visibleContent = content
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 6000);
  const normalizedUrl = (finalUrl || "").toLowerCase();
  const badUrlHints = ["404", "not-found", "page-not-found", "/error", "/errors", "page-no-longer-available"];
  const soft404Hints = [
    "page not found",
    "404 not found",
    "404 page",
    "the page you requested could not be found",
    "sorry, this page could not be found",
    "we can't find the page",
    "we couldn't find the page",
    "no longer available",
    "this page is unavailable",
  ];

  if (!finalUrl) {
    return { level: "error", reason: "no-final-url" };
  }

  if (status >= 400) {
    return { level: "error", reason: `http-${status}` };
  }

  if (badUrlHints.some((hint) => normalizedUrl.includes(hint))) {
    return { level: "error", reason: "redirected-to-error-like-url" };
  }

  // A conditional prize substitution in the Woman Inc rules refers to stock.
  // Keep checking the response, redirects and all other text for a missing page.
  const pageText = normalizedUrl === "https://womaninc.co.za/competition-terms/"
    ? visibleContent.replace("if a book is no longer available, we will offer the winner another woman inc. book of similar value.", "")
    : visibleContent;
  if (soft404Hints.some((hint) => pageText.includes(hint))) {
    return { level: "error", reason: "soft-404-content" };
  }

  return { level: "ok", reason: "ok" };
}

async function validateCompetitionLinks(competition) {
  const lifecycle = getLifecycle(competition);

  if (lifecycle === "held-private") {
    return [];
  }

  const manualResult = validateManualOkMetadata(competition, lifecycle);
  const staticResults = lifecycle === "active"
    ? validateActiveOutPage(competition)
    : validateExpiredArchivePage(competition, lifecycle);

  if (manualResult && manualResult.level === "error") {
    return [manualResult, ...staticResults];
  }

  const urlFields = collectUrlFields(competition);
  const linkResults = [];

  for (const field of urlFields) {
    if (manualResult && isManualCoveredUrl(competition, field.url)) {
      linkResults.push({
        id: competition.id,
        title: competition.title,
        lifecycle,
        field: field.name,
        url: field.url,
        finalUrl: field.url,
        httpStatus: null,
        level: "ok",
        reason: "manual-ok",
        manualOk: true,
        checkedAt: getManualCheckedAt(competition),
        recheckDue: addDays(getManualCheckedAt(competition), manualRecheckDays),
      });
      continue;
    }

    const result = await fetchUrlField(competition, field, lifecycle);
    const removed = staticResults.some(check => check.reason === "archive-page-ok" && check.unlinkedReviewedUrls?.includes(field.url));
    const review = archiveSourceReviews[competition.id];
    const reviewedRedirect = review?.confirmedGoneRedirects?.[field.url];
    const reviewedErrorPage = review?.confirmedGoneErrorPages?.[field.url];
    if (removed && (isConfirmedArchiveRemoval(result, reviewedRedirect) || isConfirmedArchiveErrorPage(result, reviewedErrorPage))) {
      linkResults.push({ ...result, level: "removed", reason: "reviewed-unlinked-archive-source-gone" });
    } else {
      linkResults.push(result);
    }
  }

  return [...linkResults, ...staticResults];
}

function collectUrlFields(competition) {
  const fields = [];
  const seen = new Set();

  [
    ["url", competition.url],
    ["sourceUrl", competition.sourceUrl],
    ["termsUrl", competition.termsUrl],
  ].forEach(([name, rawUrl]) => {
    const url = String(rawUrl || "").trim();

    if (!url || seen.has(url)) {
      return;
    }

    seen.add(url);
    fields.push({ name, url });
  });

  return fields;
}

// One live probe per exact URL in this process. Serialise requests to the same
// provider while retaining concurrency across different providers.
function createRunUrlProbe(readUrl) {
  const checked = new Map();
  const pendingByHost = new Map();
  return function probe(url) {
    if (checked.has(url)) return checked.get(url);
    const host = new URL(url).hostname.replace(/^www\./, "");
    const previous = pendingByHost.get(host) || Promise.resolve();
    const result = previous.then(() => readUrl(url));
    pendingByHost.set(host, result.then(() => undefined, () => undefined));
    checked.set(url, result);
    return result;
  };
}

const readPublicUrl = createRunUrlProbe(async url => {
  const response = await fetchWithRetry(url);
  const body = await response.text();
  const classification = classifyResult(response.status, response.url, body);
  const pageTitle = classification.reason === "redirected-to-error-like-url"
    ? body.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1].trim()
    : undefined;
  return { status: response.status, url: response.url, classification, pageTitle };
});

async function fetchUrlField(competition, field, lifecycle) {
  const warningOnly = lifecycle !== "active";

  try {
    const response = await readPublicUrl(field.url);
    const inconclusiveReason = getCiNetworkInconclusiveReason(
      { status: response.status },
      allowCiNetworkInconclusive
    );

    if (inconclusiveReason) {
      return {
        id: competition.id,
        title: competition.title,
        lifecycle,
        field: field.name,
        url: field.url,
        finalUrl: response.url,
        httpStatus: response.status,
        level: "inconclusive",
        reason: inconclusiveReason,
      };
    }

    const classification = response.classification;

    return {
      id: competition.id,
      title: competition.title,
      lifecycle,
      field: field.name,
      url: field.url,
      finalUrl: response.url,
      httpStatus: response.status,
      level: warningOnly && classification.level === "error" ? "warning" : classification.level,
      reason: classification.reason,
      pageTitle: response.pageTitle,
    };
  } catch (error) {
    const inconclusiveReason = getCiNetworkInconclusiveReason(
      { error },
      allowCiNetworkInconclusive
    );

    return {
      id: competition.id,
      title: competition.title,
      lifecycle,
      field: field.name,
      url: field.url,
      finalUrl: "",
      httpStatus: null,
      level: inconclusiveReason ? "inconclusive" : warningOnly ? "warning" : "error",
      reason: inconclusiveReason || (error.name === "AbortError" ? "timeout" : error.code || error.message || "fetch-error"),
    };
  }
}

async function fetchWithRetry(url) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetchWithTimeout(url);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        // NSRI serves plain HTML with a gzip header on some responses.
        // Request uncompressed bytes so we can still check the full page.
        ...(new URL(url).hostname === "www.nsri.org.za" ? { "accept-encoding": "identity" } : {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function validateManualOkMetadata(competition, lifecycle) {
  if (competition.linkValidationStatus !== "manual-ok") {
    return null;
  }

  const errors = [];
  const archiveUrls = REVIEWED_ARCHIVE_URLS.get(competition.id);
  const expectedUrl = archiveUrls?.[0] || APPROVED_MANUAL_OK_URLS.get(competition.id);
  const allowedDomains = getAllowedManualDomains(competition);
  const checkedAt = getManualCheckedAt(competition);
  const evidence = competition.linkValidationEvidence || competition.evidenceNotes || competition.verificationNote;
  const hostname = getHostname(competition.url);

  if (!expectedUrl) {
    errors.push("missing approved manual-ok URL allowlist entry");
  } else if (normalizeUrl(competition.url) !== normalizeUrl(expectedUrl)) {
    errors.push(`manual-ok URL does not match allowlist URL: ${expectedUrl}`);
  }
  if (archiveUrls && lifecycle !== "expired-archive") {
    errors.push("archive-only manual review cannot verify an active source");
  }

  if (!competition.linkValidationReason) {
    errors.push("missing linkValidationReason");
  }

  if (!checkedAt) {
    errors.push("missing linkValidationCheckedAt");
  } else if (!isValidIsoDate(checkedAt)) {
    errors.push(`invalid linkValidationCheckedAt: ${checkedAt}`);
  } else if (lifecycle === "active" && getAgeDays(checkedAt) > manualRecheckDays) {
    errors.push(`manual-ok exception is older than ${manualRecheckDays} days`);
  }

  if (allowedDomains.length === 0) {
    errors.push("missing linkValidationAllowedDomain");
  } else if (!hostname || !allowedDomains.includes(normalizeHostname(hostname))) {
    errors.push(`URL hostname ${hostname || "(invalid)"} does not match linkValidationAllowedDomain`);
  }

  if (!evidence) {
    errors.push("missing linkValidationEvidence or evidenceNotes");
  }

  if (isGenericHomepage(competition.url) && competition.linkValidationAllowGenericUrl !== true) {
    errors.push("manual-ok URL is a generic homepage");
  }

  if (errors.length === 0) {
    return {
      id: competition.id,
      title: competition.title,
      lifecycle,
      field: "manual-ok",
      url: competition.url,
      finalUrl: competition.url,
      httpStatus: null,
      level: "ok",
      reason: "manual-ok-metadata-valid",
      manualOk: true,
      checkedAt,
      recheckDue: addDays(checkedAt, manualRecheckDays),
    };
  }

  return {
    id: competition.id,
    title: competition.title,
    lifecycle,
    field: "manual-ok",
    url: competition.url,
    finalUrl: competition.url,
    httpStatus: null,
    level: lifecycle === "active" ? "error" : "warning",
    reason: `invalid-manual-ok: ${errors.join("; ")}`,
    manualOk: true,
    checkedAt,
    recheckDue: checkedAt && isValidIsoDate(checkedAt) ? addDays(checkedAt, manualRecheckDays) : "",
  };
}

function isManualCoveredUrl(competition, url) {
  const archiveUrls = REVIEWED_ARCHIVE_URLS.get(competition.id);
  if (archiveUrls) return archiveUrls.includes(url);
  const expectedUrl = APPROVED_MANUAL_OK_URLS.get(competition.id);

  if (!expectedUrl) {
    return false;
  }

  if (normalizeUrl(url) === normalizeUrl(expectedUrl) || normalizeUrl(url) === normalizeUrl(competition.url)) {
    return true;
  }

  const hostname = normalizeHostname(getHostname(url));
  return hostname && getAllowedManualDomains(competition).includes(hostname) && !isGenericHomepage(url);
}

function validateActiveOutPage(competition) {
  const slug = shared.getCompetitionSlug(competition);
  const outPath = path.join(ROOT_DIR, "out", slug, "index.html");
  const targetUrl = competition.sourceUrl || competition.url;
  const results = [];

  if (!fs.existsSync(outPath)) {
    return [
      {
        id: competition.id,
        title: competition.title,
        lifecycle: "active",
        field: "out",
        url: `/out/${slug}/`,
        finalUrl: "",
        httpStatus: null,
        level: "error",
        reason: "missing-active-out-page",
      },
    ];
  }

  const html = fs.readFileSync(outPath, "utf8");

  if (!html.includes('name="robots" content="noindex, nofollow"')) {
    results.push(makeStaticResult(competition, "active", "out", `/out/${slug}/`, "error", "out-page-missing-noindex-nofollow"));
  }

  if (!html.includes(JSON.stringify(targetUrl))) {
    results.push(makeStaticResult(competition, "active", "out", `/out/${slug}/`, "error", "out-target-mismatch"));
  }

  return results.length > 0
    ? results
    : [makeStaticResult(competition, "active", "out", `/out/${slug}/`, "ok", "out-page-ok")];
}

// Probe the original URL on every run. A changed redirect needs a fresh review.
function isConfirmedArchiveRemoval(result, reviewedRedirect) {
  return result.lifecycle === "expired-archive" && result.level === "warning" &&
    [404, 410].includes(result.httpStatus) &&
    (result.finalUrl === result.url || Boolean(reviewedRedirect && result.finalUrl === reviewedRedirect));
}

function isConfirmedArchiveErrorPage(result, reviewedErrorPage) {
  if (!reviewedErrorPage || result.lifecycle !== "expired-archive" || result.level !== "warning") return false;
  if (result.httpStatus !== 200 || result.reason !== "redirected-to-error-like-url") return false;
  return result.finalUrl === reviewedErrorPage.url && result.finalUrl !== result.url &&
    result.pageTitle === reviewedErrorPage.title && /^page not found\b/i.test(result.pageTitle) &&
    getHostname(result.finalUrl) === getHostname(result.url);
}

function validateArchiveSourceDisclosure(html, review) {
  if (!isValidIsoDate(review.reviewedAt) || !review.evidence?.trim()) {
    return "archive-source-removal-missing-review";
  }
  const disclosure = `FreeHub could not verify a working link to the ${review.unavailableSourceLabel || "original campaign rules"} on ${shared.formatDate(review.reviewedAt)}.`;
  if (!html.includes(disclosure)) return "archive-source-removal-missing-disclosure";
  const anchors = parseHtml(html).anchors;
  const destination = href => {
    try {
      const url = new URL(href, "https://freehub.co.za/");
      url.hash = "";
      return url.href;
    } catch {
      return href;
    }
  };
  const liveLinks = new Set(anchors.map(destination));
  const unavailable = [
    ...review.unavailableUrls,
    ...Object.values(review.confirmedGoneRedirects || {}),
    ...Object.values(review.confirmedGoneErrorPages || {}).map(page => page.url)
  ];
  if (unavailable.some(url => liveLinks.has(destination(url)))) return "archive-still-links-to-reviewed-unavailable-source";
  return "";
}

function validateExpiredArchivePage(competition, lifecycle) {
  if (lifecycle !== "expired-archive") {
    return [];
  }

  const slug = shared.getCompetitionSlug(competition);
  const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
  const outPath = path.join(ROOT_DIR, "out", slug, "index.html");
  const results = [];

  if (!fs.existsSync(detailPath)) {
    return [makeStaticResult(competition, lifecycle, "archive", `/competition/${slug}/`, "error", "missing-expired-archive-page")];
  }

  const html = fs.readFileSync(detailPath, "utf8");
  const archiveLeadSection = html.split("Current competitions you may like")[0] || html;

  const expectedClosedBanner = shared.isEditorialPromotionEnded(competition)
    ? "FreeHub has stopped promoting this competition." : "This competition has closed.";
  if (!html.includes(expectedClosedBanner)) {
    results.push(makeStaticResult(competition, lifecycle, "archive", `/competition/${slug}/`, "error", "archive-missing-closed-banner"));
  }

  if (
    /href="\/out\//.test(archiveLeadSection) ||
    /<a[^>]*>\s*Enter (Competition|Now|on|via|using)/i.test(archiveLeadSection)
  ) {
    results.push(makeStaticResult(competition, lifecycle, "archive", `/competition/${slug}/`, "error", "archive-exposes-active-entry-cta"));
  }

  if (fs.existsSync(outPath)) {
    results.push(makeStaticResult(competition, lifecycle, "out", `/out/${slug}/`, "error", "expired-archive-has-out-page"));
  }

  const recordedReview = archiveSourceReviews[competition.id];
  const review = recordedReview?.reviewedAt <= shared.getReferenceDate() ? recordedReview : undefined;
  if (review?.unavailableUrls?.length) {
    const issue = validateArchiveSourceDisclosure(html, review);
    if (issue) results.push(makeStaticResult(competition, lifecycle, "archive", `/competition/${slug}/`, "error", issue));
  }
  if (results.length) return results;
  const page = makeStaticResult(competition, lifecycle, "archive", `/competition/${slug}/`, "ok", "archive-page-ok");
  page.unlinkedReviewedUrls = review?.unavailableUrls || [];
  return [page];
}

function validatePrivateGeneratedState(competition, sitemap, collectionFiles) {
  const slug = shared.getCompetitionSlug(competition);
  const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
  const outPath = path.join(ROOT_DIR, "out", slug, "index.html");
  const results = [];

  if (fs.existsSync(detailPath)) {
    results.push(makeStaticResult(competition, "held-private", "competition", `/competition/${slug}/`, "error", "private-detail-page-generated"));
  }

  if (fs.existsSync(outPath)) {
    results.push(makeStaticResult(competition, "held-private", "out", `/out/${slug}/`, "error", "private-out-page-generated"));
  }

  if (sitemap.includes(`/competition/${slug}/`) || sitemap.includes(`/out/${slug}/`)) {
    results.push(makeStaticResult(competition, "held-private", "sitemap", `/competition/${slug}/`, "error", "private-page-in-sitemap"));
  }

  collectionFiles.forEach((filePath) => {
    const html = fs.readFileSync(filePath, "utf8");
    if (html.includes(`/competition/${slug}/`) || html.includes(`/out/${slug}/`)) {
      results.push(makeStaticResult(competition, "held-private", "collection", filePath, "error", "private-page-in-active-listing"));
    }
  });

  return results;
}

function makeStaticResult(competition, lifecycle, field, url, level, reason) {
  return {
    id: competition.id,
    title: competition.title,
    lifecycle,
    field,
    url,
    finalUrl: url,
    httpStatus: null,
    level,
    reason,
  };
}

function getCollectionFiles() {
  return [
    path.join(ROOT_DIR, "index.html"),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "category")),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "tag")),
    ...shared.HUB_SLUGS.map((slug) => path.join(ROOT_DIR, slug, "index.html")),
    path.join(ROOT_DIR, "brands", "index.html"),
    ...getNestedIndexFiles(path.join(ROOT_DIR, "brand")),
  ].filter((filePath) => fs.existsSync(filePath));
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

async function runWithConcurrency(items, workerFn) {
  const results = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const currentIndex = index++;
      const itemResults = await workerFn(items[currentIndex]);
      results.push(...itemResults);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  results.sort((a, b) => `${a.id}:${a.field}`.localeCompare(`${b.id}:${b.field}`));
  return results;
}

function buildSummary(results, competitions) {
  const lifecycleCounts = competitions.reduce((counts, competition) => {
    const lifecycle = getLifecycle(competition);
    counts[lifecycle] = (counts[lifecycle] || 0) + 1;
    return counts;
  }, {});

  return results.reduce(
    (accumulator, result) => {
      accumulator.total += 1;
      accumulator[result.level] += 1;

      if (result.level !== "ok") {
        accumulator.byReason[result.reason] = (accumulator.byReason[result.reason] || 0) + 1;
      }

      return accumulator;
    },
    {
      total: 0,
      ok: 0,
      warning: 0,
      inconclusive: 0,
      removed: 0,
      error: 0,
      byReason: {},
      lifecycleCounts,
    }
  );
}

function printHumanReport(summary, failures, warnings, inconclusive, manualOkResults) {
  console.log("=== Competition Link Validation ===");
  console.log(`Scope: ${publishedOnly ? "published competitions plus private output checks" : "all competitions with URLs"}`);
  console.log(`Lifecycle scope: ${formatObjectCounts(summary.lifecycleCounts)}`);
  console.log(`Total checks: ${summary.total}`);
  console.log(`OK: ${summary.ok}`);
  console.log(`Warnings: ${summary.warning}`);
  console.log(`Inconclusive CI network checks: ${summary.inconclusive}`);
  console.log(`Errors: ${summary.error}`);
  console.log("");

  if (Object.keys(summary.byReason).length > 0) {
    console.log("Non-OK reasons:");
    Object.entries(summary.byReason)
      .sort((a, b) => b[1] - a[1])
      .forEach(([reason, count]) => {
        console.log(`- ${reason}: ${count}`);
      });
    console.log("");
  }

  if (manualOkResults.length > 0) {
    console.log("Manual OK exceptions (warning summary):");
    uniqueManualOkResults(manualOkResults).forEach((result) => {
      console.log(`- ${result.id} | checked ${result.checkedAt || "unknown"} | recheck by ${result.recheckDue || "unknown"}`);
    });
    console.log("");
  }

  if (warnings.length > 0) {
    console.log("Warnings:");
    warnings.forEach(printResult);
    console.log("");
  }

  if (inconclusive.length > 0) {
    console.log("Inconclusive CI network checks (not baseline candidates):");
    inconclusive.forEach(printResult);
    console.log("");
  }

  if (failures.length === 0) {
    console.log("No failing active competition URLs or lifecycle output violations detected.");
    return;
  }

  console.log("Failures:");
  failures.forEach(printResult);
}

function printResult(result) {
  console.log(
    `- ${result.id} | ${result.lifecycle} | ${result.field} | ${result.reason} | ${result.httpStatus ?? "no-status"} | ${result.finalUrl || result.url}`
  );
}

function uniqueManualOkResults(results) {
  const seen = new Set();
  return results.filter((result) => {
    if (seen.has(result.id)) {
      return false;
    }

    seen.add(result.id);
    return true;
  });
}

function formatObjectCounts(counts) {
  return Object.entries(counts)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, count]) => `${key}=${count}`)
    .join(", ");
}

function getAllowedManualDomains(competition) {
  return String(competition.linkValidationAllowedDomain || "")
    .split(",")
    .map((domain) => normalizeHostname(domain))
    .filter(Boolean);
}

function getManualCheckedAt(competition) {
  return String(competition.linkValidationCheckedAt || "").trim();
}

function getHostname(url) {
  try {
    return new URL(url).hostname;
  } catch (error) {
    return "";
  }
}

function normalizeHostname(hostname) {
  return String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

function normalizeUrl(url) {
  return String(url || "").trim();
}

function isGenericHomepage(url) {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" || parsed.pathname === "";
  } catch (error) {
    return false;
  }
}

function isValidIsoDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) && !Number.isNaN(date.getTime());
}

function getAgeDays(dateString) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const date = new Date(`${dateString}T00:00:00`);
  date.setHours(0, 0, 0, 0);

  return Math.floor((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
}

function addDays(dateString, days) {
  if (!isValidIsoDate(dateString)) {
    return "";
  }

  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

async function main() {
  const allCompetitions = loadCompetitions();
  const linkScope = getLinkValidationScope(allCompetitions);
  const sitemap = fs.existsSync(SITEMAP_PATH) ? fs.readFileSync(SITEMAP_PATH, "utf8") : "";
  const collectionFiles = getCollectionFiles();
  const privateOutputResults = allCompetitions
    .filter((competition) => getLifecycle(competition) === "held-private")
    .flatMap((competition) => validatePrivateGeneratedState(competition, sitemap, collectionFiles));
  const linkResults = await runWithConcurrency(linkScope, validateCompetitionLinks);
  const results = [...linkResults, ...privateOutputResults];
  const failures = results.filter((result) => result.level === "error");
  const warnings = results.filter((result) => result.level === "warning");
  const inconclusive = results.filter((result) => result.level === "inconclusive");
  const manualOkResults = results.filter((result) => result.manualOk);
  const summary = buildSummary(results, linkScope);
  const normalizedWarnings = warnings.map(normalizeCompetitionWarning);
  const warningComparison = baselinePath
    ? compareWarningBaseline(normalizedWarnings, loadWarningBaseline(ROOT_DIR, baselinePath), "competition")
    : null;
  const output = {
    generatedAt: new Date().toISOString(),
    scope: publishedOnly ? "published-plus-private-output-checks" : "all-with-urls",
    summary,
    failures,
    warnings,
    inconclusive,
    confirmedArchiveRemovals: results.filter(result => result.level === "removed"),
    normalizedWarnings,
    warningComparison,
    manualOk: uniqueManualOkResults(manualOkResults).map((result) => ({
      id: result.id,
      checkedAt: result.checkedAt || "",
      recheckDue: result.recheckDue || "",
    })),
  };

  if (jsonOnly) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    printHumanReport(summary, failures, warnings, inconclusive, manualOkResults);
    for (const result of output.confirmedArchiveRemovals) {
      console.log(`Confirmed removed archive source (unlinked): ${result.id} | HTTP ${result.httpStatus} | ${result.url}`);
    }
    if (warningComparison) {
      console.log("");
      console.log("=== Competition Warning Baseline ===");
      printWarningComparison(warningComparison);
    }
  }

  if (failures.length > 0 || warningComparison?.hasRegression) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { loadCompetitions, isConfirmedArchiveRemoval, isConfirmedArchiveErrorPage, validateArchiveSourceDisclosure, createRunUrlProbe };
