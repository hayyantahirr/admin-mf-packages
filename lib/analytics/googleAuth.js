import crypto from "node:crypto";

/**
 * Zero-dependency Google Service Account OAuth2 JWT token generator.
 * Works natively on Vercel Serverless / Node.js without bundling heavy SDKs.
 *
 * Accepts EITHER:
 * - GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
 * - GOOGLE_SERVICE_ACCOUNT_JSON (raw JSON or base64-encoded JSON)
 */

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const tokenCache = new Map();

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function getGoogleServiceAccountCredentials() {
  const jsonEnv = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (jsonEnv) {
    try {
      const decoded = jsonEnv.startsWith("{")
        ? jsonEnv
        : Buffer.from(jsonEnv, "base64").toString("utf8");
      const parsed = JSON.parse(decoded);
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email.trim(),
          privateKey: String(parsed.private_key).replace(/\\n/g, "\n"),
          projectId: parsed.project_id || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
        };
      }
    } catch (err) {
      console.error("[GoogleAuth] Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON:", err?.message);
    }
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();

  if (email && rawKey) {
    const cleanedKey = rawKey
      .replace(/^["']|["']$/g, "")
      .replace(/\\n/g, "\n");
    return {
      clientEmail: email,
      privateKey: cleanedKey,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
    };
  }

  return null;
}

/**
 * Obtains a cached OAuth2 access token for the requested Google API scopes.
 */
export async function getGoogleAccessToken(scopes) {
  const creds = getGoogleServiceAccountCredentials();
  if (!creds) {
    return null;
  }

  const scopeKey = Array.isArray(scopes) ? scopes.slice().sort().join(" ") : String(scopes);
  const cached = tokenCache.get(scopeKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: scopeKey,
      aud: TOKEN_ENDPOINT,
      exp: nowSec + 3600,
      iat: nowSec,
    }),
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  let response;
  let lastFetchErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetch(TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok && (response.status >= 500 || response.status === 429) && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      lastFetchErr = null;
      break;
    } catch (err) {
      const causeMsg = err?.cause?.code || err?.cause?.message || "";
      lastFetchErr = new Error(
        `Google OAuth fetch error: ${err?.message || err}${causeMsg ? ` (${causeMsg})` : ""}`,
      );
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  if (lastFetchErr) {
    throw lastFetchErr;
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Google OAuth token exchange failed (${response.status}): ${errText.slice(0, 200)}`,
    );
  }

  const data = await response.json();
  const expiresInMs = Number(data.expires_in || 3600) * 1000;
  tokenCache.set(scopeKey, {
    token: data.access_token,
    expiresAt: Date.now() + expiresInMs,
  });

  return data.access_token;
}
