import { getMonthlyFirestoreMetrics } from "./firestoreMetrics";
import { getMonthlyGa4Metrics } from "./ga4Metrics";
import { getMonthlyGscMetrics } from "./gscMetrics";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

function formatIsoDateUtc(date) {
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function parseIsoDateUtc(dateStr) {
  if (!ISO_DATE_RE.test(String(dateStr || ""))) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatReadableRange(startDt, endDt) {
  const opts = { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" };
  const s = startDt.toLocaleDateString("en-US", opts);
  const e = endDt.toLocaleDateString("en-US", opts);
  return s === e ? s : `${s} – ${e}`;
}

/**
 * Resolves a preset ("7d", "30d", "this_month", "last_month") or custom
 * `startDate` / `endDate` ("YYYY-MM-DD") into a normalized reporting window
 * paired with an equal-length preceding comparison window.
 */
export function buildCustomReportingPeriod({
  preset = "30d",
  startDate = null,
  endDate = null,
} = {}) {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  );

  let startDt = null;
  let endDt = null;
  let label = "";
  let key = "";

  if (startDate && endDate) {
    startDt = parseIsoDateUtc(startDate);
    endDt = parseIsoDateUtc(endDate);

    if (!startDt || !endDt) {
      throw new Error("Invalid date format. Expected YYYY-MM-DD for startDate and endDate.");
    }
    if (startDt.getTime() > endDt.getTime()) {
      throw new Error("Start date must be on or before end date.");
    }
    const spanDays = Math.round((endDt.getTime() - startDt.getTime()) / MS_PER_DAY) + 1;
    if (spanDays > MAX_RANGE_DAYS) {
      throw new Error(`Date range cannot exceed ${MAX_RANGE_DAYS} days.`);
    }

    label = formatReadableRange(startDt, endDt);
    key = `${startDate}_${endDate}`;
  } else if (preset === "7d") {
    endDt = todayUtc;
    startDt = new Date(todayUtc.getTime() - 6 * MS_PER_DAY);
    label = `Last 7 Days (${formatReadableRange(startDt, endDt)})`;
    key = `last-7d_${formatIsoDateUtc(startDt)}_${formatIsoDateUtc(endDt)}`;
  } else if (preset === "this_month") {
    startDt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    endDt = todayUtc;
    const monthName = startDt.toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    label = `This Month (${monthName})`;
    key = `this-month_${formatIsoDateUtc(startDt)}_${formatIsoDateUtc(endDt)}`;
  } else if (preset === "last_month") {
    const prevStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0),
    );
    const thisMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
    );
    startDt = prevStart;
    endDt = new Date(thisMonthStart.getTime() - MS_PER_DAY);
    label = prevStart.toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    key = `last-month_${formatIsoDateUtc(startDt)}_${formatIsoDateUtc(endDt)}`;
  } else {
    // Default: "30d"
    endDt = todayUtc;
    startDt = new Date(todayUtc.getTime() - 29 * MS_PER_DAY);
    label = `Last 30 Days (${formatReadableRange(startDt, endDt)})`;
    key = `last-30d_${formatIsoDateUtc(startDt)}_${formatIsoDateUtc(endDt)}`;
  }

  const days = Math.round((endDt.getTime() - startDt.getTime()) / MS_PER_DAY) + 1;
  const endExclusiveMs = endDt.getTime() + MS_PER_DAY;

  const prevEndDt = new Date(startDt.getTime() - MS_PER_DAY);
  const prevStartDt = new Date(prevEndDt.getTime() - (days - 1) * MS_PER_DAY);
  const prevEndExclusiveMs = startDt.getTime();

  return {
    key,
    label,
    days,
    startDate: formatIsoDateUtc(startDt),
    endDate: formatIsoDateUtc(endDt),
    startTimestampMs: startDt.getTime(),
    endExclusiveTimestampMs: endExclusiveMs,
    previousLabel: formatReadableRange(prevStartDt, prevEndDt),
    previousStartDate: formatIsoDateUtc(prevStartDt),
    previousEndDate: formatIsoDateUtc(prevEndDt),
    previousStartTimestampMs: prevStartDt.getTime(),
    previousEndExclusiveTimestampMs: prevEndExclusiveMs,
  };
}

/**
 * Aggregates Firestore, GA4, and Google Search Console metrics in parallel
 * for any preset or custom date range.
 * Each source fails gracefully so one unconfigured or failing service never blocks the others.
 */
export async function collectAnalyticsReportData(rangeOptions = {}, fetchOptions = {}) {
  const period = buildCustomReportingPeriod(rangeOptions);

  const [firestore, ga4, gsc] = await Promise.all([
    getMonthlyFirestoreMetrics(period, fetchOptions),
    getMonthlyGa4Metrics(period),
    getMonthlyGscMetrics(period),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    period,
    firestore,
    ga4,
    gsc,
  };
}
