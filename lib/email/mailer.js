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

const MAX_BATCH_SIZE = 100;

/**
 * Validates and prepares a single email payload for Resend batch sending.
 */
function prepareBatchEmailItem(params) {
  const rawRecipients = Array.isArray(params.to) ? params.to : [params.to];
  const validRecipients = rawRecipients
    .map((addr) => normalizeEmail(addr))
    .filter((addr) => isValidEmail(addr));

  if (validRecipients.length === 0 || validRecipients.length > 50) {
    return null;
  }

  const cleanSubject = stripHeaderInjection(params.subject, 200);
  if (!cleanSubject || (!params.html && !params.text)) {
    return null;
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

  return payload;
}

/**
 * Sends 1 to N personalized emails via Resend:
 * - 1 email: uses single `resend.emails.send`
 * - 2+ emails: pre-validates all items, chunks into batches of 100, and calls
 *   `resend.batch.send` with per-chunk idempotency keys and exponential backoff on 429/5xx.
 */
export async function sendBatchEmails(emailItems, options = {}) {
  const client = getResendClient();
  if (!client) {
    console.warn("[Mailer] RESEND_API_KEY is not configured; skipping batch send.");
    return {
      ok: false,
      skipped: true,
      totalRequested: Array.isArray(emailItems) ? emailItems.length : 0,
      sentCount: 0,
      failedCount: Array.isArray(emailItems) ? emailItems.length : 0,
      emailIds: [],
      errors: ["Email service is not configured (missing RESEND_API_KEY)."],
    };
  }

  if (!Array.isArray(emailItems) || emailItems.length === 0) {
    return {
      ok: false,
      totalRequested: 0,
      sentCount: 0,
      failedCount: 0,
      emailIds: [],
      errors: ["No emails provided to send."],
    };
  }

  // Pre-send validation (Resend batch is atomic — invalid items must be filtered before sending)
  const prepared = [];
  let invalidCount = 0;
  for (const item of emailItems) {
    const clean = prepareBatchEmailItem(item);
    if (clean) {
      prepared.push(clean);
    } else {
      invalidCount += 1;
    }
  }

  if (prepared.length === 0) {
    return {
      ok: false,
      totalRequested: emailItems.length,
      sentCount: 0,
      failedCount: emailItems.length,
      emailIds: [],
      errors: ["All recipient email payloads failed validation."],
    };
  }

  const batchPrefix = sanitizeIdempotencyKey(
    options.batchPrefix || `batch-announcement/${Date.now()}`,
  );
  const maxRetries = options.maxRetries ?? 3;

  // Single email optimization: use standard /emails endpoint
  if (prepared.length === 1) {
    const singleRes = await sendEmail(prepared[0], {
      idempotencyKey: `${batchPrefix}/single`,
      maxRetries,
    });
    return {
      ok: singleRes.ok,
      totalRequested: emailItems.length,
      sentCount: singleRes.ok ? 1 : 0,
      failedCount: (singleRes.ok ? 0 : 1) + invalidCount,
      emailIds: singleRes.id ? [singleRes.id] : [],
      errors: singleRes.ok ? [] : [singleRes.error || "Failed to send email."],
    };
  }

  // Chunk into batches of 100 (Resend's per-request batch limit)
  const chunks = [];
  for (let i = 0; i < prepared.length; i += MAX_BATCH_SIZE) {
    chunks.push(prepared.slice(i, i + MAX_BATCH_SIZE));
  }

  const emailIds = [];
  const errors = [];
  let sentCount = 0;
  let failedCount = invalidCount;

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
    const chunk = chunks[chunkIndex];
    const idempotencyKey = sanitizeIdempotencyKey(`${batchPrefix}/chunk-${chunkIndex}`);
    let chunkSucceeded = false;
    let lastChunkError = "Unknown Resend batch error";

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const { data, error } = await client.batch.send(chunk, { idempotencyKey });

        if (!error && data) {
          const sentRecords = Array.isArray(data.data)
            ? data.data
            : Array.isArray(data)
              ? data
              : [];
          sentRecords.forEach((rec) => {
            if (rec?.id) emailIds.push(rec.id);
          });
          sentCount += chunk.length;
          chunkSucceeded = true;
          break;
        }

        lastChunkError = error
          ? `${error.name || "resend_batch_error"}: ${error.message || "Batch send failed"}`
          : "Empty response from Resend batch endpoint";

        if (!isRetryableError(error) || attempt === maxRetries) {
          console.error("[Mailer] Resend batch send failed:", {
            idempotencyKey,
            chunkIndex,
            chunkSize: chunk.length,
            attempt: attempt + 1,
            errorName: error?.name,
            statusCode: error?.statusCode,
            message: error?.message,
          });
          break;
        }
      } catch (networkErr) {
        lastChunkError = networkErr?.message || "Network error contacting Resend";
        if (attempt === maxRetries) {
          console.error("[Mailer] Resend batch network error after retries:", {
            idempotencyKey,
            chunkIndex,
            message: lastChunkError,
          });
          break;
        }
      }

      const baseDelayMs = Math.min(1000 * Math.pow(2, attempt), 16000);
      const jitterMs = Math.floor(Math.random() * 400);
      await sleep(baseDelayMs + jitterMs);
    }

    if (!chunkSucceeded) {
      failedCount += chunk.length;
      errors.push(`Chunk ${chunkIndex + 1}: ${lastChunkError}`);
    }
  }

  return {
    ok: sentCount > 0 && failedCount === 0,
    partial: sentCount > 0 && failedCount > 0,
    totalRequested: emailItems.length,
    sentCount,
    failedCount,
    emailIds,
    errors,
  };
}
