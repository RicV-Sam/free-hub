(function setupRateCard() {
  "use strict";
  const page = document.querySelector("[data-advertiser-page]");
  if (!page) return;

  function record(action, product) {
    if (typeof window.gtag !== "function" || !window.FreeHubPromotionAnalytics?.hasAnalyticsConsent?.()) return;
    const events = { email: "advertising_email_click", copy: "advertising_brief_copy", print: "advertising_print_click", free: "advertising_free_click" };
    if (!Object.hasOwn(events, action)) return;
    try {
      window.gtag("event", events[action], {
        send_to: "G-23P37R20FY", page_type: "advertising", placement: product, transport_type: "beacon",
      });
    } catch {
      // An unavailable analytics service must not prevent printing or enquiries.
    }
  }

  page.querySelectorAll("button[data-rate-action]").forEach(button => { button.hidden = false; });
  page.addEventListener("click", async event => {
    const button = event.target.closest("[data-rate-action]");
    if (!button) return;
    const action = button.dataset.rateAction;
    const item = button.closest(".rates-item");
    if (action === "copy" && item) {
      const params = new URL(item.querySelector("a[href^='mailto:']").href).searchParams;
      const brief = [params.get("subject"), "", params.get("body")].join("\n");
      const feedback = item.querySelector(".rates-feedback");
      page.querySelectorAll(".rates-feedback").forEach(region => region.replaceChildren());
      try {
        await navigator.clipboard.writeText(brief);
      } catch {
        const field = document.createElement("textarea");
        field.value = brief;
        field.readOnly = true;
        field.rows = 7;
        field.setAttribute("aria-label", "Campaign brief to copy");
        feedback.append("Copy the text below and email it to hello@freehub.co.za.", field);
        field.focus();
        field.select();
        return;
      }
      feedback.textContent = "Brief copied. Add your details and email hello@freehub.co.za.";
    }
    record(action, item?.id || "general");
    if (action === "print") window.print();
  });
})();
