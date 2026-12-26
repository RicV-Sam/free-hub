const fs = require("node:fs");
const path = require("node:path");
const shared = require("../../shared/page-data.js");

function featuredVideoSlugs(competitions) {
  return new Set(competitions.map(row => row.featuredVideo).filter(video =>
    video && String(video.youtubeId || "").trim() && Number.isFinite(Number(video.durationSeconds))
  ).map(video => video.slug));
}

// A verified campaign may cover only one part of a former discovery lead.
function discoveryAliasFor(slug) {
  return slug === "nola-whatsapp-summer-2026" ? "nola-summer-drive-2026" : slug;
}

// Old discovery links should keep working while their verified detail pages exist.
function promotedDiscoverySlugs(active, archived, previews = []) {
  const published = new Set([...active, ...archived, ...previews].map(row => row.id));
  return [
    "nola-whatsapp-summer-2026",
    "betway-sa20-catch-five-million-season-5",
    "ok-furniture-win-more-this-christmas-2026",
    "penguin-starbucks-pick-a-drink-2026",
    "the-courier-guy-festive-locker-game-12-days-of-festive",
    "canal-walk-fabulous-festive-gift-guide-2026",
    "canal-walk-santas-shopping-cheat-sheet-2026",
    "clicks-play-to-win-2026",
    "penguin-isibindi-wild-escape-2026",
    "clicks-new-at-clicks-hamper-december-january-clubcard-magazine",
    "clicks-cookbook-december-january-clubcard-magazine",
    "clicks-fragrances-december-january-clubcard-magazine",
    "clicks-purity-december-january-clubcard-magazine",
    "clicks-extreme-hamper-december-january-clubcard-magazine",
    "clicks-read-and-win-december-january-clubcard-magazine",
    "toughees-tough-like-us-back-to-school-2027",
  ].filter(slug => published.has(slug));
}

// Tags, competition videos and approved brand collections vary with inventory.
// Derive their expected presence from source records, never generated output.
function inventorySitemapCount(active, canonicalAliases) {
  const tags = shared.TAG_SLUGS.filter(slug =>
    !canonicalAliases[`/tag/${slug}/`] && shared.getTagFilteredCompetitions(active, slug).length >= 2
  );
  const brandPages = shared.getGeneratedBrandPageDefinitions(active.filter(shared.isCoreCompetition));
  // The /brands/ directory is indexable only while it links to a qualifying brand.
  const brandDirectoryCount = brandPages.length > 0 ? 1 : 0;
  return tags.length + featuredVideoSlugs(active).size + brandPages.length + brandDirectoryCount;
}

function removeExpiredVideoPages(directory, knownSlugs, activeSlugs) {
  const root = path.resolve(directory);
  for (const slug of knownSlugs) {
    if (activeSlugs.has(slug)) continue;
    if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new Error("Unsafe competition video slug");
    }
    const target = path.resolve(root, slug);
    if (path.dirname(target) !== root) throw new Error("Video path escapes managed directory");
    if (!fs.existsSync(target) || fs.lstatSync(target).isSymbolicLink()) continue;
    // Remove only the generated page; preserve unrelated assets or editorial files.
    const page = path.join(target, "index.html");
    if (fs.existsSync(page)) fs.unlinkSync(page);
    if (fs.readdirSync(target).length === 0) fs.rmdirSync(target);
  }
}
module.exports = { discoveryAliasFor, featuredVideoSlugs, inventorySitemapCount, promotedDiscoverySlugs, removeExpiredVideoPages };
