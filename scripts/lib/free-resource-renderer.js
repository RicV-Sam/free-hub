const { getResourceDetailPath } = require("./resource-guides.js");
const { CANONICAL_ORIGIN } = require("../../shared/page-data.js");
const courseFacts = require("../../data/course-facts.json");
const courseFields = [
  ["language", "Language"],
  ["device", "Device"],
  ["assessmentFee", "Assessment fee"],
  ["award", "Award earned"],
];

function createFreeResourceRenderer({ escapeHtml, escapeAttribute, formatDate, listingImages = {} }) {
  if (![escapeHtml, escapeAttribute, formatDate].every((helper) => typeof helper === "function")) {
    throw new TypeError("FreeResource renderer requires escapeHtml, escapeAttribute, and formatDate helpers.");
  }

  function renderFreeResourceSection({
    resources,
    heading,
    description,
    showDescription = true,
    pageType = "trust",
    kicker = "Official Websites",
  }) {
    if (!Array.isArray(resources) || resources.length === 0) {
      return "";
    }

    return `<section class="free-resource-section" aria-label="${escapeAttribute(heading || "Official free resources")}">
          <div class="free-resource-section__header">
            <p class="section-kicker">${escapeHtml(kicker)}</p>
            <h2>${escapeHtml(heading || "Best free options right now")}</h2>
            ${showDescription ? `<p>${escapeHtml(description || "Use official source links and check what is actually free before signing up.")}</p>` : ""}
          </div>
          <div class="free-resource-grid">
            ${resources.map((resource) => renderFreeResourceCard(resource, { pageType })).join("\n            ")}
          </div>
        </section>`;
  }

  function renderFreeResourceCard(resource, { pageType = "trust" } = {}) {
    const detailPath = getResourceDetailPath(resource);
    const href = detailPath || resource.officialUrl;
    const facts = courseFacts[resource.id || resource.officialUrl];
    const courseFactsMarkup = facts
      ? `<dl class="free-resource-card__facts" aria-label="Course details">${courseFields.map(([key, label]) =>
          `<div><dt>${label}</dt><dd>${escapeHtml(facts[key])}</dd></div>`
        ).join("")}</dl>`
      : "";
    const factsSource = facts?.sourceUrl && facts.sourceUrl !== resource.officialUrl && facts.sourceUrl !== resource.termsUrl
      ? `<a href="${escapeAttribute(facts.sourceUrl)}" target="_blank" rel="nofollow noopener">Course requirements</a>`
      : "";
    const image = resource.id && listingImages[resource.id];
    const anchor = image ? ` id="resource-${escapeAttribute(resource.id)}"` : "";
    const voucherAttributes = pageType === "voucher_hub" ? ` data-voucher-claim data-valid-through="${escapeAttribute(resource.reviewDueAt)}"` : "";
    const imageMarkup = image
      ? `<figure class="free-resource-card__image"><img src="${escapeAttribute(image.src)}" width="${image.width}" height="${image.height}" alt="${escapeAttribute(image.alt)}" loading="lazy" decoding="async" /><figcaption>${escapeHtml(image.caption)}${image.sourcePage ? ` <a href="${escapeAttribute(image.sourcePage)}" target="_blank" rel="noopener noreferrer">Image source</a>` : ""}</figcaption></figure>`
      : "";
    const termsMarkup = resource.termsUrl && resource.termsUrl !== resource.officialUrl
      ? `<a href="${escapeAttribute(resource.termsUrl)}" target="_blank" rel="nofollow noopener">Official conditions</a>`
      : "";
    const rel = resource.internal || detailPath ? "" : ' rel="nofollow noopener" target="_blank"';
    const linkLabel = detailPath ? "View details" : resource.internal ? "Read guide" : "Official website";
    const analyticsAttributes =
      ["free_stuff_parent", "free_samples_vertical", "voucher_hub"].includes(pageType) && !resource.internal
        ? renderAnalyticsAttributes({
            action: detailPath ? "card" : "official-source",
            entityKind: "resource",
            contentType: resource.sampleResourceType || resource.resourceType || resource.category,
            contentId: resource.id || resource.name,
            sourceDomain: getHostname(resource.officialUrl),
            pageType,
            destinationPath: getDestinationPath(href),
          })
        : "";

    if (detailPath) {
      return `<article class="free-resource-card"${anchor}${voucherAttributes}>
        <a class="free-resource-card__detail" href="${escapeAttribute(detailPath)}"${analyticsAttributes} aria-label="View details for ${escapeAttribute(resource.name)}">
        <div class="free-resource-card__top"><span class="free-resource-card__category">${escapeHtml(resource.categoryLabel)}</span><span class="free-resource-card__reviewed">Reviewed ${escapeHtml(formatDate(resource.lastReviewed))}</span></div>
        <h3>${escapeHtml(resource.name)}</h3>
        ${image ? `<figure class="free-resource-card__image"><img src="${escapeAttribute(image.src)}" width="${image.width}" height="${image.height}" alt="${escapeAttribute(image.alt)}" loading="lazy" decoding="async" /><figcaption>${escapeHtml(image.caption)}</figcaption></figure>` : ""}
        <p>${escapeHtml(resource.freeDetails)}</p>
        ${courseFactsMarkup}
        <span class="free-resource-card__link">View details</span>
        </a>
        ${factsSource}
      </article>`.replace(/>\s+</g, "><");
    }

    return `<article class="free-resource-card"${anchor}${voucherAttributes}>
              <div class="free-resource-card__top">
                <span class="free-resource-card__category">${escapeHtml(resource.categoryLabel)}</span>
                <span class="free-resource-card__reviewed">Reviewed ${escapeHtml(formatDate(resource.lastReviewed))}</span>
              </div>
              <h3>${escapeHtml(resource.name)}</h3>
              ${imageMarkup}
              <dl class="free-resource-card__facts">
                <div>
                  <dt>Best for</dt>
                  <dd>${escapeHtml(resource.bestFor)}</dd>
                </div>
                <div>
                  <dt>What is free</dt>
                  <dd>${escapeHtml(resource.freeDetails)}</dd>
                </div>
                <div>
                  <dt>Requirements</dt>
                  <dd>${escapeHtml(resource.requirements)}</dd>
                </div>
                <div>
                  <dt>Check first</dt>
                  <dd>${escapeHtml(resource.watchOut)}</dd>
                </div>
              </dl>
              <a class="free-resource-card__link" href="${escapeAttribute(href)}"${rel}${analyticsAttributes}>${escapeHtml(linkLabel)}</a>
              ${termsMarkup}
              ${courseFactsMarkup}
              ${factsSource}
            </article>`.replace(/>\s+</g, "><");
  }

  function buildFreeResourceItemList({ resources, name }) {
    if (!Array.isArray(resources) || resources.length === 0) {
      return null;
    }

    return {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name,
      itemListElement: resources.map((resource, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": getResourceDetailPath(resource) ? "WebPage" : "WebSite",
          name: resource.name,
          url: getResourceDetailPath(resource) ? `${CANONICAL_ORIGIN}${getResourceDetailPath(resource)}` : resource.officialUrl,
          description: resource.freeDetails,
        },
      })),
    };
  }

  function renderAnalyticsAttributes({ action, entityKind, contentType, contentId, sourceDomain, pageType, destinationPath }) {
    return [
      ` data-discovery-action="${escapeAttribute(action)}"`,
      ` data-entity-kind="${escapeAttribute(entityKind)}"`,
      ` data-content-type="${escapeAttribute(contentType)}"`,
      ` data-content-id="${escapeAttribute(contentId)}"`,
      ` data-source-domain="${escapeAttribute(sourceDomain)}"`,
      ` data-page-type="${escapeAttribute(pageType)}"`,
      ` data-destination-path="${escapeAttribute(destinationPath)}"`,
    ].join("");
  }

  return {
    buildFreeResourceItemList,
    renderFreeResourceCard,
    renderFreeResourceSection,
  };
}

function getDestinationPath(value) {
  try {
    return new URL(value, CANONICAL_ORIGIN).pathname || "/";
  } catch (error) {
    return "";
  }
}

function getHostname(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch (error) {
    return "";
  }
}

module.exports = { createFreeResourceRenderer };
