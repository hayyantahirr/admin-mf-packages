import { BRAND_COLORS, BUSINESS_INFO } from "../config";
import { escapeHtml } from "../../security/validation";

/**
 * Converts sanitized multi-line plain text into clean, safe HTML paragraphs.
 */
function formatBodyParagraphsHtml(bodyText) {
  const paragraphs = String(bodyText || "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return "";
  }

  return paragraphs
    .map((block) => {
      const escapedWithBreaks = escapeHtml(block).replace(/\n/g, "<br />");
      return `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${BRAND_COLORS.text};">${escapedWithBreaks}</p>`;
    })
    .join("");
}

/**
 * Builds a clean, lightweight, accessible customer update email (HTML + plain text).
 *
 * Intentionally avoids heavy marketing-newsletter signals that trigger Gmail's Promotions tab
 * (no dark promo hero banner, no "Explore Storefront" CTA button, no multi-link footer,
 * and no promotional/unsubscribe buzzwords) while keeping full email-best-practices
 * accessibility (`lang`/`dir` on both `<html>` and `<body>` child, `<title>`, WCAG AA >= 4.5:1
 * contrast, `role="presentation"` layout table, and plain-text fallback).
 */
export function buildAnnouncementEmail({ subject, body, recipientName = "" }) {
  const cleanName = String(recipientName || "").trim() || "Valued Customer";
  const cleanSubject = String(subject || "").trim();
  const cleanBody = String(body || "").trim();

  const html = `<!DOCTYPE html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(cleanSubject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BRAND_COLORS.text};-webkit-font-smoothing:antialiased;">
    <div lang="en" dir="ltr" style="background-color:#FFFFFF;padding:24px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;margin:0 auto;border-top:3px solid ${BRAND_COLORS.orange};">
        <tr>
          <td style="padding:20px 4px 16px 4px;">
            <p style="margin:0 0 18px 0;font-size:15px;line-height:1.65;color:${BRAND_COLORS.text};">
              Hi ${escapeHtml(cleanName)},
            </p>

            ${formatBodyParagraphsHtml(cleanBody)}

            <p style="margin:22px 0 6px 0;font-size:15px;line-height:1.6;color:${BRAND_COLORS.text};">
              Best regards,<br />
              <strong style="color:${BRAND_COLORS.dark};">${escapeHtml(BUSINESS_INFO.name)}</strong>
            </p>
            <p style="margin:0;font-size:13px;line-height:1.6;color:${BRAND_COLORS.muted};">
              WhatsApp / Phone: ${escapeHtml(BUSINESS_INFO.phone)} &middot; Email: ${escapeHtml(BUSINESS_INFO.supportEmail)}
            </p>
            <p style="margin:14px 0 0 0;padding-top:12px;border-top:1px solid ${BRAND_COLORS.border};font-size:12px;line-height:1.5;color:${BRAND_COLORS.muted};">
              Sent to ${escapeHtml(BUSINESS_INFO.name)} customers. Reply directly to this email if you have any questions or prefer not to receive future updates.
            </p>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>`;

  const text = [
    `Hi ${cleanName},`,
    ``,
    cleanBody,
    ``,
    `Best regards,`,
    `${BUSINESS_INFO.name}`,
    `WhatsApp / Phone: ${BUSINESS_INFO.phone} | Email: ${BUSINESS_INFO.supportEmail}`,
    ``,
    `Sent to ${BUSINESS_INFO.name} customers. Reply directly to this email if you have any questions or prefer not to receive future updates.`,
  ].join("\n");

  return {
    subject: cleanSubject,
    html,
    text,
  };
}
