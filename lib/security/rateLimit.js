import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { NextResponse, after } from "next/server";

/**
 * Serverless-safe rate limiting powered by Upstash Redis (@upstash/ratelimit)
 * with automatic IP deny-list protection (enableProtection: true).
 *
 * Falls back to an in-memory sliding window when Upstash credentials are not
 * configured so local development and initial deploys never crash.
 */

const PRESETS = {
  adminReportView: {
    requests: 30,
    window: "10 m",
    windowMs: 10 * 60 * 1000,
    prefix: "mfpackages-admin:rl:report:view",
  },
  adminReportEmail: {
    requests: 5,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mfpackages-admin:rl:report:email",
  },
  orderAcceptedIp: {
    requests: 30,
    window: "10 m",
    windowMs: 10 * 60 * 1000,
    prefix: "mfpackages-admin:rl:order-accepted:ip",
  },
  orderAcceptedEmail: {
    requests: 5,
    window: "10 m",
    windowMs: 10 * 60 * 1000,
    prefix: "mfpackages-admin:rl:order-accepted:email",
  },
  adminAnnouncement: {
    requests: 10,
    window: "15 m",
    windowMs: 15 * 60 * 1000,
    prefix: "mfpackages-admin:rl:announcement",
  },
};

const ephemeralCache = new Map();
const memoryStore = new Map();
let upstashClientCache = null;
let loggedFallbackWarning = false;

function hasUpstashEnv() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  );
}

function getUpstashLimiters() {
  if (!hasUpstashEnv()) return null;
  if (upstashClientCache) return upstashClientCache;

  const redis = Redis.fromEnv();
  const limiters = {};

  for (const [key, cfg] of Object.entries(PRESETS)) {
    limiters[key] = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(cfg.requests, cfg.window),
      prefix: cfg.prefix,
      ephemeralCache,
      analytics: true,
      enableProtection: true,
      timeout: 3000,
    });
  }

  upstashClientCache = limiters;
  return upstashClientCache;
}

/**
 * In-memory sliding window fallback for environments without Upstash Redis configured.
 */
function checkMemoryLimit(presetKey, identifier) {
  const cfg = PRESETS[presetKey];
  const now = Date.now();
  const windowStart = now - cfg.windowMs;
  const bucketKey = `${cfg.prefix}:${identifier}`;

  const existing = memoryStore.get(bucketKey) || [];
  const recent = existing.filter((ts) => ts > windowStart);

  if (memoryStore.size > 5000) {
    memoryStore.clear();
  }

  if (recent.length >= cfg.requests) {
    const oldest = recent[0] || now;
    const reset = oldest + cfg.windowMs;
    memoryStore.set(bucketKey, recent);
    return {
      success: false,
      limit: cfg.requests,
      remaining: 0,
      reset,
      reason: "memoryLimit",
      source: "memory",
    };
  }

  recent.push(now);
  memoryStore.set(bucketKey, recent);

  return {
    success: true,
    limit: cfg.requests,
    remaining: Math.max(0, cfg.requests - recent.length),
    reset: now + cfg.windowMs,
    reason: undefined,
    source: "memory",
  };
}

/**
 * Checks rate limit for a given preset and identifier.
 * Passes ip, userAgent, and country so Upstash's Auto IP Deny List is active.
 */
export async function checkRateLimit(presetKey, identifier, clientContext = {}) {
  const cfg = PRESETS[presetKey];
  if (!cfg) {
    throw new Error(`Unknown rate limit preset: ${presetKey}`);
  }

  const safeId = String(identifier || "anonymous").toLowerCase().slice(0, 128);
  const upstashLimiters = getUpstashLimiters();

  if (!upstashLimiters) {
    if (!loggedFallbackWarning) {
      loggedFallbackWarning = true;
      console.warn(
        "[RateLimit] UPSTASH_REDIS_REST_URL/TOKEN not set — using in-memory fallback. Configure Upstash Redis for distributed rate limiting.",
      );
    }
    return checkMemoryLimit(presetKey, safeId);
  }

  try {
    const limiter = upstashLimiters[presetKey];
    const result = await limiter.limit(safeId, {
      ip: clientContext.ip !== "unknown" ? clientContext.ip : undefined,
      userAgent: clientContext.userAgent || undefined,
      country: clientContext.country || undefined,
    });

    if (result.pending) {
      try {
        after(() => result.pending.catch(() => {}));
      } catch {
        result.pending.catch(() => {});
      }
    }

    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
      reason: result.reason,
      source: "upstash",
    };
  } catch (err) {
    console.error(
      `[RateLimit] Upstash error on ${presetKey}, falling back to memory limiter:`,
      err?.message || err,
    );
    return checkMemoryLimit(presetKey, safeId);
  }
}

/**
 * Builds standard rate-limit headers for both allowed and throttled responses.
 */
export function buildRateLimitHeaders(result) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil(((result?.reset || Date.now() + 60_000) - Date.now()) / 1000),
  );

  const headers = {
    "X-RateLimit-Limit": String(result?.limit ?? 0),
    "X-RateLimit-Remaining": String(result?.remaining ?? 0),
    "X-RateLimit-Reset": String(result?.reset ?? 0),
  };

  if (result && !result.success) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }

  return headers;
}

/**
 * Returns a clean 429 Too Many Requests response with Retry-After headers.
 */
export function buildRateLimitExceededResponse(result, customMessage) {
  const headers = buildRateLimitHeaders(result);
  const message =
    result?.reason === "denyList"
      ? "Request blocked by automated abuse protection."
      : customMessage || "Too many requests. Please wait a few minutes and try again.";

  return NextResponse.json(
    {
      error: message,
      retryAfterSeconds: Number(headers["Retry-After"] || 60),
    },
    {
      status: 429,
      headers,
    },
  );
}
