import { BRAND_COLORS, BUSINESS_INFO } from "../config";
import { escapeHtml, formatCurrencyValue } from "../../security/validation";
import { renderEmailLayout, renderPrimaryButton } from "./layout";

function formatNumber(n) {
  const num = Number(n);
  return Number.isFinite(num) ? num.toLocaleString("en-US") : "0";
}

function formatDeltaBadge(current, previous, invertDirection = false) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);

  if (prev === 0 && cur === 0) {
    return `<span style="font-size:12px;color:${BRAND_COLORS.muted};">0% vs prior period</span>`;
  }
  if (prev === 0) {
    return `<span style="font-size:12px;font-weight:700;color:${BRAND_COLORS.successText};">+100% vs prior period</span>`;
  }

  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  const isPositive = invertDirection ? pct <= 0 : pct >= 0;
  const sign = pct > 0 ? "+" : "";
  const color = isPositive ? BRAND_COLORS.successText : BRAND_COLORS.orangeText;

  return `<span style="font-size:12px;font-weight:700;color:${color};">${sign}${pct.toFixed(1)}% vs prior period</span>`;
}

function formatDurationSeconds(seconds) {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function renderMetricCard(label, value, deltaHtml) {
  return `<td width="50%" valign="top" style="padding:6px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.subtleBg};border:1px solid ${BRAND_COLORS.border};border-radius:10px;">
      <tr>
        <td style="padding:14px 16px;">
          <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:${BRAND_COLORS.muted};">
            ${escapeHtml(label)}
          </p>
          <p style="margin:6px 0 4px 0;font-size:22px;font-weight:800;color:${BRAND_COLORS.dark};">
            ${escapeHtml(value)}
          </p>
          <p style="margin:0;">${deltaHtml}</p>
        </td>
      </tr>
    </table>
  </td>`;
}

function renderUnavailableNotice(serviceName, reason) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.warningBg};border:1px solid ${BRAND_COLORS.warningBorder};border-radius:10px;margin-bottom:20px;">
    <tr>
      <td style="padding:14px 18px;font-size:13px;color:${BRAND_COLORS.warningText};">
        <strong>${escapeHtml(serviceName)} unavailable:</strong> ${escapeHtml(reason)}
      </td>
    </tr>
  </table>`;
}

/**
 * Builds the On-Demand Admin Analytics Report email (Firestore + GA4 + Search Console)
 * for any custom or preset date range (HTML + plain text).
 */
export function buildAnalyticsReportEmail(report, options = {}) {
  const { period, firestore, ga4, gsc } = report;
  const rangeLabel = period.label;
  const requestedBy = options.requestedBy || "MF Packages Admin";

  // 1. Firestore Business Section
  let firestoreHtml = "";
  if (!firestore.ok) {
    firestoreHtml = renderUnavailableNotice("Firestore Business Data", firestore.error);
  } else {
    const fCur = firestore.current;
    const fPrev = firestore.previous;
    const topProductsRows =
      fCur.topProducts.length > 0
        ? fCur.topProducts
            .map(
              (p) => `<tr>
                <td style="padding:9px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-weight:600;color:${BRAND_COLORS.text};">${escapeHtml(p.name)}</td>
                <td align="center" style="padding:9px 10px;border-bottom:1px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.text};">${escapeHtml(formatNumber(p.units))}</td>
                <td align="right" style="padding:9px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-weight:700;color:${BRAND_COLORS.dark};white-space:nowrap;">${escapeHtml(formatCurrencyValue(p.revenuePKR, "PKR"))}</td>
              </tr>`,
            )
            .join("")
        : `<tr><td colspan="3" style="padding:12px;text-align:center;color:${BRAND_COLORS.muted};">No orders recorded in ${escapeHtml(rangeLabel)}.</td></tr>`;

    const recentSubjectsHtml =
      fCur.recentInquirySubjects.length > 0
        ? `<p style="margin:12px 0 0 0;font-size:13px;color:${BRAND_COLORS.muted};">
            <strong>Recent inquiry topics:</strong> ${fCur.recentInquirySubjects.map((s) => escapeHtml(s)).join(" &middot; ")}
          </p>`
        : "";

    firestoreHtml = `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 -6px 14px -6px;">
        <tr>
          ${renderMetricCard("Orders Placed", formatNumber(fCur.orderCount), formatDeltaBadge(fCur.orderCount, fPrev.orderCount))}
          ${renderMetricCard("Revenue (PKR)", formatCurrencyValue(fCur.revenuePKR, "PKR"), formatDeltaBadge(fCur.revenuePKR, fPrev.revenuePKR))}
        </tr>
        <tr>
          ${renderMetricCard("Avg. Order Value", formatCurrencyValue(fCur.avgOrderValuePKR, "PKR"), formatDeltaBadge(fCur.avgOrderValuePKR, fPrev.avgOrderValuePKR))}
          ${renderMetricCard("Website Inquiries", formatNumber(fCur.inquiryCount), `${formatDeltaBadge(fCur.inquiryCount, fPrev.inquiryCount)} &middot; <span style="font-size:12px;color:${BRAND_COLORS.warningText};font-weight:600;">${escapeHtml(String(fCur.unreadInquiries))} unread</span>`)}
        </tr>
      </table>

      <h3 style="margin:16px 0 8px 0;font-size:14px;font-weight:700;color:${BRAND_COLORS.dark};">Top Ordered Products</h3>
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ${BRAND_COLORS.border};margin-bottom:8px;">
        <thead>
          <tr style="background-color:${BRAND_COLORS.subtleBg};">
            <th scope="col" align="left" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Product</th>
            <th scope="col" align="center" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Units</th>
            <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Est. Revenue</th>
          </tr>
        </thead>
        <tbody>${topProductsRows}</tbody>
      </table>
      ${recentSubjectsHtml}
    `;
  }

  // 2. Google Analytics 4 Section
  let ga4Html = "";
  if (!ga4.ok) {
    ga4Html = renderUnavailableNotice("Google Analytics 4", ga4.error);
  } else {
    const gCur = ga4.current;
    const gPrev = ga4.previous;

    const topPagesRows =
      gCur.topPages.length > 0
        ? gCur.topPages
            .map(
              (p) => `<tr>
                <td style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.text};word-break:break-all;">${escapeHtml(p.path)}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;font-weight:700;color:${BRAND_COLORS.dark};white-space:nowrap;">${escapeHtml(formatNumber(p.views))}</td>
              </tr>`,
            )
            .join("")
        : `<tr><td colspan="2" style="padding:10px;text-align:center;color:${BRAND_COLORS.muted};">No pageview data.</td></tr>`;

    const channelRows =
      gCur.topChannels.length > 0
        ? gCur.topChannels
            .map(
              (c) => `<tr>
                <td style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.text};">${escapeHtml(c.channel)}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;font-weight:700;color:${BRAND_COLORS.dark};">${escapeHtml(formatNumber(c.sessions))}</td>
              </tr>`,
            )
            .join("")
        : "";

    const countriesLine =
      gCur.topCountries.length > 0
        ? `<p style="margin:12px 0 0 0;font-size:13px;color:${BRAND_COLORS.muted};">
            <strong>Top visitor countries:</strong> ${gCur.topCountries
              .map((c) => `${escapeHtml(c.country)} (${escapeHtml(formatNumber(c.users))})`)
              .join(" &middot; ")}
          </p>`
        : "";

    ga4Html = `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 -6px 14px -6px;">
        <tr>
          ${renderMetricCard("Active Visitors", formatNumber(gCur.activeUsers), formatDeltaBadge(gCur.activeUsers, gPrev.activeUsers))}
          ${renderMetricCard("Sessions", formatNumber(gCur.sessions), formatDeltaBadge(gCur.sessions, gPrev.sessions))}
        </tr>
        <tr>
          ${renderMetricCard("Pageviews", formatNumber(gCur.screenPageViews), formatDeltaBadge(gCur.screenPageViews, gPrev.screenPageViews))}
          ${renderMetricCard("Engagement Rate", `${(gCur.engagementRate * 100).toFixed(1)}%`, `<span style="font-size:12px;color:${BRAND_COLORS.muted};">Avg session: ${escapeHtml(formatDurationSeconds(gCur.averageSessionDuration))}</span>`)}
        </tr>
      </table>

      <h3 style="margin:16px 0 8px 0;font-size:14px;font-weight:700;color:${BRAND_COLORS.dark};">Top Visited Pages</h3>
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ${BRAND_COLORS.border};margin-bottom:14px;">
        <thead>
          <tr style="background-color:${BRAND_COLORS.subtleBg};">
            <th scope="col" align="left" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Page Path</th>
            <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Views</th>
          </tr>
        </thead>
        <tbody>${topPagesRows}</tbody>
      </table>

      ${
        channelRows
          ? `<h3 style="margin:16px 0 8px 0;font-size:14px;font-weight:700;color:${BRAND_COLORS.dark};">Top Traffic Channels</h3>
            <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ${BRAND_COLORS.border};margin-bottom:8px;">
              <thead>
                <tr style="background-color:${BRAND_COLORS.subtleBg};">
                  <th scope="col" align="left" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Channel</th>
                  <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Sessions</th>
                </tr>
              </thead>
              <tbody>${channelRows}</tbody>
            </table>`
          : ""
      }
      ${countriesLine}
    `;
  }

  // 3. Google Search Console Section
  let gscHtml = "";
  if (!gsc.ok) {
    gscHtml = renderUnavailableNotice("Google Search Console", gsc.error);
  } else {
    const sCur = gsc.current;
    const sPrev = gsc.previous;

    const queryRows =
      sCur.topQueries.length > 0
        ? sCur.topQueries
            .map(
              (q) => `<tr>
                <td style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.text};font-weight:600;">${escapeHtml(q.query)}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.dark};font-weight:700;">${escapeHtml(formatNumber(q.clicks))}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.muted};">${escapeHtml(formatNumber(q.impressions))}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid ${BRAND_COLORS.border};font-size:13px;color:${BRAND_COLORS.muted};">#${escapeHtml(q.position.toFixed(1))}</td>
              </tr>`,
            )
            .join("")
        : `<tr><td colspan="4" style="padding:10px;text-align:center;color:${BRAND_COLORS.muted};">No Search Console query data for this period.</td></tr>`;

    gscHtml = `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 -6px 14px -6px;">
        <tr>
          ${renderMetricCard("Organic Search Clicks", formatNumber(sCur.clicks), formatDeltaBadge(sCur.clicks, sPrev.clicks))}
          ${renderMetricCard("Search Impressions", formatNumber(sCur.impressions), formatDeltaBadge(sCur.impressions, sPrev.impressions))}
        </tr>
        <tr>
          ${renderMetricCard("Average CTR", `${(sCur.ctr * 100).toFixed(2)}%`, formatDeltaBadge(sCur.ctr, sPrev.ctr))}
          ${renderMetricCard("Average Rank Position", `#${sCur.position.toFixed(1)}`, formatDeltaBadge(sCur.position, sPrev.position, true))}
        </tr>
      </table>

      <h3 style="margin:16px 0 8px 0;font-size:14px;font-weight:700;color:${BRAND_COLORS.dark};">Top Google Search Queries</h3>
      <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ${BRAND_COLORS.border};margin-bottom:8px;">
        <thead>
          <tr style="background-color:${BRAND_COLORS.subtleBg};">
            <th scope="col" align="left" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Query</th>
            <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Clicks</th>
            <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Impr.</th>
            <th scope="col" align="right" style="padding:8px 10px;font-size:11px;text-transform:uppercase;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">Pos.</th>
          </tr>
        </thead>
        <tbody>${queryRows}</tbody>
      </table>
    `;
  }

  const bodyHtml = `
    <p style="margin:0 0 22px 0;">
      Here is your on-demand analytics report for <strong>${escapeHtml(BUSINESS_INFO.name)}</strong> covering <strong>${escapeHtml(period.startDate)}</strong> through <strong>${escapeHtml(period.endDate)}</strong> (${escapeHtml(String(period.days))} day${period.days === 1 ? "" : "s"}), compared against the prior period (${escapeHtml(period.previousStartDate)} to ${escapeHtml(period.previousEndDate)}).
    </p>

    <h2 style="margin:0 0 12px 0;padding-bottom:6px;border-bottom:2px solid ${BRAND_COLORS.orange};font-size:18px;font-weight:800;color:${BRAND_COLORS.dark};">
      1. Storefront &amp; Business Performance (Firestore)
    </h2>
    ${firestoreHtml}

    <h2 style="margin:28px 0 12px 0;padding-bottom:6px;border-bottom:2px solid ${BRAND_COLORS.orange};font-size:18px;font-weight:800;color:${BRAND_COLORS.dark};">
      2. Website Traffic &amp; Engagement (Google Analytics 4)
    </h2>
    ${ga4Html}

    <h2 style="margin:28px 0 12px 0;padding-bottom:6px;border-bottom:2px solid ${BRAND_COLORS.orange};font-size:18px;font-weight:800;color:${BRAND_COLORS.dark};">
      3. Organic Search &amp; SEO (Google Search Console)
    </h2>
    ${gscHtml}

    ${renderPrimaryButton(BUSINESS_INFO.websiteUrl, "Open MF Packages Storefront")}
  `;

  const subject = `MF Packages Analytics Report — ${rangeLabel}`;

  const html = renderEmailLayout({
    title: subject,
    preheader: `${rangeLabel} report: orders, inquiries, GA4 traffic & Google Search Console metrics.`,
    badgeText: "Analytics Report",
    heading: `Performance Report: ${rangeLabel}`,
    subheading: `Reporting window: ${period.startDate} to ${period.endDate} · Requested by ${requestedBy}`,
    bodyHtml,
    footerNote: `Generated on-demand from the MF Packages Admin Portal by ${requestedBy}.`,
  });

  const textLines = [
    `MF PACKAGES — ANALYTICS PERFORMANCE REPORT (${rangeLabel})`,
    `Period: ${period.startDate} to ${period.endDate} (compared with ${period.previousStartDate} to ${period.previousEndDate})`,
    `Requested by: ${requestedBy}`,
    ``,
    `1. BUSINESS PERFORMANCE (FIRESTORE)`,
    firestore.ok
      ? [
          `- Orders: ${firestore.current.orderCount} (prev: ${firestore.previous.orderCount})`,
          `- Revenue (PKR): ${formatCurrencyValue(firestore.current.revenuePKR, "PKR")} (prev: ${formatCurrencyValue(firestore.previous.revenuePKR, "PKR")})`,
          `- Avg Order Value: ${formatCurrencyValue(firestore.current.avgOrderValuePKR, "PKR")}`,
          `- Inquiries: ${firestore.current.inquiryCount} (${firestore.current.unreadInquiries} unread)`,
          firestore.current.topProducts.length
            ? `- Top Products: ${firestore.current.topProducts.map((p) => `${p.name} (${p.units} units)`).join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : `Unavailable: ${firestore.error}`,
    ``,
    `2. WEBSITE TRAFFIC (GOOGLE ANALYTICS 4)`,
    ga4.ok
      ? [
          `- Active Users: ${formatNumber(ga4.current.activeUsers)} (prev: ${formatNumber(ga4.previous.activeUsers)})`,
          `- Sessions: ${formatNumber(ga4.current.sessions)} (prev: ${formatNumber(ga4.previous.sessions)})`,
          `- Pageviews: ${formatNumber(ga4.current.screenPageViews)}`,
          `- Engagement Rate: ${(ga4.current.engagementRate * 100).toFixed(1)}%`,
          `- Avg Session Duration: ${formatDurationSeconds(ga4.current.averageSessionDuration)}`,
          ga4.current.topPages.length
            ? `- Top Pages: ${ga4.current.topPages.map((p) => `${p.path} (${p.views})`).join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : `Unavailable: ${ga4.error}`,
    ``,
    `3. ORGANIC SEARCH (GOOGLE SEARCH CONSOLE)`,
    gsc.ok
      ? [
          `- Clicks: ${formatNumber(gsc.current.clicks)} (prev: ${formatNumber(gsc.previous.clicks)})`,
          `- Impressions: ${formatNumber(gsc.current.impressions)} (prev: ${formatNumber(gsc.previous.impressions)})`,
          `- Average CTR: ${(gsc.current.ctr * 100).toFixed(2)}%`,
          `- Average Position: #${gsc.current.position.toFixed(1)}`,
          gsc.current.topQueries.length
            ? `- Top Queries: ${gsc.current.topQueries.slice(0, 5).map((q) => `"${q.query}" (${q.clicks} clicks, #${q.position.toFixed(1)})`).join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : `Unavailable: ${gsc.error}`,
  ];

  return { subject, html, text: textLines.join("\n") };
}
