const fs = require("fs");
const path = require("path");
const shared = require("../shared/page-data.js");
const { validateEditorialFreshness } = require("./lib/editorial-freshness.js");
const { getEditorialHealth } = require("./lib/editorial-picks.js");
const { applyCompetitionRetirements } = require("./lib/competition-retirements.js");

const { discoveryAliasFor, promotedDiscoverySlugs } = require("./lib/inventory-routes.js");

const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT_DIR, "data", "competitions.json");
const ARCHIVE_PATH = path.join(ROOT_DIR, "data", "archive", "competitions-expired.json");
const SITEMAP_PATH = path.join(ROOT_DIR, "sitemap.xml");

function parseArgs(argv) {
  const options = {
    today: null,
  };

  argv.forEach((arg) => {
    if (arg.startsWith("--today=")) {
      options.today = arg.slice("--today=".length);
    }
  });

  return options;
}

function normalizeDate(value) { return new Date(`${shared.getSouthAfricanDate(value)}T00:00:00Z`); }

function formatDateLocal(date) { return shared.getSouthAfricanDate(date); }

function readJson(filePath, fallbackValue = null) {
  if (!fs.existsSync(filePath)) {
    return fallbackValue;
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function getCompetitionSlug(competition) {
  return shared.getCompetitionSlug(competition);
}

function walkPublicListingFiles(rootDir) {
  const files = [];
  const skippedDirectories = new Set([
    ".git",
    ".github",
    ".research",
    "admin",
    "assets",
    "club",
    "competition",
    "data",
    "docs",
    "node_modules",
    "out",
    "output",
    "reports",
    "scripts",
    "shared",
    "storage",
  ]);

  function visit(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    entries.forEach((entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (skippedDirectories.has(entry.name)) {
          return;
        }
        visit(fullPath);
        return;
      }

      if (!entry.isFile() || path.extname(entry.name) !== ".html") {
        return;
      }

      files.push(fullPath);
    });
  }

  visit(rootDir);
  return files.sort();
}

// Once a preview opens its old guide becomes a permanent handoff, just like a
// promoted discovery page. Neither route is an active listing after closure.
function isArchivedCompetitionRedirect(relativePath, html, archived, promotedAliasSlugs) {
  if (!archived || !shared.isIndexableClosedCompetition(archived)) return false;
  const slug = getCompetitionSlug(archived);
  const isPreview = archived.previewBeforeOpening === true && relativePath === `guides/${slug}/index.html`;
  const isDiscovery = promotedAliasSlugs.has(slug) && relativePath === `unverified-competitions/${discoveryAliasFor(slug)}/index.html`;
  if (!isPreview && !isDiscovery) return false;

  const target = `/competition/${slug}/`;
  return html.includes('<meta name="robots" content="noindex, follow" />')
    && html.includes(`<meta http-equiv="refresh" content="0; url=${target}" />`)
    && html.includes(`<link rel="canonical" href="${shared.CANONICAL_ORIGIN}${target}" />`)
    && html.includes(`<a href="${target}">Continue to the competition details</a>`)
    && !html.includes("/out/") && !html.includes("data-current-listing");
}

function validateMaintenanceState(options = {}) {
  if (options.today) shared.setReferenceDate(options.today);
  else if (process.env.FREEHUB_AS_OF_TIME) shared.setReferenceTime(process.env.FREEHUB_AS_OF_TIME);
  else shared.setReferenceDate(process.env.FREEHUB_AS_OF_DATE || "");
  const today = normalizeDate(shared.getReferenceDate());
  const todayIso = formatDateLocal(today);
  const sourceCompetitions = readJson(DATA_PATH, []);
  const sourceArchive = readJson(ARCHIVE_PATH, []);
  const retirementState = applyCompetitionRetirements(sourceCompetitions, sourceArchive);
  const competitions = retirementState.primary;
  const archivedCompetitions = retirementState.archive;
  const sitemap = fs.existsSync(SITEMAP_PATH) ? fs.readFileSync(SITEMAP_PATH, "utf8") : "";
  const publicListingFiles = walkPublicListingFiles(ROOT_DIR);
  const archiveIds = new Set(archivedCompetitions.map((competition) => competition.id));
  const promotedAliasSlugs = new Set(promotedDiscoverySlugs(competitions, archivedCompetitions));
  const archiveById = new Map(archivedCompetitions.map((competition) => [competition.id, competition]));

  const expiredPublishedCompetitions = competitions.filter((competition) => {
    if (!shared.isPublishedCompetition(competition) || !competition.closingDate) {
      return false;
    }

    return shared.isExpiredCompetition(competition);
  });
  const noindexActiveCompetitions = competitions.filter(shared.isNoindexActiveCompetition);
  const clubOnlyCompetitions = competitions.filter(shared.isClubOnlyCompetition);

  const nonPublicCompetitions = competitions.filter(
    (competition) =>
      !shared.isPublishedCompetition(competition) ||
      competition.doNotPublish === true ||
      competition.publicationStatus === "held" ||
      shared.isClubOnlyCompetition(competition)
  );

  const summary = {
    today: todayIso,
    retiredCount: retirementState.retiredIds.size,
    retiredRouteLeaks: [],
    expiredPublishedCount: expiredPublishedCompetitions.length,
    archivedCompetitionCount: archivedCompetitions.length,
    publicListingFilesScanned: publicListingFiles.length,
    sitemapContainsOutUrls: sitemap.includes("/out/"),
    expiredMissingFromArchive: [],
    expiredInSitemap: [],
    closedPublicMissingFromSitemap: [],
    expiredInPublicListings: [],
    expiredMissingDetailPage: [],
    expiredMissingClosedBanner: [],
    expiredWrongRobots: [],
    expiredWithOutPage: [],
    expiredInHomepage: [],
    noindexInSitemap: [],
    noindexInPublicListings: [],
    noindexMissingDetailPage: [],
    noindexMissingNoindex: [],
    noindexWithAds: [],
    clubOnlyDetailPages: [],
    clubOnlyInSitemap: [],
    nonPublicDetailPages: [],
    nonPublicInPublicListings: [],
  };

  expiredPublishedCompetitions.forEach((competition) => {
    const slug = getCompetitionSlug(competition);
    const indexableClosed = shared.isIndexableClosedCompetition(archiveById.get(competition.id) || competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    const outPath = path.join(ROOT_DIR, "out", slug, "index.html");

    if (!archiveIds.has(competition.id)) {
      summary.expiredMissingFromArchive.push(slug);
    }

    if (!indexableClosed && sitemap.includes(`/competition/${slug}/`)) {
      summary.expiredInSitemap.push(slug);
    }
    if (indexableClosed && !sitemap.includes(`/competition/${slug}/`)) {
      summary.closedPublicMissingFromSitemap.push(slug);
    }

    if (!fs.existsSync(detailPath)) {
      summary.expiredMissingDetailPage.push(slug);
    } else {
      const html = fs.readFileSync(detailPath, "utf8");
      const expectedClosedBanner = shared.isEditorialPromotionEnded(competition)
        ? "FreeHub has stopped promoting this competition." : "This competition has closed.";
      if (!html.includes(expectedClosedBanner)) {
        summary.expiredMissingClosedBanner.push(slug);
      }
      const expectedRobots = indexableClosed
        ? 'name="robots" content="index, follow, max-image-preview:large"'
        : 'name="robots" content="noindex, follow"';
      if (!html.includes(expectedRobots)) {
        summary.expiredWrongRobots.push(slug);
      }
    }

    if (fs.existsSync(outPath)) {
      summary.expiredWithOutPage.push(slug);
    }
  });

  const homepagePath = path.join(ROOT_DIR, "index.html");
  const homepageHtml = fs.existsSync(homepagePath) ? fs.readFileSync(homepagePath, "utf8") : "";
  expiredPublishedCompetitions.forEach((competition) => {
    const slug = getCompetitionSlug(competition);
    if (homepageHtml.includes(`/competition/${slug}/`)) {
      summary.expiredInHomepage.push(slug);
    }
  });

  noindexActiveCompetitions.forEach((competition) => {
    const slug = getCompetitionSlug(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");

    if (sitemap.includes(`/competition/${slug}/`)) {
      summary.noindexInSitemap.push(slug);
    }

    if (!fs.existsSync(detailPath)) {
      summary.noindexMissingDetailPage.push(slug);
    } else {
      const html = fs.readFileSync(detailPath, "utf8");
      if (!html.includes('name="robots" content="noindex, follow"')) {
        summary.noindexMissingNoindex.push(slug);
      }
      if (
        html.includes("/shared/guest-ads.js") ||
        html.includes("effectivecpmnetwork.com") ||
        html.includes("profitableratecpmnetwork.com") ||
        html.includes("ad-slot")
      ) {
        summary.noindexWithAds.push(slug);
      }
    }
  });

  clubOnlyCompetitions.forEach((competition) => {
    const slug = getCompetitionSlug(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    if (fs.existsSync(detailPath)) {
      summary.clubOnlyDetailPages.push(slug);
    }
    if (sitemap.includes(`/competition/${slug}/`)) {
      summary.clubOnlyInSitemap.push(slug);
    }
  });

  publicListingFiles.forEach((filePath) => {
    const relativePath = path.relative(ROOT_DIR, filePath).replace(/\\/g, "/");
    const html = fs.readFileSync(filePath, "utf8").replace(/<section[^>]*data-closed-competition-links[\s\S]*?<\/section>/g, "");

    expiredPublishedCompetitions.forEach((competition) => {
      const slug = getCompetitionSlug(competition);
      const target = `/competition/${slug}/`;
      if (html.includes(target)) {
        const archived = archiveById.get(competition.id);
        if (isArchivedCompetitionRedirect(relativePath, html, archived, promotedAliasSlugs)) return;
        const confirmedResult = shared.isIndexableConfirmedResultCompetition(archived || competition);
        if (confirmedResult && (relativePath === "competitions/index.html" || relativePath === "competition-winners/index.html")) {
          return;
        }
        summary.expiredInPublicListings.push({ page: relativePath, slug });
      }
    });

    noindexActiveCompetitions.forEach((competition) => {
      const slug = getCompetitionSlug(competition);
      if (html.includes(`/competition/${slug}/`)) {
        summary.noindexInPublicListings.push({ page: relativePath, slug });
      }
    });

    nonPublicCompetitions.forEach((competition) => {
      const slug = getCompetitionSlug(competition);
      if (html.includes(`/competition/${slug}/`)) {
        summary.nonPublicInPublicListings.push({ page: relativePath, slug });
      }
    });
  });

  nonPublicCompetitions.forEach((competition) => {
    const slug = getCompetitionSlug(competition);
    const detailPath = path.join(ROOT_DIR, "competition", slug, "index.html");
    if (fs.existsSync(detailPath)) {
      summary.nonPublicDetailPages.push(slug);
    }
  });

  const errors = validateEditorialFreshness(ROOT_DIR, todayIso);
  summary.editorialHealth = getEditorialHealth(
    readJson(path.join(ROOT_DIR, "data", "editorial-picks.json")),
    { competition: sourceCompetitions, resource: readJson(path.join(ROOT_DIR, "data", "free-resources.json")), offer: readJson(path.join(ROOT_DIR, "data", "offers.json")) },
    todayIso
  );
  for (const competition of [...sourceCompetitions, ...sourceArchive].filter(row => retirementState.retiredIds.has(row.id))) {
    const slug = getCompetitionSlug(competition);
    const route = `/competition/${slug}/`;
    if (fs.existsSync(path.join(ROOT_DIR, "competition", slug, "index.html"))
      || fs.existsSync(path.join(ROOT_DIR, "out", slug, "index.html"))
      || sitemap.includes(route) || publicListingFiles.some(file => fs.readFileSync(file, "utf8").includes(route))) {
      if (!summary.retiredRouteLeaks.includes(slug)) summary.retiredRouteLeaks.push(slug);
    }
  }
  if (summary.retiredRouteLeaks.length) errors.push(`Retired competitions still have routes or public links: ${summary.retiredRouteLeaks.join(", ")}`);

  if (summary.sitemapContainsOutUrls) {
    errors.push("Sitemap contains /out/ URLs.");
  }
  if (summary.expiredMissingFromArchive.length > 0) {
    errors.push(`Expired competitions missing from archive: ${summary.expiredMissingFromArchive.join(", ")}`);
  }
  if (summary.expiredInSitemap.length > 0) {
    errors.push(`Restricted expired competitions in sitemap: ${summary.expiredInSitemap.join(", ")}`);
  }
  if (summary.closedPublicMissingFromSitemap.length > 0) {
    errors.push(`Public closed competition pages missing from sitemap: ${summary.closedPublicMissingFromSitemap.join(", ")}`);
  }
  if (summary.expiredInPublicListings.length > 0) {
    errors.push("Expired competitions still appear in public listing pages.");
  }
  if (summary.expiredMissingDetailPage.length > 0) {
    errors.push(`Expired competitions missing detail pages: ${summary.expiredMissingDetailPage.join(", ")}`);
  }
  if (summary.expiredMissingClosedBanner.length > 0) {
    errors.push(`Expired detail pages missing closed banner: ${summary.expiredMissingClosedBanner.join(", ")}`);
  }
  if (summary.expiredWrongRobots.length > 0) {
    errors.push(`Expired detail pages with incorrect robots: ${summary.expiredWrongRobots.join(", ")}`);
  }
  if (summary.expiredWithOutPage.length > 0) {
    errors.push(`Expired competitions still have /out/ pages: ${summary.expiredWithOutPage.join(", ")}`);
  }
  if (summary.expiredInHomepage.length > 0) {
    errors.push(`Expired competitions still appear on homepage: ${summary.expiredInHomepage.join(", ")}`);
  }
  if (summary.noindexInSitemap.length > 0) {
    errors.push(`Noindex competitions still in sitemap: ${summary.noindexInSitemap.join(", ")}`);
  }
  if (summary.noindexInPublicListings.length > 0) {
    errors.push("Noindex competitions still appear in public listing pages.");
  }
  if (summary.noindexMissingDetailPage.length > 0) {
    errors.push(`Noindex competitions missing detail pages: ${summary.noindexMissingDetailPage.join(", ")}`);
  }
  if (summary.noindexMissingNoindex.length > 0) {
    errors.push(`Noindex competition pages missing noindex: ${summary.noindexMissingNoindex.join(", ")}`);
  }
  if (summary.noindexWithAds.length > 0) {
    errors.push(`Noindex competition pages include ads: ${summary.noindexWithAds.join(", ")}`);
  }
  if (summary.clubOnlyDetailPages.length > 0) {
    errors.push(`Club-only competitions generated public detail pages: ${summary.clubOnlyDetailPages.join(", ")}`);
  }
  if (summary.clubOnlyInSitemap.length > 0) {
    errors.push(`Club-only competitions still in sitemap: ${summary.clubOnlyInSitemap.join(", ")}`);
  }
  if (summary.nonPublicDetailPages.length > 0) {
    errors.push(`Non-public competitions generated public detail pages: ${summary.nonPublicDetailPages.join(", ")}`);
  }
  if (summary.nonPublicInPublicListings.length > 0) {
    errors.push("Non-public competitions leaked into public listing pages.");
  }

  return {
    ok: errors.length === 0,
    errors,
    summary,
  };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = validateMaintenanceState(options);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

  if (!result.ok) {
    process.exitCode = 1;
  }
}

if (require.main === module) main();
module.exports = { isArchivedCompetitionRedirect };
