import { getGoogleAccessToken } from "./googleAuth";

const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

async function querySearchConsole(siteUrl, accessToken, body) {
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
    siteUrl,
  )}/searchAnalytics/query`;

  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        if (response.status >= 500 || response.status === 429) {
          lastErr = new Error(
            `Search Console API error (${response.status}): ${errText.slice(0, 200)}`,
          );
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
          continue;
        }
        throw new Error(
          `Search Console API error (${response.status}): ${errText.slice(0, 200)}`,
        );
      }

      return response.json();
    } catch (err) {
      const causeMsg = err?.cause?.code || err?.cause?.message || "";
      lastErr = new Error(
        `Search Console fetch error: ${err?.message || err}${causeMsg ? ` (${causeMsg})` : ""}`,
      );
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }

  throw lastErr;
}

function summarizeRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  }

  let clicks = 0;
  let impressions = 0;
  let weightedPos = 0;

  for (const r of rows) {
    const c = Number(r.clicks || 0);
    const imp = Number(r.impressions || 0);
    const pos = Number(r.position || 0);
    clicks += c;
    impressions += imp;
    weightedPos += pos * imp;
  }

  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : 0,
    position: impressions > 0 ? weightedPos / impressions : 0,
  };
}

/**
 * Fetches organic search clicks, impressions, CTR, average position, and top queries
 * from Google Search Console for any reporting date window.
 */
export async function getMonthlyGscMetrics(period) {
  const siteUrl = process.env.GSC_SITE_URL?.trim();
  if (!siteUrl) {
    return {
      ok: false,
      error:
        "Set GSC_SITE_URL (e.g. sc-domain:mfpackages.com) and Google Service Account env vars to enable Search Console metrics.",
    };
  }

  try {
    const accessToken = await getGoogleAccessToken([GSC_SCOPE]);
    if (!accessToken) {
      return {
        ok: false,
        error: "Google Service Account credentials are not configured.",
      };
    }

    const [currentTotalsRes, previousTotalsRes, topQueriesRes] = await Promise.all([
      querySearchConsole(siteUrl, accessToken, {
        startDate: period.startDate,
        endDate: period.endDate,
        dimensions: ["date"],
        rowLimit: 500,
      }),
      querySearchConsole(siteUrl, accessToken, {
        startDate: period.previousStartDate,
        endDate: period.previousEndDate,
        dimensions: ["date"],
        rowLimit: 500,
      }),
      querySearchConsole(siteUrl, accessToken, {
        startDate: period.startDate,
        endDate: period.endDate,
        dimensions: ["query"],
        rowLimit: 10,
      }),
    ]);

    const currentTotals = summarizeRows(currentTotalsRes.rows);
    const previousTotals = summarizeRows(previousTotalsRes.rows);

    const topQueries = (topQueriesRes.rows || []).map((row) => ({
      query: row.keys?.[0] || "",
      clicks: Number(row.clicks || 0),
      impressions: Number(row.impressions || 0),
      ctr: Number(row.ctr || 0),
      position: Number(row.position || 0),
    }));

    return {
      ok: true,
      current: {
        ...currentTotals,
        topQueries,
      },
      previous: previousTotals,
    };
  } catch (err) {
    console.error("[AnalyticsReport][GSC] Error:", err?.message || err);
    return {
      ok: false,
      error: err?.message || "Failed to fetch Google Search Console data.",
    };
  }
}
