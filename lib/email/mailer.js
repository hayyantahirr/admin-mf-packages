import { Resend } from "resend";
import { getFromAddress, getSupportReplyTo } from "./config";
import { isValidEmail, normalizeEmail, stripHeaderInjection } from "../security/validation";

/**
 * Resend transactional email client following official Resend & email-best-practices guidelines:
 * - Explicit `{ data, error }` inspection (Resend SDK does not throw API errors)
 * - Deterministic idempotency keys (`<event-type>/<entity-id>`, <= 256 chars)
 * - Exponential backoff with jitter ONLY for retryable errors (429, 5xx, concurrent 409, timeouts)
 * - Header injection sanitization and recipient validation prior to API calls
 */

let resendInstance = null;

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!resendInstance) {
    resendInstance = new Resend(apiKey);
  }
  return resendInstance;
}

const NON_RETRYABLE_ERROR_NAMES = new Set([
  "validation_error",
  "invalid_idempotency_key",
  "authentication_error",
  "authorization_error",
  "invalid_idempotent_request",
  "unprocessable_entity",
  "missing_required_field",
  "restricted_api_key",
]);

function isRetryableError(error) {
  if (!error) return false;
  if (error.name && NON_RETRYABLE_ERROR_NAMES.has(error.name)) {
    return false;
  }
  if (
    error.name === "rate_limit_exceeded" ||
    error.name === "concurrent_idempotent_requests" ||
    error.name === "api_error" ||
    error.name === "internal_server_error"
  ) {
    return true;
  }

  const statusCode = Number(error.statusCode || error.status || 0);
  if (statusCode === 429 || statusCode >= 500) {
    return true;
  }
  if (statusCode >= 400 && statusCode < 500) {
    return false;
  }

  return true;
}

function sanitizeIdempotencyKey(key) {
  if (!key) return undefined;
  return String(key)
    .replace(/[^a-zA-Z0-9/_:-]/g, "-")
    .slice(0, 256);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sends a single transactional email via Resend with retries and idempotency.
 */
export async function sendEmail(params, options = {}) {
  const client = getResendClient();
  if (!client) {
    console.warn("[Mailer] RESEND_API_KEY is not configured; skipping email send.");
    return {
      ok: false,
      skipped: true,
      error: "Email service is not configured (missing RESEND_API_KEY).",
    };
  }

  const rawRecipients = Array.isArray(params.to) ? params.to : [params.to];
  const validRecipients = rawRecipients
    .map((addr) => normalizeEmail(addr))
    .filter((addr) => isValidEmail(addr));

  if (validRecipients.length === 0) {
    return {
      ok: false,
      error: "No valid recipient email address provided.",
    };
  }

  const cleanSubject = stripHeaderInjection(params.subject, 200);
  if (!cleanSubject) {
    return { ok: false, error: "Email subject is required." };
  }

  const rawReplyTo = params.replyTo ?? getSupportReplyTo();
  const replyToList = (Array.isArray(rawReplyTo) ? rawReplyTo : [rawReplyTo])
    .map((addr) => normalizeEmail(addr))
    .filter((addr) => isValidEmail(addr));

  const payload = {
    from: stripHeaderInjection(params.from || getFromAddress(), 200),
    to: validRecipients,
    subject: cleanSubject,
    html: params.html,
    text: params.text,
  };

  if (replyToList.length === 1) {
    payload.replyTo = replyToList[0];
  } else if (replyToList.length > 1) {
    payload.replyTo = replyToList;
  }

  if (Array.isArray(params.tags) && params.tags.length > 0) {
    payload.tags = params.tags;
  }

  const idempotencyKey = sanitizeIdempotencyKey(options.idempotencyKey);
  const maxRetries = options.maxRetries ?? 3;
  const sendOptions = idempotencyKey ? { idempotencyKey } : undefined;

  let lastErrorMessage = "Unknown Resend error";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { data, error } = await client.emails.send(payload, sendOptions);

      if (!error && data?.id) {
        return { ok: true, id: data.id };
      }

      lastErrorMessage = error
        ? `${error.name || "resend_error"}: ${error.message || "Failed to send"}`
        : "Empty response from Resend";

      if (!isRetryableError(error) || attempt === maxRetries) {
        console.error("[Mailer] Resend send failed:", {
          idempotencyKey,
          attempt: attempt + 1,
          errorName: error?.name,
          statusCode: error?.statusCode,
          message: error?.message,
        });
        return { ok: false, error: lastErrorMessage };
      }
    } catch (networkErr) {
      lastErrorMessage = networkErr?.message || "Network error contacting Resend";
      if (attempt === maxRetries) {
        console.error("[Mailer] Network error after retries:", {
          idempotencyKey,
          message: lastErrorMessage,
        });
        return { ok: false, error: lastErrorMessage };
      }
    }

    const baseDelayMs = Math.min(1000 * Math.pow(2, attempt), 16000);
    const jitterMs = Math.floor(Math.random() * 400);
    await sleep(baseDelayMs + jitterMs);
  }

  return { ok: false, error: lastErrorMessage };
}
