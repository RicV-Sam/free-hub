const guides = require("../../data/research-guides.json");
const competitions = require("../../data/competitions.json");
const shared = require("../../shared/page-data.js");

// Keep event information shareable before entries open. The generator redirects
// the guide to the normal competition page once that page becomes available.
function upcomingPreviews(asOfDate) {
  // Keep a preview until the build can also publish its competition and redirect.
  // Date-only lookups for other days retain their existing end-of-day behaviour.
  const asOfTime = asOfDate === shared.getReferenceDate()
    ? shared.getReferenceTimestamp()
    : Date.parse(`${asOfDate}T23:59:59.999+02:00`);
  return competitions.filter(row => row.previewBeforeOpening === true &&
    shared.isPublicCompetition(row) && asOfDate >= row.dateAdded &&
    asOfTime < Date.parse(row.opensAt)).map(row => ({
    id: row.id, slug: "guides/" + shared.getCompetitionSlug(row),
    title: row.seoTitle, heading: row.title, description: row.seoDescription,
    intro: row.summary, article: true, eyebrow: "Upcoming competition",
    datePublished: row.dateAdded, dateModified: row.lastChecked, lastReviewed: row.lastChecked,
    adsAllowed: false, skipTopicNavigation: true,
    sections: [
      { heading: "Who can take part", paragraphs: [row.eligibility, row.entryCostSummary] },
      { heading: "What you can win", paragraphs: [row.prizeContext] },
      { heading: "How entry will work", paragraphs: row.entrySteps,
        sources: [
          ...(row.url && row.url !== row.termsUrl ? [{ label: "Official competition announcement", href: row.url }] : []),
          { label: "Official competition rules", href: row.termsUrl },
        ] },
    ],
    links: [{ label: "Browse current competitions", href: "/competitions/" }],
  }));
}

// Preview URLs start on dateAdded and become redirects when entry opens.
function futurePreviewPaths(asOfDate) {
  return new Set(competitions
    .filter(row => row.previewBeforeOpening === true && row.dateAdded > asOfDate)
    .map(row => `/guides/${shared.getCompetitionSlug(row)}/`));
}

function getReviewedGuides(asOfDate) {
  return guides.map((guide) => {
    const expired = guide.expiresAt && guide.expiresAt < asOfDate;
    const sections = guide.sections.map((section) => {
      if (!section.table?.endsAt) return section;
      const table = { ...section.table, rows: section.table.rows.filter((row, index) => section.table.endsAt[index] >= asOfDate) };
      return { ...section, table, paragraphs: table.rows.length ? section.paragraphs : [`No upcoming dates remain from the programme reviewed on ${guide.lastReviewed}. Check the official provider for new dates.`] };
    });
    return {
      ...guide,
      sections,
      noindex: Boolean(expired),
      actions: expired ? [] : guide.actions,
      eyebrow: expired ? "Closed period reference" : "FreeHub practical guide",
      intro: expired ? "The application, offer or event period covered by this page has ended. This page is kept for reference. Check the official provider for a new announcement before acting on these details." : guide.intro,
      trustItems: [`Sources checked ${guide.lastReviewed}`, "Costs and conditions explained", expired ? "Dates have ended" : "Official routes linked"],
    };
  }).concat(upcomingPreviews(asOfDate));
}

module.exports = { getReviewedGuides, upcomingPreviews, futurePreviewPaths };
