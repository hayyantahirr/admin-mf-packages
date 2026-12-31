import { BRAND_COLORS, BUSINESS_INFO } from "../config";
import { escapeHtml } from "../../security/validation";

/**
 * Shared accessible HTML email wrapper following email-best-practices:
 * - lang="en" dir="ltr" on both <html> and direct child of <body>
 * - Specific <title> tag per email
 * - Hidden pre-header text (< 90 chars) for inbox previews
 * - role="presentation" on all layout tables
 * - Single-column mobile-first responsive container (max-width 620px)
 * - WCAG AA (>= 4.5:1) color contrast & descriptive link text
 */
export function renderEmailLayout({
  title,
  preheader = "",
  badgeText = "",
  badgeBg = BRAND_COLORS.orange,
  heading,
  subheading = "",
  bodyHtml,
  footerNote = "",
}) {
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader);
  const safeBadge = escapeHtml(badgeText);
  const safeHeading = escapeHtml(heading);
  const safeSubheading = escapeHtml(subheading);
  const safeFooterNote = escapeHtml(footerNote);
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${BRAND_COLORS.outerBg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${BRAND_COLORS.text};-webkit-font-smoothing:antialiased;">
    <div lang="en" dir="ltr" style="background-color:${BRAND_COLORS.outerBg};padding:24px 12px;">
      ${
        safePreheader
          ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${BRAND_COLORS.outerBg};">${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
          : ""
      }
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:620px;margin:0 auto;background-color:${BRAND_COLORS.surfaceBg};border-radius:16px;overflow:hidden;border:1px solid ${BRAND_COLORS.border};">
        <!-- Brand Header -->
        <tr>
          <td style="background-color:${BRAND_COLORS.dark};padding:28px 32px;border-bottom:4px solid ${BRAND_COLORS.orange};">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
              <tr>
                <td>
                  <p style="margin:0;font-size:20px;font-weight:800;letter-spacing:0.04em;color:#FFFFFF;text-transform:uppercase;">
                    ${escapeHtml(BUSINESS_INFO.name)}
                  </p>
                  <p style="margin:4px 0 0 0;font-size:12px;color:#D4D4D8;letter-spacing:0.04em;">
                    ${escapeHtml(BUSINESS_INFO.tagline)}
                  </p>
                </td>
                ${
                  safeBadge
                    ? `<td align="right" valign="middle" style="padding-left:12px;">
                        <span style="display:inline-block;background-color:${badgeBg};color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">
                          ${safeBadge}
                        </span>
                      </td>`
                    : ""
                }
              </tr>
            </table>
          </td>
        </tr>

        <!-- Title Banner -->
        <tr>
          <td style="padding:28px 32px 12px 32px;">
            <h1 style="margin:0;font-size:24px;line-height:1.3;font-weight:800;color:${BRAND_COLORS.dark};">
              ${safeHeading}
            </h1>
            ${
              safeSubheading
                ? `<p style="margin:10px 0 0 0;font-size:15px;line-height:1.6;color:${BRAND_COLORS.muted};">${safeSubheading}</p>`
                : ""
            }
          </td>
        </tr>

        <!-- Main Body -->
        <tr>
          <td style="padding:12px 32px 28px 32px;font-size:15px;line-height:1.6;color:${BRAND_COLORS.text};">
            ${bodyHtml}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background-color:${BRAND_COLORS.subtleBg};padding:22px 32px;border-top:1px solid ${BRAND_COLORS.border};font-size:13px;line-height:1.6;color:${BRAND_COLORS.muted};">
            ${
              safeFooterNote
                ? `<p style="margin:0 0 12px 0;color:${BRAND_COLORS.muted};">${safeFooterNote}</p>`
                : ""
            }
            <p style="margin:0 0 8px 0;">
              <a href="${BUSINESS_INFO.websiteUrl}" style="color:${BRAND_COLORS.orangeText};font-weight:600;text-decoration:underline;">Visit MF Packages website</a>
              &nbsp;&middot;&nbsp;
              <a href="${BUSINESS_INFO.whatsappUrl}" style="color:${BRAND_COLORS.orangeText};font-weight:600;text-decoration:underline;">Chat with us on WhatsApp (${escapeHtml(BUSINESS_INFO.phone)})</a>
              &nbsp;&middot;&nbsp;
              <a href="mailto:${escapeHtml(BUSINESS_INFO.supportEmail)}" style="color:${BRAND_COLORS.orangeText};font-weight:600;text-decoration:underline;">Email MF Packages support</a>
            </p>
            <p style="margin:0;font-size:12px;color:#52525B;">
              &copy; ${year} ${escapeHtml(BUSINESS_INFO.name)}. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>`;
}

/**
 * Helper to render a high-contrast primary CTA button (min 44px tap target).
 */
export function renderPrimaryButton(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
    <tr>
      <td style="border-radius:10px;background-color:${BRAND_COLORS.dark};">
        <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 24px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;
}
