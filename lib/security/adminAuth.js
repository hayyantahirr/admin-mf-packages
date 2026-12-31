import { NextResponse } from "next/server";

/**
 * Verifies a Firebase Auth ID token sent via `Authorization: Bearer <idToken>`
 * against Firebase Identity Toolkit's official `accounts:lookup` endpoint.
 *
 * Confirms token authenticity, expiration, and that the user account is active
 * without requiring the heavy firebase-admin SDK.
 */
export async function verifyAdminRequest(request) {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required. Missing Bearer token." },
        { status: 401 },
      ),
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid authentication token." },
        { status: 401 },
      ),
    };
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!apiKey) {
    console.error("[AdminAuth] NEXT_PUBLIC_FIREBASE_API_KEY is not configured.");
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Server authentication configuration error." },
        { status: 500 },
      ),
    };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!lookupRes.ok) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Invalid or expired admin session. Please sign in again." },
          { status: 401 },
        ),
      };
    }

    const payload = await lookupRes.json();
    const account = Array.isArray(payload?.users) ? payload.users[0] : null;

    if (!account || !account.localId || !account.email) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Unable to verify admin account." },
          { status: 401 },
        ),
      };
    }

    if (account.disabled) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "This admin account has been disabled." },
          { status: 403 },
        ),
      };
    }

    return {
      ok: true,
      user: {
        uid: account.localId,
        email: String(account.email).toLowerCase(),
        displayName: account.displayName || "",
      },
    };
  } catch (err) {
    console.error("[AdminAuth] Token verification failed:", err?.message || err);
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Failed to verify authentication session." },
        { status: 503 },
      ),
    };
  }
}
