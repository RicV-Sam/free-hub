const shared = require("../../shared/page-data.js");

const slug = "competition-winners";
const route = `/${slug}/`;

function getResults(archive) {
  return archive.filter(shared.isIndexableConfirmedResultCompetition)
    .sort((a, b) => b.closingDate.localeCompare(a.closingDate) || a.title.localeCompare(b.title));
}

function definition(results) {
  return {
    slug,
    title: "Previous Competition Winners in South Africa | FreeHub",
    heading: "Previous competition winners",
    eyebrow: "South Africa • Competition results",
    intro: "Find a competition you entered, see who the organiser named and open the original announcement. These draws have closed.",
    description: "Check previous competition winners, prizes and closing dates for draws open to South Africans. Compare FreeHub’s records with the organisers’ published results.",
    dateModified: results.map(row => row.resultCheckedAt).sort().at(-1),
    noindex: results.length === 0,
    skipTopicNavigation: true,
    actions: [],
    trustItems: [],
    links: [
      { label: "Competitions open now", href: "/competitions/" },
      { label: "Spot a fake winner message", href: "/fake-competition-winner-messages/" },
      { label: "How we check listings", href: "/how-we-verify-competitions/" },
      { label: "Report a correction", href: "/report-a-competition/" },
    ],
    sections: [],
  };
}

function detailPath(row) {
  return `/competition/${shared.getCompetitionSlug(row)}/`;
}

function structuredList(results) {
  if (!results.length) return undefined;
  return {
    "@type": "ItemList",
    numberOfItems: results.length,
    itemListElement: results.map((row, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: row.resultTitle || row.title,
      url: shared.CANONICAL_ORIGIN + detailPath(row),
    })),
  };
}

function renderResults(results, { escapeHtml, escapeAttribute }) {
  const cards = results.map(row => {
    const domain = new URL(row.resultSourceUrl).hostname.replace(/^www\./, "");
    return `<li class="winner-entry">
        <div class="winner-entry__meta"><span>${escapeHtml(row.brand)}</span><span>Closed ${escapeHtml(shared.formatDate(row.closingDate))}</span></div>
        <h3><a href="${escapeAttribute(detailPath(row))}">${escapeHtml(row.resultTitle || row.title)}</a></h3>
        <p class="winner-entry__names">${escapeHtml(row.winnerDisplayName)}</p>
        <p>${escapeHtml(row.resultSummary)}</p>
        <div class="winner-entry__source">
          <a target="_blank" rel="noopener nofollow" href="${escapeAttribute(row.resultSourceUrl)}">Official result on ${escapeHtml(domain)} <span aria-hidden="true">↗</span></a>
          <span>Checked ${escapeHtml(shared.formatDate(row.resultCheckedAt))}</span>
        </div>
      </li>`;
  });
  return `<section class="winner-index" aria-labelledby="winner-index-title">
    <div class="winner-index__tools">
      <div><h2 id="winner-index-title">Results by closing date</h2>
        <p role="status" id="winner-count">${results.length} ${results.length === 1 ? "competition" : "competitions"} · Most recent first</p>
      </div>
      <label hidden id="winner-filter">Search by competition, winner or prize
        <input type="search" aria-controls="winner-list" placeholder="Try a brand or a name" autocomplete="off" />
      </label>
    </div>
    <ol class="winner-list" id="winner-list">${cards.join("\n")}</ol>
    <aside class="winner-notes" aria-labelledby="winner-notes-title">
      <h2 id="winner-notes-title">Can’t find your draw?</h2>
      <p>Some organisers contact winners privately. We add a result only when we can match a public announcement to a competition on FreeHub. We shorten names here. For the full list, follow the organiser’s link.</p>
      <p>These are the organisers’ winners. We cannot tell where someone found the competition or whether they received the prize unless the organiser confirms it.</p>
      <p>If a message says you won, open the organiser’s site yourself before replying. Never send a PIN or one-time code. <a href="/fake-competition-winner-messages/">Check a winner message</a> or <a href="/report-a-competition/">send us a public result link</a>.</p>
    </aside>
  </section>
  <script defer src="/shared/competition-winners.js"></script>`;
}

module.exports = { slug, route, getResults, definition, renderResults, structuredList };
