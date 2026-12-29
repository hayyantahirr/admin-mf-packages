import { NextResponse } from "next/server";

export async function POST(request) {
  const storefrontUrl = process.env.STOREFRONT_URL?.replace(/\/+$/, "");
  const revalidateSecret = process.env.REVALIDATE_SECRET;

  if (!storefrontUrl || !revalidateSecret) {
    console.error(
      "Storefront revalidation misconfigured: STOREFRONT_URL and REVALIDATE_SECRET must be set.",
    );
    return NextResponse.json(
      {
        revalidated: false,
        error: "Server is missing STOREFRONT_URL or REVALIDATE_SECRET env vars.",
      },
      { status: 500 },
    );
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const tags =
    Array.isArray(body?.tags) && body.tags.length > 0
      ? body.tags
      : ["products"];

  const payload = { tags };
  if (typeof body?.productId === "string" && body.productId.trim()) {
    payload.productId = body.productId.trim();
  }
  if (typeof body?.productName === "string" && body.productName.trim()) {
    payload.productName = body.productName.trim();
  }

  try {
    const response = await fetch(`${storefrontUrl}/api/revalidate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidate-secret": revalidateSecret,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error(
        `Storefront revalidation failed (${response.status}):`,
        errorText,
      );
      return NextResponse.json(
        {
          revalidated: false,
          status: response.status,
          error: errorText || "Storefront revalidation request failed.",
        },
        { status: 502 },
      );
    }

    const data = await response.json().catch(() => ({}));
    return NextResponse.json({ revalidated: true, ...data });
  } catch (error) {
    console.error("Error calling storefront revalidation endpoint:", error);
    return NextResponse.json(
      {
        revalidated: false,
        error: "Failed to reach storefront revalidation endpoint.",
      },
      { status: 502 },
    );
  }
}
