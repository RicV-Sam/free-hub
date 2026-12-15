const { renderMascot } = require("./mascot-renderer.js");

const products = [
  {
    id: "featured",
    name: "Featured competition",
    price: 450,
    period: "7 days",
    description: "Give an approved competition a clearly labelled spot on the competitions page. Readers can check the prize, entry cost and rules before going to your site.",
  },
  {
    id: "social",
    name: "Featured + social",
    price: 750,
    period: "7 days",
    description: "Add one Facebook post and one WhatsApp channel update to the seven-day feature. Both link to your competition listing on FreeHub.",
  },
  {
    id: "category",
    name: "Category sponsorship",
    price: 1500,
    period: "1 month",
    description: "Put your brand on a relevant category page, such as vouchers or tech. A separate sponsor panel links to your approved campaign.",
  },
  {
    id: "article",
    name: "Sponsored article",
    price: 1200,
    period: "Per article",
    description: "Explain a promotion, reward or offer in a dedicated article. We cover who qualifies, costs, important dates and how to take part.",
  },
];

const page = {
  slug: "advertise",
  heading: "Advertise on FreeHub",
  title: "Advertise on FreeHub | South African Competition Rates",
  description: "Compare prices for featured competitions, Facebook and WhatsApp promotion, category sponsorships and sponsored articles on FreeHub in South Africa.",
  dateModified: "2026-12-15",
  adsAllowed: false,
  sections: [],
  service: {
    name: "Advertising on FreeHub",
    serviceType: "Direct sponsorship and competition promotion",
    audience: "Brands, agencies and promoters",
    offers: products.map(({ id, name, description, price, period }) => ({
      "@type": "Offer", name: `${name} (${period})`, description, price, priceCurrency: "ZAR",
      url: `https://freehub.co.za/advertise/#${id}`,
    })),
  },
};

function enquiry(product) {
  const subject = `FreeHub enquiry – ${product.name}`;
  const body = [
    "Hi FreeHub,", "",
    `Could you confirm availability for ${product.name} (${product.period}, R${product.price.toLocaleString("en-GB")})?`,
    "", "Brand or agency", "Campaign name", "Preferred dates", "Official campaign link",
    "Terms and conditions link", "Prize or offer, eligibility and costs",
    ...(product.id === "category" ? ["Preferred category"] : []),
    "", "Thanks,",
  ].join("\r\n");
  return `mailto:hello@freehub.co.za?subject=${encodeURIComponent(subject)}&amp;body=${encodeURIComponent(body)}`;
}

function renderProduct(product, e) {
  return `<article class="rates-item" id="${product.id}" aria-labelledby="${product.id}-name">
    <div><h3 id="${product.id}-name">${e(product.name)}</h3><p>${e(product.description)}</p></div>
    <div class="rates-price"><strong>R${product.price.toLocaleString("en-GB")}</strong><span>${e(product.period)}</span></div>
    <div class="rates-actions">
      <a class="rates-button" href="${enquiry(product)}" data-rate-action="email" aria-label="Enquire about ${e(product.name)} by email">Enquire <span aria-hidden="true">↗</span></a>
      <button type="button" data-rate-action="copy" aria-label="Copy brief for ${e(product.name)}" hidden>Copy brief</button>
    </div>
    <div class="rates-feedback" role="status"></div>
  </article>`;
}

function render(e) {
  return `<main id="main-content" class="rates-page" data-advertiser-page>
    <header class="rates-hero">
      <div class="rates-intro">
        <p class="rates-kicker">For brands and agencies</p>
        <h1>Advertise on <span>FreeHub</span></h1>
        <p>Reach South Africans looking for competitions, vouchers and rewards. Show them what’s on offer and send them to your official page.</p>
        <div class="rates-links">
          <a class="rates-button" href="#packages">Compare packages <span aria-hidden="true">↓</span></a>
          <button type="button" data-rate-action="print" hidden>Print or save as PDF</button>
        </div>
      </div>
      ${renderMascot("welcome", { heading: true, animate: false })}
    </header>
    <section class="rates-audience" aria-labelledby="rates-audience-title">
      <div><h2 id="rates-audience-title">South African audience</h2><p>14 Nov – 13 Dec 2026 · Google Analytics</p></div>
      <dl>
        <div><dt>Active users</dt><dd>12,934</dd></div>
        <div><dt>Pageviews</dt><dd>81,014</dd></div>
        <div><dt>Clicks to enter</dt><dd>7,030</dd></div>
      </dl>
      <p>These figures cover all South African traffic to FreeHub over 30 days. Clicks count taps on competition entry links. A person may click more than once or leave before entering.</p>
    </section>
    <section id="packages" aria-labelledby="packages-title">
      <div class="rates-heading">
        <h2 id="packages-title">Advertising packages</h2>
        <p>All prices in South African rand</p>
      </div>
      <div class="rates-free">
        <div><h3>Standard competition listing <span>Free</span></h3>
        <p>Send the official rules for editorial review. Approved competitions can be listed at no charge.</p></div>
        <a href="/submit-a-competition/" data-rate-action="free">Submit a competition <span aria-hidden="true">→</span></a>
      </div>
      <div class="rates-list">${products.map(p => renderProduct(p, e)).join("\n")}</div>
    </section>
    <section class="rates-contact" aria-labelledby="rates-contact-title">
      <div>
        <h2 id="rates-contact-title">Plan your campaign</h2>
        <p>Email your preferred package and dates, brand name, official campaign link and terms to <a href="mailto:hello@freehub.co.za" data-rate-action="email">hello@freehub.co.za</a>.</p>
        <p>We’ll confirm availability, placement and the final quote in writing before you commit. Please leave out entrant details and customer lists.</p>
      </div>
      <div>
        <h3>How we review campaigns</h3>
        <p>We apply the same <a href="/how-we-verify-competitions/">editorial checks</a> to every competition. Paid placements carry a visible “Sponsored” label. Payment cannot secure editorial approval.</p>
        <h3>What we measure</h3>
        <p>After the campaign, we report available pageviews and tracked clicks for the agreed dates. You handle entries and winner selection. Reach, entries and sales are never guaranteed.</p>
      </div>
    </section>
    <p class="rates-print-line">FreeHub  ·  <a href="/advertise/">freehub.co.za/advertise/</a>  ·  <a href="mailto:hello@freehub.co.za">hello@freehub.co.za</a></p>
  </main>`;
}

module.exports = { page, render };
