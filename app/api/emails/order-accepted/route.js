import { NextResponse } from "next/server";
import { getSupportReplyTo } from "@/lib/email/config";
import { sendEmail } from "@/lib/email/mailer";
import { buildOrderAcceptedEmail } from "@/lib/email/templates/orderAccepted";
import { fetchFirestoreDocumentById } from "@/lib/analytics/firestoreMetrics";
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

const DOC_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

function extractBearerToken(request) {
  const authHeader = request.headers.get("authorization") || "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
}

function sanitizeOrderPayload(raw) {
  const firestoreDocId = stripHeaderInjection(raw.firestoreDocId || raw.id || "", 64);
  const fallbackOrderId = firestoreDocId ? firestoreDocId.slice(0, 12).toUpperCase() : "";
  const orderId = stripHeaderInjection(raw.orderId || fallbackOrderId, 48).toUpperCase();

  const customer = raw.customerDetails || {};
  const customerEmail = normalizeEmail(customer.email || "");
  const customerName = stripHeaderInjection(customer.fullName || "", 120);
  const customerPhone = stripHeaderInjection(customer.phone || "", 40);
  const customerAddress = sanitizeMultilineText(customer.address || "", 500);
  const currencyUsed = stripHeaderInjection(raw.currencyUsed || "PKR", 10).toUpperCase();
  const paymentMethod = stripHeaderInjection(raw.paymentMethod || "bank", 40);

  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 50) : [];
  const items = rawItems
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      id: stripHeaderInjection(item.id || "", 64),
      name: stripHeaderInjection(item.name || "Packaging Item", 160),
      size: stripHeaderInjection(item.size || "Standard", 60),
      quantity: Math.max(1, Math.min(10_000_000, Number(item.quantity) || 1)),
      totalPriceConverted: Math.max(0, Number(item.totalPriceConverted) || 0),
      basePricePKR: Math.max(0, Number(item.basePricePKR) || 0),
    }));

  return {
    firestoreDocId,
    orderId,
    customerDetails: {
      fullName: customerName,
      email: customerEmail,
      phone: customerPhone,
      address: customerAddress,
    },
    items,
    paymentMethod,
    status: "Accepted",
    totalAmountConverted: Math.max(0, Number(raw.totalAmountConverted) || 0),
    totalAmountPKR: Math.max(0, Number(raw.totalAmountPKR) || 0),
    shippingFeeConverted:
      raw.shippingFeeConverted !== undefined
        ? Math.max(0, Number(raw.shippingFeeConverted) || 0)
        : undefined,
    currencyUsed,
  };
}

/**
 * POST /api/emails/order-accepted
 * Sends a branded transactional "Order Accepted" confirmation email to the customer.
 * Protected by Firebase Admin authentication, same-origin checks, and Upstash rate limits.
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
  const ipLimit = await checkRateLimit(
    "orderAcceptedIp",
    `${authCheck.user.uid}:${clientContext.ip}`,
    clientContext,
  );
  if (!ipLimit.success) {
    return buildRateLimitExceededResponse(
      ipLimit,
      "Too many order acceptance email requests. Please wait a few minutes.",
    );
  }

  const parsed = await readJsonBodyWithLimit(request, 64 * 1024);
  if (parsed.error) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  let order = sanitizeOrderPayload(parsed.data);

  // Authoritative lookup from Firestore when document ID is provided
  if (order.firestoreDocId && DOC_ID_RE.test(order.firestoreDocId)) {
    const lookup = await fetchFirestoreDocumentById(
      "orders",
      order.firestoreDocId,
      extractBearerToken(request),
    );
    if (lookup.ok && !lookup.data) {
      return NextResponse.json(
        { error: "Referenced order was not found in Firestore." },
        { status: 404 },
      );
    }
    if (lookup.ok && lookup.data) {
      order = sanitizeOrderPayload({
        ...order,
        ...lookup.data,
        firestoreDocId: order.firestoreDocId,
      });
    }
  }

  if (!order.orderId) {
    return NextResponse.json({ error: "Order reference ID is required." }, { status: 400 });
  }

  if (!isValidEmail(order.customerDetails.email)) {
    return NextResponse.json(
      { error: "Customer does not have a valid email address on this order." },
      { status: 400 },
    );
  }

  // Secondary per-customer-email rate limit to prevent duplicate inbox floods
  const emailLimit = await checkRateLimit(
    "orderAcceptedEmail",
    order.customerDetails.email,
    clientContext,
  );
  if (!emailLimit.success) {
    return buildRateLimitExceededResponse(
      emailLimit,
      "Too many acceptance emails sent to this customer address recently.",
    );
  }

  const emailContent = buildOrderAcceptedEmail(order);
  const idempotencyOrderId = order.firestoreDocId || order.orderId;

  const sendResult = await sendEmail(
    {
      to: order.customerDetails.email,
      replyTo: getSupportReplyTo(),
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
      tags: [
        { name: "category", value: "order-accepted" },
        { name: "order_id", value: order.orderId },
      ],
    },
    { idempotencyKey: `order-accepted/${idempotencyOrderId}` },
  );

  return NextResponse.json(
    {
      ok: sendResult.ok,
      orderId: order.orderId,
      recipient: order.customerDetails.email,
      emailId: sendResult.id || null,
      error: sendResult.ok ? null : sendResult.error,
    },
    {
      status: sendResult.ok ? 200 : 502,
      headers: buildRateLimitHeaders(ipLimit),
    },
  );
}
