import { getGoogleAccessToken } from "./googleAuth";

const GA4_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

/**
 * Runs up to 5 GA4 reports in a single HTTP request via the official :batchRunReports endpoint.
 * Uses cache: "no-store" and retries on transient 429 / 5xx / network errors.
 */
async function batchRunGa4Reports(propertyId, accessToken, requests) {
  const cleanPropertyId = String(propertyId).replace(/^properties\//, "").trim();
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(
    cleanPropertyId,
  )}:batchRunReports`;

  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requests }),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        if (response.status >= 500 || response.status === 429) {
          lastErr = new Error(
            `GA4 Data API error (${response.status}): ${errText.slice(0, 200)}`,
          );
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
          continue;
        }
        throw new Error(`GA4 Data API error (${response.status}): ${errText.slice(0, 200)}`);
      }

      const data = await response.json();
      return Array.isArray(data.reports) ? data.reports : [];
    } catch (err) {
      const causeMsg = err?.cause?.code || err?.cause?.message || "";
      lastErr = new Error(
        `GA4 fetch error: ${err?.message || err}${causeMsg ? ` (${causeMsg})` : ""}`,
      );
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }

  throw lastErr;
}

function parseTotals(report) {
  const row = report?.rows?.[0]?.metricValues || [];
  return {
    activeUsers: Number(row[0]?.value || 0),
    newUsers: Number(row[1]?.value || 0),
    sessions: Number(row[2]?.value || 0),
    screenPageViews: Number(row[3]?.value || 0),
    engagementRate: Number(row[4]?.value || 0),
    averageSessionDuration: Number(row[5]?.value || 0),
  };
}

/**
 * Fetches traffic, engagement, top pages, top channels, and top countries from GA4 Data API.
 */
export async function getMonthlyGa4Metrics(period) {
  const propertyId = process.env.GA4_PROPERTY_ID?.trim();
  if (!propertyId) {
    return {
      ok: false,
      error: "Set GA4_PROPERTY_ID and Google Service Account env vars to enable GA4 metrics.",
    };
  }

  try {
    const accessToken = await getGoogleAccessToken([GA4_SCOPE]);
    if (!accessToken) {
      return {
        ok: false,
        error: "Google Service Account credentials are not configured.",
      };
    }

    const coreMetrics = [
      { name: "activeUsers" },
      { name: "newUsers" },
      { name: "sessions" },
      { name: "screenPageViews" },
      { name: "engagementRate" },
      { name: "averageSessionDuration" },
    ];

    const [
      currentSummary,
      previousSummary,
      pagesReport,
      channelsReport,
      countriesReport,
    ] = await batchRunGa4Reports(propertyId, accessToken, [
      {
        dateRanges: [{ startDate: period.startDate, endDate: period.endDate }],
        metrics: coreMetrics,
      },
      {
        dateRanges: [
          { startDate: period.previousStartDate, endDate: period.previousEndDate },
        ],
        metrics: coreMetrics,
      },
      {
        dateRanges: [{ startDate: period.startDate, endDate: period.endDate }],
        dimensions: [{ name: "pagePath" }],
        metrics: [{ name: "screenPageViews" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 8,
      },
      {
        dateRanges: [{ startDate: period.startDate, endDate: period.endDate }],
        dimensions: [{ name: "sessionDefaultChannelGroup" }],
        metrics: [{ name: "sessions" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 6,
      },
      {
        dateRanges: [{ startDate: period.startDate, endDate: period.endDate }],
        dimensions: [{ name: "country" }],
        metrics: [{ name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 6,
      },
    ]);

    const currentTotals = parseTotals(currentSummary);
    const previousTotals = parseTotals(previousSummary);

    const topPages = (pagesReport?.rows || []).map((row) => ({
      path: row.dimensionValues?.[0]?.value || "/",
      views: Number(row.metricValues?.[0]?.value || 0),
    }));

    const topChannels = (channelsReport?.rows || []).map((row) => ({
      channel: row.dimensionValues?.[0]?.value || "Other",
      sessions: Number(row.metricValues?.[0]?.value || 0),
    }));

    const topCountries = (countriesReport?.rows || []).map((row) => ({
      country: row.dimensionValues?.[0]?.value || "Unknown",
      users: Number(row.metricValues?.[0]?.value || 0),
    }));

    return {
      ok: true,
      current: {
        ...currentTotals,
        topPages,
        topChannels,
        topCountries,
      },
      previous: previousTotals,
    };
  } catch (err) {
    console.error("[AnalyticsReport][GA4] Error:", err?.message || err);
    return {
      ok: false,
      error: err?.message || "Failed to fetch Google Analytics 4 data.",
    };
  }
}
