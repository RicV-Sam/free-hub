(() => {
  const filters = document.querySelector(".grocery-filters");
  if (!filters) return;

  const search = filters.querySelector("input");
  const store = filters.querySelector("select");
  const status = filters.querySelector('[role="status"]');
  const normalize = text => text.toLowerCase()
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1x")
    .replace(/(\d)\s+(?=(?:kg|g|ml|l)\b)/g, "$1")
    .replace(/[^a-z0-9]+/g, " ").trim();
  const products = Array.from(document.querySelectorAll("#grocery-results .grocery-find"), card => ({
    card,
    text: normalize(card.querySelector("h3").textContent + " " + card.querySelector(".grocery-kicker").textContent),
  }));

  function update() {
    const words = normalize(search.value).split(" ");
    let count = 0;
    for (const { card, text } of products) {
      card.hidden = Boolean(store?.value && store.value !== card.dataset.store) || !words.every(word => text.includes(word));
      if (!card.hidden) count++;
    }
    status.textContent = count ? `${count} of ${products.length} products` : "No matches. Try another product or clear the filters.";
  }

  search.addEventListener("input", update);
  store?.addEventListener("change", update);
  filters.querySelector("button").addEventListener("click", () => {
    search.value = "";
    if (store) store.value = "";
    update();
    search.focus();
  });
  filters.hidden = false;
  window.addEventListener("pageshow", update);
  update();
})();
