const fs = require("fs");
const path = require("path");
const {
  compareWarningBaseline,
  loadWarningBaseline,
  normalizeResourceWarning,
  printWarningComparison,
} = require("./lib/warning-baseline.js");
const { getCiNetworkInconclusiveReason } = require("./lib/ci-network-policy.js");
const { isPublishedFreeResource } = require("./lib/free-resource-publication.js");
const { validateFreeResourceRegistry } = require("../shared/opportunity-data.js");

const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT_DIR, "data", "free-resources.json");
const resources = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
const timeoutMs = Number(process.env.FREE_RESOURCE_LINK_TIMEOUT_MS || 20000);
const manualRecheckDays = 30;
const jsonOnly = process.argv.includes("--json");
const allowCiNetworkInconclusive = process.argv.includes("--allow-ci-network-inconclusive");
const baselineArg = process.argv.find((arg) => arg.startsWith("--baseline="));
const baselinePath = baselineArg ? baselineArg.slice("--baseline=".length) : "";

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

async function main() {
  const failures = [];
  const warnings = [];
  const inconclusive = [];
  const withheld = [];
  let okCount = 0;
  const manualOkResources = resources.filter((resource) => isPublishedFreeResource(resource) && resource.manualOk);
  const registryErrors = [
    ...validateFreeResourceRegistry(resources.filter(resource => resource.category === "samples" || resource.detailSlug)).errors,
    ...validateFreeResourceRegistry(resources.filter(resource => resource.category !== "samples" && !resource.detailSlug), { legacy: true }).errors,
  ];
  failures.push(...registryErrors.map(reason => ({ name: "Resource registry", reason })));

  for (const resource of resources) {
    const metadataFailures = validateResourceMetadata(resource);
    failures.push(...metadataFailures);

    if (metadataFailures.length > 0) {
      continue;
    }

    if (!isPublishedFreeResource(resource)) {
      withheld.push({ name: resource.name, url: resource.officialUrl, status: resource.verificationStatus,
        reviewedAt: resource.dateModified, reason: resource.watchOut });
      continue;
    }

    const result = await checkResource(resource);

    if (result.inconclusive) {
      inconclusive.push(result);
    } else if (!result.ok) {
      failures.push(result);
    } else {
      okCount += 1;

      if (result.manualOk) {
        warnings.push(result);
      }
    }
  }

  const normalizedWarnings = warnings.map(normalizeResourceWarning);
  const warningComparison = baselinePath
    ? compareWarningBaseline(normalizedWarnings, loadWarningBaseline(ROOT_DIR, baselinePath), "free-resource")
    : null;
  const output = {
    summary: {
      total: resources.length,
      ok: okCount,
      manualOk: manualOkResources.length,
      warning: warnings.length,
      inconclusive: inconclusive.length,
      error: failures.length,
      withheld: withheld.length,
    },
    failures,
    warnings,
    inconclusive,
    withheld,
    normalizedWarnings,
    warningComparison,
  };

  if (jsonOnly) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log("=== Free Resource Link Validation ===");
    console.log(`Total checked: ${resources.length}`);
    console.log(`OK: ${okCount}`);
    console.log(`Manual OK: ${manualOkResources.length}`);
    console.log(`Warnings: ${warnings.length}`);
    console.log(`Inconclusive CI network checks: ${inconclusive.length}`);
    console.log(`Errors: ${failures.length}`);
    console.log(`Withheld from publication (not counted as live or verified): ${withheld.length}`);
    withheld.forEach(item => console.log(`- withheld: ${item.name} (${item.status}; ${item.reason})`));

    if (manualOkResources.length > 0) {
      console.log("");
      console.log("Manual OK exceptions (warning summary):");
      manualOkResources.forEach((resource) => {
        console.log(
          `- ${resource.name}: checked ${resource.manualOkCheckedAt || "unknown"}, recheck by ${
            addDays(resource.manualOkCheckedAt, manualRecheckDays) || "unknown"
          }`
        );
      });
    }

    if (warnings.length > 0) {
      console.log("");
      console.log("Warnings:");
      warnings.forEach((warning) => {
        console.log(`- ${warning.name}: ${warning.url} (${warning.reason})`);
      });
    }

    if (inconclusive.length > 0) {
      console.log("");
      console.log("Inconclusive CI network checks (not baseline candidates):");
      inconclusive.forEach((result) => {
        console.log(`- ${result.name}: ${result.url} (${result.reason})`);
      });
    }

    if (failures.length > 0) {
      console.log("");
      console.log("Failures:");
      failures.forEach((failure) => {
        console.log(`- ${failure.name}: ${failure.url || "(no URL)"} (${failure.reason})`);
      });
    }

    if (warningComparison) {
      console.log("");
      console.log("=== Free Resource Warning Baseline ===");
      printWarningComparison(warningComparison);
    }
  }

  if (failures.length > 0 || warningComparison?.hasRegression) {
    process.exitCode = 1;
  }
}

