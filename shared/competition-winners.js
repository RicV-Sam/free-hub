(() => {
  const label = document.getElementById("winner-filter");
  const count = document.getElementById("winner-count");
  const items = [...document.querySelectorAll("#winner-list > li")];
  if (!label || !count || !items.length) return;
  const input = label.querySelector("input");
  const original = count.textContent;
  const normalise = text => text.toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/(\d),(?=\d)/g, "$1").replace(/[^\p{L}\d]+/gu, " ").trim();
  const text = items.map(item => normalise(item.textContent));
  function filter() {
    const query = normalise(input.value);
    const terms = query.split(" ");
    let visible = 0;
    items.forEach((item, i) => {
      item.hidden = !terms.every(term => text[i].includes(term));
      if (!item.hidden) visible++;
    });
    count.textContent = !query ? original : visible
      ? `Showing ${visible} of ${items.length} competitions`
      : "No matching results. Try a shorter name or clear the search.";
  }
  label.hidden = false;
  input.addEventListener("input", filter);
  window.addEventListener("pageshow", filter);
  filter();
})();
