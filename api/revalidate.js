/**
 * Triggers on-demand cache revalidation on the MF Packages storefront
 * via the local Next.js server route (/api/revalidate), keeping
 * REVALIDATE_SECRET strictly on the server.
 *
 * Never throws so a temporary revalidation failure cannot break admin saves.
 */
export async function revalidateStorefrontProducts({
  productId,
  productName,
} = {}) {
  try {
    const payload = { tags: ["products"] };
    if (productId) payload.productId = productId;
    if (productName) payload.productName = productName;

    const response = await fetch("/api/revalidate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      console.error(
        `Storefront product revalidation failed (${response.status}):`,
        errorBody,
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error("Storefront product revalidation error:", error);
    return false;
  }
}
