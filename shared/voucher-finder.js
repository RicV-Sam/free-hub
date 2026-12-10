(() => {
  const controls = document.getElementById("voucher-finder-controls");
  if (!controls) return;

  const retailer = document.getElementById("voucher-retailer");
  const intent = document.getElementById("voucher-intent");
  const reset = document.getElementById("voucher-reset");
  const claims = document.getElementById("voucher-claim-results");
  const draws = document.getElementById("voucher-draw-results");
  const summary = document.getElementById("voucher-matches");
  const routeLinks = document.querySelector(".voucher-route-grid");
  const shortlists = document.querySelector("[data-voucher-shortlists]");

  function filterCards(cards, query) {
    let count = 0;
    for (const card of cards) {
      const matches = card.textContent.toLowerCase().includes(query);
      // The account controls own the native hidden state for ignored draws.
      card.toggleAttribute("data-voucher-filtered", !matches);
      if (matches && !card.hidden) count += 1;
    }
    return count;
  }

  function refresh() {
    const query = retailer.value.trim().toLowerCase();
    const mode = intent.value;
    const searching = Boolean(query) || mode !== "all";
    reset.hidden = !searching;
    const codes = filterCards(claims.querySelectorAll(".voucher-code"), query);
    const rewards = filterCards(claims.querySelectorAll(".free-resource-card"), query);
    const drawCount = filterCards(draws.querySelectorAll("#competitionsGrid .competition-card"), query);
    claims.hidden = mode === "draw";
    draws.hidden = mode === "claim";
    routeLinks.hidden = searching;
    shortlists.hidden = searching;
    if (!searching) {
      for (const [fragment, count] of [["#voucher-codes", codes], ["#current-voucher-offers", rewards], ["#competitionsGrid", drawCount]]) {
        const link = routeLinks.querySelector(`a[href="${fragment}"]`);
        if (link) {
          link.querySelector("strong").textContent = count;
          link.hidden = count === 0 && fragment !== "#competitionsGrid";
        }
      }
    }
    draws.querySelector(".results-header").hidden = searching;
    document.getElementById("voucher-no-code").hidden = codes > 0;
    const rewardGroup = document.getElementById("current-voucher-offers");
    if (rewardGroup) rewardGroup.hidden = rewards === 0;

    const counts = [];
    if (!claims.hidden) counts.push(`${codes} code${codes === 1 ? "" : "s"}`, `${rewards} reward${rewards === 1 ? "" : "s"}`);
    if (!draws.hidden) counts.push(`${drawCount} draw${drawCount === 1 ? "" : "s"}`);
    const noMatch = !((claims.hidden ? 0 : codes + rewards) + (draws.hidden ? 0 : drawCount));
    const message = noMatch && query ? "No matches. Try another retailer or clear the filters." : counts.join(" · ");
    if (summary.textContent !== message) summary.textContent = message;
  }

  controls.hidden = false;
  retailer.addEventListener("input", refresh);
  intent.addEventListener("change", refresh);
  reset.addEventListener("click", () => {
    retailer.value = "";
    intent.value = "all";
    refresh();
    retailer.focus();
  });
  document.addEventListener("freehub:competition-cards-rendered", refresh);
  document.addEventListener("freehub:freshness-refreshed", refresh);
  const grid = draws.querySelector("#competitionsGrid");
  new MutationObserver(refresh).observe(grid, { attributes: true, attributeFilter: ["hidden"], subtree: true });
  window.addEventListener("pageshow", refresh);
  refresh();
})();
