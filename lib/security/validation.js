import crypto from "node:crypto";

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/**
 * Escapes HTML special characters to prevent XSS / HTML injection in email templates.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Strips CR/LF and control characters to prevent SMTP/email header injection.
 */
export function stripHeaderInjection(value, maxLength = 250) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/[\r\n\0]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitizes multi-line text while preserving intentional line breaks and enforcing length limits.
 */
export function sanitizeMultilineText(value, maxLength = 5000) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .slice(0, maxLength);
}

/**
 * Normalizes and validates an email address.
 */
export function normalizeEmail(value) {
  return stripHeaderInjection(value, 254).toLowerCase();
}

export function isValidEmail(value) {
  if (typeof value !== "string") return false;
  const email = normalizeEmail(value);
  if (email.length < 5 || email.length > 254) return false;
  return EMAIL_REGEX.test(email);
}

/**
 * Constant-time secret comparison to prevent timing side-channel attacks.
 * Hashes both inputs with SHA-256 first so length differences never leak or throw.
 */
export function isSafeTimingEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") {
    return false;
  }
  if (!provided || !expected) return false;

  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/**
 * Safely parses a JSON request body with a strict byte size cap (prevents oversized payload DoS).
 */
export async function readJsonBodyWithLimit(request, maxBytes = 64 * 1024) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes) {
    return { error: "Payload too large.", status: 413, data: null };
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return { error: "Unable to read request body.", status: 400, data: null };
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return { error: "Payload too large.", status: 413, data: null };
  }

  if (!rawText.trim()) {
    return { error: "Empty request body.", status: 400, data: null };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "Request body must be a JSON object.", status: 400, data: null };
    }
    return { error: null, status: 200, data: parsed };
  } catch {
    return { error: "Invalid JSON payload.", status: 400, data: null };
  }
}

/**
 * Extracts client IP, User-Agent, and geo country from Vercel / reverse-proxy headers.
 */
export function extractClientContext(request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");

  const rawIp =
    (vercelForwarded && vercelForwarded.split(",")[0]) ||
    (forwardedFor && forwardedFor.split(",")[0]) ||
    realIp ||
    "unknown";

  return {
    ip: stripHeaderInjection(rawIp, 64) || "unknown",
    userAgent: stripHeaderInjection(request.headers.get("user-agent") || "", 200),
    country: stripHeaderInjection(request.headers.get("x-vercel-ip-country") || "", 8),
  };
}

/**
 * Verifies same-origin browser requests in production to deter cross-site email/API abuse.
 */
export function isAllowedOrigin(request) {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const candidate = origin || referer;

  if (!candidate) {
    return false;
  }

  let candidateHost = "";
  try {
    candidateHost = new URL(candidate).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set(["mfpackages.com", "www.mfpackages.com"]);

  const requestHost = request.headers.get("host");
  if (requestHost) {
    allowedHosts.add(requestHost.toLowerCase());
  }

  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
  }

  if (process.env.VERCEL_BRANCH_URL) {
    allowedHosts.add(process.env.VERCEL_BRANCH_URL.toLowerCase());
  }

  for (const envUrl of [process.env.NEXT_PUBLIC_SITE_URL, process.env.STOREFRONT_URL]) {
    if (!envUrl) continue;
    try {
      allowedHosts.add(new URL(envUrl).host.toLowerCase());
    } catch {
      // Ignore malformed env var
    }
  }

  if (process.env.ALLOWED_ORIGINS) {
    for (const item of process.env.ALLOWED_ORIGINS.split(",")) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      try {
        allowedHosts.add(new URL(trimmed).host.toLowerCase());
      } catch {
        allowedHosts.add(trimmed.toLowerCase());
      }
    }
  }

  return allowedHosts.has(candidateHost);
}

/**
 * Formats a numeric price cleanly for display in emails and reports.
 */
export function formatCurrencyValue(amount, currency = "PKR") {
  const numeric = Number(amount);
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  const code = stripHeaderInjection(currency || "PKR", 10).toUpperCase();

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "PKR" ? 0 : 2,
    }).format(safeValue);
  } catch {
    return `${code} ${safeValue.toLocaleString("en-US", {
      maximumFractionDigits: 2,
    })}`;
  }
}
