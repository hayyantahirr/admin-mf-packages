import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupportReplyTo } from "@/lib/email/config";
import { sendBatchEmails } from "@/lib/email/mailer";
import { buildAnnouncementEmail } from "@/lib/email/templates/announcement";
import { verifyAdminRequest } from "@/lib/security/adminAuth";
import {
  buildRateLimitExceededResponse,
  buildRateLimitHeaders,
  checkRateLimit,
} from "@/lib/security/rateLimit";
import {
  extractClientContext,
  isAllowedOrigin,
  isValidEmail,
  normalizeEmail,
  readJsonBodyWithLimit,
  sanitizeMultilineText,
  stripHeaderInjection,
} from "@/lib/security/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_RECIPIENTS_PER_SEND = 500;

/**
 * POST /api/emails/announcement
 * Sends personalized branded announcement emails to selected accepted customers
 * using Resend's single/batch API (1 individual email per recipient so addresses remain private).
 *
 * Protected by:
 * - Same-origin verification (`isAllowedOrigin`)
 * - Firebase Admin ID token verification (`verifyAdminRequest`)
 * - Upstash Redis sliding-window rate limiting (`adminAnnouncement`)
 * - Payload byte cap & input sanitization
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
    "adminAnnouncement",
    `${authCheck.user.uid}:${clientContext.ip}`,
    clientContext,
  );
  if (!rateLimit.success) {
    return buildRateLimitExceededResponse(
      rateLimit,
      "Announcement rate limit reached. Please wait a few minutes before sending another announcement.",
    );
  }

  const parsed = await readJsonBodyWithLimit(request, 128 * 1024);
  if (parsed.error) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const subject = stripHeaderInjection(parsed.data.subject || "", 180);
  const body = sanitizeMultilineText(parsed.data.body || "", 8000);
  const rawRecipients = Array.isArray(parsed.data.recipients)
    ? parsed.data.recipients
    : [];

  if (subject.length < 3) {
    return NextResponse.json(
      { error: "Subject must be at least 3 characters long." },
      { status: 400, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  if (body.length < 5) {
    return NextResponse.json(
      { error: "Announcement body must be at least 5 characters long." },
      { status: 400, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  // Deduplicate and validate recipients before calling Resend batch API
  const recipientMap = new Map();
  for (const entry of rawRecipients) {
    if (!entry) continue;
    const rawEmail = typeof entry === "string" ? entry : entry.email;
    const rawName = typeof entry === "object" ? entry.fullName || entry.name || "" : "";

    const email = normalizeEmail(rawEmail || "");
    if (!isValidEmail(email)) continue;

    if (!recipientMap.has(email)) {
      recipientMap.set(email, {
        email,
        fullName: stripHeaderInjection(rawName, 120),
      });
    }

    if (recipientMap.size >= MAX_RECIPIENTS_PER_SEND) {
      break;
    }
  }

  const recipients = Array.from(recipientMap.values());
  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "Please select at least one valid customer email address." },
      { status: 400, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  const announcementId = stripHeaderInjection(
    String(parsed.data.announcementId || crypto.randomUUID()),
    64,
  );
  const replyTo = getSupportReplyTo();

  // Build individual personalized email payloads so recipient addresses are never exposed to each other
  const emailPayloads = recipients.map((recipient) => {
    const content = buildAnnouncementEmail({
      subject,
      body,
      recipientName: recipient.fullName,
    });

    return {
      to: recipient.email,
      replyTo,
      subject: content.subject,
      html: content.html,
      text: content.text,
      tags: [
        { name: "category", value: "customer-announcement" },
        { name: "announcement_id", value: announcementId.slice(0, 64) },
      ],
    };
  });

  const batchResult = await sendBatchEmails(emailPayloads, {
    batchPrefix: `batch-announcement/${announcementId}`,
  });

  const statusCode =
    batchResult.ok || batchResult.partial ? 200 : batchResult.skipped ? 503 : 502;

  return NextResponse.json(
    {
      ok: batchResult.ok,
      partial: Boolean(batchResult.partial),
      announcementId,
      totalRequested: batchResult.totalRequested,
      sentCount: batchResult.sentCount,
      failedCount: batchResult.failedCount,
      emailIds: batchResult.emailIds,
      errors: batchResult.errors,
    },
    {
      status: statusCode,
      headers: buildRateLimitHeaders(rateLimit),
    },
  );
}
