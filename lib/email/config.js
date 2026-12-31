/**
 * Centralized email configuration for MF Packages Admin Portal.
 * Mirrors mf-packages storefront conventions; all defaults can be overridden via env vars.
 */

export const DEFAULT_ADMIN_EMAILS = [
  "muneebtahir50@gmail.com",
  "hayyantahirr@gmail.com",
];

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.STOREFRONT_URL ||
  "https://mfpackages.com"
).replace(/\/+$/, "");

export const BUSINESS_INFO = {
  name: "MF Packages",
  tagline: "Flexible Packaging & Custom Pouches",
  phone: "+92 332 2464729",
  whatsappNumber: "923322464729",
  whatsappUrl: "https://wa.me/923322464729",
  supportEmail: "mfpackages0@gmail.com",
  websiteUrl: SITE_URL,
  bankAccounts: [
    {
      bank: "Bank Alfalah",
      accountTitle: "MF Corporation",
      accountNumber: "09811007533647",
    },
    {
      bank: "Meezan Bank",
      accountTitle: "MF Corporation",
      accountNumber: "99420105704120",
    },
  ],
};

/**
 * Brand colors calibrated for >= 4.5:1 WCAG AA contrast in email clients.
 */
export const BRAND_COLORS = {
  dark: "#281E2A",
  orange: "#E93E24",
  orangeText: "#B92B15", // 6.1:1 contrast on #FFFFFF
  successText: "#047857", // 5.4:1 contrast on #FFFFFF / #ECFDF5
  successBg: "#ECFDF5",
  successBorder: "#A7F3D0",
  warningText: "#92400E",
  warningBg: "#FFFBEB",
  warningBorder: "#FDE68A",
  text: "#1A1A1B",
  muted: "#52525B",
  outerBg: "#F4F4F7",
  surfaceBg: "#FFFFFF",
  subtleBg: "#F9FAFB",
  border: "#E5E7EB",
};

const SIMPLE_EMAIL_RE =
  /^[^\s@<>()[\]\\,;:\s"]+@(?:[^\s@<>()[\]\\,;:\s".]+\.)+[^\s@<>()[\]\\,;:\s".]{2,}$/;

/**
 * Returns the list of admin recipients.
 * Supports ADMIN_EMAILS="email1@example.com,email2@example.com".
 */
export function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS;
  if (!raw || !raw.trim()) {
    return [...DEFAULT_ADMIN_EMAILS];
  }

  const parsed = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => SIMPLE_EMAIL_RE.test(entry));

  return parsed.length > 0 ? parsed : [...DEFAULT_ADMIN_EMAILS];
}

/**
 * Sender address verified in Resend.
 * Example: "MF Packages <orders@mfpackages.com>"
 */
export function getFromAddress() {
  return (
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "MF Packages <orders@mfpackages.com>"
  );
}

/**
 * Default Reply-To inbox for customer-facing transactional emails.
 * Avoids noreply@ per email deliverability best practices.
 */
export function getSupportReplyTo() {
  return process.env.EMAIL_REPLY_TO?.trim() || BUSINESS_INFO.supportEmail;
}
