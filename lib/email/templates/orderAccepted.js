import { BRAND_COLORS, BUSINESS_INFO } from "../config";
import { escapeHtml, formatCurrencyValue } from "../../security/validation";
import { renderEmailLayout, renderPrimaryButton } from "./layout";

/**
 * Builds the transactional "Order Accepted" email sent to customers when an admin accepts an order.
 * Follows email-best-practices (WCAG AA >= 4.5:1 contrast, accessible tables, plain-text fallback).
 */
export function buildOrderAcceptedEmail(order) {
  const orderId = order.orderId || order.firestoreDocId || "MF-ORDER";
  const customer = order.customerDetails || {};
  const currency = order.currencyUsed || "PKR";
  const items = Array.isArray(order.items) ? order.items : [];
  const totalConverted = Number(order.totalAmountConverted || order.totalAmountPKR || 0);
  const totalPKR = Number(order.totalAmountPKR || 0);
  const totalFormatted = formatCurrencyValue(totalConverted, currency);
  const showPkrNote = currency !== "PKR" && totalPKR > 0;

  const itemsSum = items.reduce(
    (sum, item) => sum + Number(item.totalPriceConverted || 0),
    0,
  );
  const shippingAmount =
    order.shippingFeeConverted !== undefined
      ? Number(order.shippingFeeConverted)
      : Math.max(0, totalConverted - itemsSum);
  const subtotalAmount = Math.max(0, totalConverted - shippingAmount);

  const whatsappSupportLink = `${BUSINESS_INFO.whatsappUrl}?text=${encodeURIComponent(
    `Assalam-o-Alaikum MF Packages, I have a question regarding my accepted Order ${orderId}.`,
  )}`;

  const itemRowsHtml = items
    .map((item) => {
      const itemPrice = formatCurrencyValue(item.totalPriceConverted, currency);
      return `<tr>
        <td style="padding:12px 10px;border-bottom:1px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.text};font-weight:600;">
          ${escapeHtml(item.name)}
          <div style="font-size:12px;font-weight:400;color:${BRAND_COLORS.muted};margin-top:2px;">
            Size: ${escapeHtml(item.size || "Standard")}
          </div>
        </td>
        <td align="center" style="padding:12px 10px;border-bottom:1px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.text};white-space:nowrap;">
          ${escapeHtml(String(item.quantity ?? 1))}
        </td>
        <td align="right" style="padding:12px 10px;border-bottom:1px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.text};font-weight:700;white-space:nowrap;">
          ${escapeHtml(itemPrice)}
        </td>
      </tr>`;
    })
    .join("");

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">
      Hi <strong>${escapeHtml(customer.fullName || "Valued Customer")}</strong>,
    </p>
    <p style="margin:0 0 20px 0;">
      Great news! Your order with <strong>${escapeHtml(BUSINESS_INFO.name)}</strong> has been <strong>Accepted</strong> by our team and is now moving into fulfillment.
    </p>

    <!-- Accepted Status Banner Box -->
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.successBg};border:1px solid ${BRAND_COLORS.successBorder};border-radius:12px;margin-bottom:24px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:${BRAND_COLORS.successText};font-weight:700;">
            Order Reference
          </p>
          <p style="margin:4px 0 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:22px;font-weight:800;color:${BRAND_COLORS.dark};">
            ${escapeHtml(orderId)}
          </p>
          <p style="margin:8px 0 0 0;font-size:14px;color:${BRAND_COLORS.text};">
            Status: <strong style="color:${BRAND_COLORS.successText};">Accepted</strong>
            &nbsp;&middot;&nbsp;
            Total: <strong style="color:${BRAND_COLORS.dark};">${escapeHtml(totalFormatted)}</strong>${
              showPkrNote
                ? ` <span style="font-size:13px;color:${BRAND_COLORS.muted};">(${escapeHtml(formatCurrencyValue(totalPKR, "PKR"))})</span>`
                : ""
            }
          </p>
        </td>
      </tr>
    </table>

    <!-- Order Items Table (Genuine Data Table) -->
    <h2 style="margin:0 0 12px 0;font-size:17px;font-weight:700;color:${BRAND_COLORS.dark};">
      Accepted Order Summary
    </h2>
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border:1px solid ${BRAND_COLORS.border};margin-bottom:20px;">
      <thead>
        <tr style="background-color:${BRAND_COLORS.subtleBg};">
          <th scope="col" align="left" style="padding:10px;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">
            Item
          </th>
          <th scope="col" align="center" style="padding:10px;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">
            Qty
          </th>
          <th scope="col" align="right" style="padding:10px;font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:${BRAND_COLORS.muted};border-bottom:1px solid ${BRAND_COLORS.border};">
            Total
          </th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
      </tbody>
    </table>

    <!-- Totals -->
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom:24px;">
      <tr>
        <td style="padding:4px 0;color:${BRAND_COLORS.muted};font-size:14px;">Subtotal</td>
        <td align="right" style="padding:4px 0;color:${BRAND_COLORS.text};font-size:14px;font-weight:600;">${escapeHtml(formatCurrencyValue(subtotalAmount, currency))}</td>
      </tr>
      ${
        shippingAmount > 0
          ? `<tr>
              <td style="padding:4px 0;color:${BRAND_COLORS.muted};font-size:14px;">Shipping</td>
              <td align="right" style="padding:4px 0;color:${BRAND_COLORS.text};font-size:14px;font-weight:600;">${escapeHtml(formatCurrencyValue(shippingAmount, currency))}</td>
            </tr>`
          : ""
      }
      <tr>
        <td style="padding:10px 0 0 0;border-top:2px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.dark};font-size:16px;font-weight:800;">Grand Total</td>
        <td align="right" style="padding:10px 0 0 0;border-top:2px solid ${BRAND_COLORS.border};color:${BRAND_COLORS.orangeText};font-size:18px;font-weight:800;">${escapeHtml(totalFormatted)}</td>
      </tr>
    </table>

    <!-- Expected Next Steps -->
    <h2 style="margin:0 0 10px 0;font-size:17px;font-weight:700;color:${BRAND_COLORS.dark};">
      What Happens Next
    </h2>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.subtleBg};border:1px solid ${BRAND_COLORS.border};border-radius:10px;margin-bottom:24px;">
      <tr>
        <td style="padding:16px 20px;font-size:14px;line-height:1.7;color:${BRAND_COLORS.text};">
          <p style="margin:0 0 8px 0;">
            <strong>1. Preparation &amp; Quality Inspection:</strong> Our packaging team is now preparing and verifying your items to ensure everything meets MF Packages quality standards.
          </p>
          <p style="margin:0 0 8px 0;">
            <strong>2. Dispatch &amp; Delivery Coordination:</strong> Once your order is packed and handed over for shipping, we will share dispatch and tracking updates with you directly via WhatsApp or phone.
          </p>
          <p style="margin:0;">
            <strong>3. Need Changes or Custom Details?</strong> Reply directly to this email or message us on WhatsApp with your Order ID (<strong>${escapeHtml(orderId)}</strong>) and our team will assist right away.
          </p>
        </td>
      </tr>
    </table>

    <!-- Shipping Information -->
    <h2 style="margin:0 0 10px 0;font-size:17px;font-weight:700;color:${BRAND_COLORS.dark};">
      Shipping Information
    </h2>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.subtleBg};border:1px solid ${BRAND_COLORS.border};border-radius:10px;margin-bottom:20px;">
      <tr>
        <td style="padding:14px 18px;font-size:14px;line-height:1.6;">
          <strong>${escapeHtml(customer.fullName || "")}</strong><br />
          ${escapeHtml(customer.address || "Address on file")}<br />
          Phone: ${escapeHtml(customer.phone || "N/A")}<br />
          Email: ${escapeHtml(customer.email || "N/A")}
        </td>
      </tr>
    </table>

    ${renderPrimaryButton(whatsappSupportLink, `Message MF Packages on WhatsApp (${orderId})`)}
  `;

  const subject = `Order Accepted: ${orderId} — MF Packages`;

  const html = renderEmailLayout({
    title: subject,
    preheader: `Your MF Packages order ${orderId} (${totalFormatted}) has been accepted and is being prepared.`,
    badgeText: "Accepted",
    badgeBg: BRAND_COLORS.successText,
    heading: "Your order has been accepted!",
    subheading: `Order ${orderId} is confirmed and our team is preparing it for dispatch.`,
    bodyHtml,
    footerNote: `Have a question about your order? Simply reply to this email (${BUSINESS_INFO.supportEmail}) or reach us on WhatsApp at ${BUSINESS_INFO.phone}.`,
  });

  const textItems = items
    .map(
      (item) =>
        `- ${item.name} (Size: ${item.size || "Standard"}) x ${item.quantity} = ${formatCurrencyValue(
          item.totalPriceConverted,
          currency,
        )}`,
    )
    .join("\n");

  const text = [
    `MF PACKAGES — ORDER ACCEPTED`,
    `Order Reference: ${orderId}`,
    `Status: Accepted`,
    ``,
    `Hi ${customer.fullName || "Valued Customer"},`,
    `Great news! Your order with MF Packages has been accepted by our team and is now moving into fulfillment.`,
    ``,
    `ORDER SUMMARY:`,
    textItems,
    ``,
    `Subtotal: ${formatCurrencyValue(subtotalAmount, currency)}`,
    shippingAmount > 0 ? `Shipping: ${formatCurrencyValue(shippingAmount, currency)}` : null,
    `Grand Total: ${totalFormatted}${showPkrNote ? ` (${formatCurrencyValue(totalPKR, "PKR")})` : ""}`,
    ``,
    `WHAT HAPPENS NEXT:`,
    `1. Preparation & Quality Inspection: Our packaging team is preparing and inspecting your items.`,
    `2. Dispatch & Delivery Coordination: We will share dispatch/tracking updates via WhatsApp or phone once shipped.`,
    `3. Need Changes? Reply to this email (${BUSINESS_INFO.supportEmail}) or contact us on WhatsApp (${BUSINESS_INFO.phone}) with Order ID ${orderId}.`,
    ``,
    `SHIPPING DETAILS:`,
    `${customer.fullName || ""}`,
    `${customer.address || "Address on file"}`,
    `Phone: ${customer.phone || "N/A"}`,
    `Email: ${customer.email || "N/A"}`,
    ``,
    `Chat with us on WhatsApp: ${whatsappSupportLink}`,
    `Website: ${BUSINESS_INFO.websiteUrl}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return { subject, html, text };
}
