import { NextResponse } from "next/server";
import { getAdminEmails, getSupportReplyTo } from "@/lib/email/config";
import { sendEmail } from "@/lib/email/mailer";
import { buildAnalyticsReportEmail } from "@/lib/email/templates/analyticsReport";
import { collectAnalyticsReportData } from "@/lib/analytics/monthlyReportData";
import { verifyAdminRequest } from "@/lib/security/adminAuth";
import {
  buildRateLimitExceededResponse,
  buildRateLimitHeaders,
  checkRateLimit,
} from "@/lib/security/rateLimit";
import {
  extractClientContext,
  isAllowedOrigin,
  readJsonBodyWithLimit,
  stripHeaderInjection,
} from "@/lib/security/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VALID_PRESETS = new Set(["7d", "30d", "this_month", "last_month"]);

function extractBearerToken(request) {
  const authHeader = request.headers.get("authorization") || "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
}

/**
 * GET /api/analytics/report?preset=30d | ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 * Returns live Firestore + GA4 + Search Console metrics for the admin dashboard.
 */
export async function GET(request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const authCheck = await verifyAdminRequest(request);
  if (!authCheck.ok) {
    return authCheck.response;
  }

  const clientContext = extractClientContext(request);
  const rateLimit = await checkRateLimit(
    "adminReportView",
    `${authCheck.user.uid}:${clientContext.ip}`,
    clientContext,
  );
  if (!rateLimit.success) {
    return buildRateLimitExceededResponse(
      rateLimit,
      "Too many analytics report refreshes. Please wait a few minutes.",
    );
  }

  const { searchParams } = new URL(request.url);
  const rawPreset = (searchParams.get("preset") || "30d").trim();
  const startDate = searchParams.get("startDate")?.trim() || null;
  const endDate = searchParams.get("endDate")?.trim() || null;
  const preset = VALID_PRESETS.has(rawPreset) ? rawPreset : "30d";

  try {
    const report = await collectAnalyticsReportData(
      { preset, startDate, endDate },
      { userIdToken: extractBearerToken(request) },
    );

    return NextResponse.json(
      {
        ok: true,
        report,
        adminEmails: getAdminEmails(),
      },
      {
        status: 200,
        headers: buildRateLimitHeaders(rateLimit),
      },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Invalid reporting date range." },
      { status: 400, headers: buildRateLimitHeaders(rateLimit) },
    );
  }
}

/**
 * POST /api/analytics/report
 * Collects metrics for the requested range and emails the branded digest to admin recipients.
 */
export async function POST(request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const authCheck = await verifyAdminRequest(request);
  if (!authCheck.ok) {
    return authCheck.response;
  }

  const clientContext = extractClientContext(request);
  const rateLimit = await checkRateLimit(
    "adminReportEmail",
    `${authCheck.user.uid}:${clientContext.ip}`,
    clientContext,
  );
  if (!rateLimit.success) {
    return buildRateLimitExceededResponse(
      rateLimit,
      "Report email rate limit reached. Please wait a few minutes before emailing another report.",
    );
  }

  const parsed = await readJsonBodyWithLimit(request, 16 * 1024);
  if (parsed.error) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const rawPreset = stripHeaderInjection(parsed.data.preset || "30d", 32);
  const startDate = parsed.data.startDate
    ? stripHeaderInjection(parsed.data.startDate, 20)
    : null;
  const endDate = parsed.data.endDate
    ? stripHeaderInjection(parsed.data.endDate, 20)
    : null;
  const preset = VALID_PRESETS.has(rawPreset) ? rawPreset : "30d";
  const requestTimestamp = stripHeaderInjection(
    String(parsed.data.requestTimestamp || Date.now()),
    32,
  );

  let reportData;
  try {
    reportData = await collectAnalyticsReportData(
      { preset, startDate, endDate },
      { userIdToken: extractBearerToken(request) },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Invalid reporting date range." },
      { status: 400, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  const adminRecipients = getAdminEmails();
  const emailContent = buildAnalyticsReportEmail(reportData, {
    requestedBy: authCheck.user.email,
  });

  const idempotencyKey = `admin-report/${reportData.period.startDate}_${reportData.period.endDate}/${requestTimestamp}`;

  const sendResult = await sendEmail(
    {
      to: adminRecipients,
      replyTo: getSupportReplyTo(),
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
      tags: [
        { name: "category", value: "admin-analytics-report" },
        {
          name: "range",
          value: `${reportData.period.startDate}_to_${reportData.period.endDate}`,
        },
      ],
    },
    { idempotencyKey },
  );

  return NextResponse.json(
    {
      ok: sendResult.ok,
      emailId: sendResult.id || null,
      error: sendResult.ok ? null : sendResult.error,
      recipients: adminRecipients,
      period: reportData.period,
      sources: {
        firestore: reportData.firestore.ok,
        ga4: reportData.ga4.ok,
        gsc: reportData.gsc.ok,
      },
    },
    {
      status: sendResult.ok ? 200 : 502,
      headers: buildRateLimitHeaders(rateLimit),
    },
  );
}