function validateResourceMetadata(resource) {
  const failures = [];
  const label = resource.name || "(unnamed free resource)";
  const requiredFields = [
    "name",
    "category",
    "categoryLabel",
    "officialUrl",
    "bestFor",
    "freeDetails",
    "requirements",
    "watchOut",
    "datePublished",
    "lastReviewed",
    "dateModified",
  ];

  requiredFields.forEach((field) => {
    if (!resource[field]) {
      failures.push({ ok: false, name: label, url: resource.officialUrl || "", reason: `missing ${field}` });
    }
  });

  ["datePublished", "lastReviewed", "dateModified"].forEach((field) => {
    if (resource[field] && !isValidIsoDate(resource[field])) {
      failures.push({ ok: false, name: label, url: resource.officialUrl || "", reason: `invalid ${field}` });
    }
  });

  if (resource.manualOk && isPublishedFreeResource(resource)) {
    failures.push(...validateManualOk(resource));
  }

  return failures;
}

function validateManualOk(resource) {
  const failures = [];
  const label = resource.name || "(unnamed free resource)";
  const url = String(resource.officialUrl || "").trim();
  const hostname = getHostname(url);
  const allowedDomain = normalizeHostname(resource.manualOkAllowedDomain);

  if (!resource.manualOkReason) {
    failures.push({ ok: false, name: label, url, reason: "manualOk missing manualOkReason" });
  }

  if (!resource.manualOkCheckedAt) {
    failures.push({ ok: false, name: label, url, reason: "manualOk missing manualOkCheckedAt" });
  } else if (!isValidIsoDate(resource.manualOkCheckedAt)) {
    failures.push({ ok: false, name: label, url, reason: "manualOk has invalid manualOkCheckedAt" });
  } else if (getAgeDays(resource.manualOkCheckedAt) > manualRecheckDays) {
    failures.push({ ok: false, name: label, url, reason: `manualOk exception is older than ${manualRecheckDays} days` });
  }

  if (!allowedDomain) {
    failures.push({ ok: false, name: label, url, reason: "manualOk missing manualOkAllowedDomain" });
  } else if (!hostname || normalizeHostname(hostname) !== allowedDomain) {
    failures.push({ ok: false, name: label, url, reason: "manualOk URL hostname does not match manualOkAllowedDomain" });
  }

  if (!resource.manualOkEvidence) {
    failures.push({ ok: false, name: label, url, reason: "manualOk missing manualOkEvidence" });
  }

  if (isGenericHomepage(url) && resource.manualOkAllowGenericHomepage !== true) {
    failures.push({ ok: false, name: label, url, reason: "manualOk URL is a generic homepage" });
  }

  return failures;
}

async function checkResource(resource) {
  const url = String(resource.officialUrl || "").trim();

  if (resource.internal) {
    const pathname = new URL(url).pathname;
    const filePath =
      pathname === "/"
        ? path.join(ROOT_DIR, "index.html")
        : path.join(ROOT_DIR, pathname.replace(/^\//, ""), "index.html");

    return fs.existsSync(filePath)
      ? { ok: true }
      : { ok: false, name: resource.name, url, reason: "missing internal generated page" };
  }

  try {
    // Some providers send oversized headers on HEAD while the public GET succeeds.
    const response = await fetchWithTimeout(url, { method: "HEAD" }).catch(() => null);

    if (response && isAcceptableStatus(response.status)) {
      return { ok: true };
    }

    const fallback = await fetchWithRetry(url, { method: "GET" });
    if (isAcceptableStatus(fallback.status)) {
      return { ok: true };
    }

    if (fallback.status === 404 || fallback.status === 410) {
      return { ok: false, name: resource.name, url, reason: `HTTP ${fallback.status}` };
    }

    if (resource.manualOk) {
      return { ok: true, manualOk: true, name: resource.name, category: resource.category, url, reason: `manual-ok after HTTP ${fallback.status}` };
    }

    const inconclusiveReason = getCiNetworkInconclusiveReason(
      { status: fallback.status },
      allowCiNetworkInconclusive
    );

    return inconclusiveReason
      ? { ok: false, inconclusive: true, name: resource.name, url, reason: inconclusiveReason }
      : { ok: false, name: resource.name, url, reason: `HTTP ${fallback.status}` };
  } catch (error) {
    if (resource.manualOk) {
      return { ok: true, manualOk: true, name: resource.name, category: resource.category, url, reason: `manual-ok after ${error.message}` };
    }

    const inconclusiveReason = getCiNetworkInconclusiveReason(
      { error },
      allowCiNetworkInconclusive
    );

    return inconclusiveReason
      ? { ok: false, inconclusive: true, name: resource.name, url, reason: inconclusiveReason }
      : { ok: false, name: resource.name, url, reason: error.message };
  }
}

function isAcceptableStatus(status) {
  return status >= 200 && status < 400;
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": "Freehub link checker (+https://freehub.co.za/)",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithRetry(url, options) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetchWithTimeout(url, options);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

function getHostname(url) {
  try {
    return new URL(url).hostname;
  } catch (error) {
    return "";
  }
}

function normalizeHostname(hostname) {
  return String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
}

function isGenericHomepage(url) {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" || parsed.pathname === "";
  } catch (error) {
    return false;
  }
}

function isValidIsoDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) && !Number.isNaN(date.getTime());
}

function getAgeDays(dateString) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const date = new Date(`${dateString}T00:00:00`);
  date.setHours(0, 0, 0, 0);

  return Math.floor((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
}

function addDays(dateString, days) {
  if (!isValidIsoDate(dateString)) {
    return "";
  }

  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}
