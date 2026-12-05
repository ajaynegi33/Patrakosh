import type { ClipboardEvent, FormEvent } from "react";

export type WhatsAppLanguage = "hinglish" | "english" | "hindi";

export const INDIAN_MOTOR_INSURERS = [
  "HDFC ERGO",
  "ICICI Lombard",
  "Bajaj Allianz",
  "Tata AIG",
  "Go Digit",
  "New India Assurance",
  "SBI General",
  "Reliance General",
  "Cholamandalam MS",
  "Shriram General",
  "National Insurance",
  "Oriental Insurance",
  "United India Insurance",
  "Kotak General",
] as const;

const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const indianDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const istIsoDateFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Kolkata",
});

/**
 * Returns today's calendar date in IST (Asia/Kolkata) formatted as YYYY-MM-DD.
 * Avoids the UTC midnight mismatch between 12:00 AM and 5:29 AM IST.
 */
export function getTodayISTISO(): string {
  return istIsoDateFormatter.format(new Date());
}

/**
 * Formats INR using authentic Indian lakh/crore grouping (e.g. ₹12,48,590).
 */
export function formatINR(amount: number, showDecimals = false): string {
  if (!Number.isFinite(amount)) {
    return "₹0";
  }
  return showDecimals ? inrDecimalFormatter.format(amount) : inrWholeFormatter.format(amount);
}

/**
 * Formats large INR summary totals in Indian compact notation (₹18.75 Cr, ₹42.6 L)
 * so KPI cards never silently clip trailing digits at 1-lakh scale.
 * Values below ₹1,00,000 render as exact whole rupees.
 */
export function formatINRCompact(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "₹0";
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_00_00_000) {
    const crores = abs / 1_00_00_000;
    const formatted = crores >= 100 ? crores.toFixed(1) : crores.toFixed(2);
    return `${sign}₹${formatted.replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")} Cr`;
  }
  if (abs >= 1_00_000) {
    const lakhs = abs / 1_00_000;
    const formatted = lakhs >= 100 ? lakhs.toFixed(1) : lakhs.toFixed(2);
    return `${sign}₹${formatted.replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")} L`;
  }
  return formatINR(amount);
}

/**
 * Formats large integer counts compactly in Indian units (1.0L, 24.9K) for narrow mobile pill badges.
 */
export function formatCompactCount(count: number): string {
  if (!Number.isFinite(count)) {
    return "0";
  }
  const abs = Math.abs(count);
  const sign = count < 0 ? "-" : "";
  if (abs >= 1_00_00_000) {
    return `${sign}${(abs / 1_00_00_000).toFixed(1).replace(/\.0$/, "")}Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}${(abs / 1_00_000).toFixed(1).replace(/\.0$/, "")}L`;
  }
  if (abs >= 10_000) {
    return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return new Intl.NumberFormat("en-IN").format(count);
}

/**
 * Formats an ISO YYYY-MM-DD date string as "05 Dec 2026".
 */
export function formatIndianDate(isoDate?: string | null): string {
  if (!isoDate) {
    return "—";
  }
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return isoDate;
  }
  return indianDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Formats normalized Indian RC numbers ("MH12AB1234" -> "MH 12 AB 1234") for instant scannability.
 */
export function formatVehiclePlate(registrationNumber: string, isUnregisteredNew = false): string {
  if (isUnregisteredNew || registrationNumber === "NEW") {
    return "NEW · UNREG";
  }
  const clean = registrationNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = /^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{1,4})$/.exec(clean);
  if (match) {
    return `${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
  }
  return clean || "—";
}

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? `1 ${singular}` : `${new Intl.NumberFormat("en-IN").format(count)} ${plural}`;
}

export interface WhatsAppReminderParams {
  mobileNumber: string;
  whatsappNumber?: string | null;
  clientFullName: string;
  registrationNumber: string;
  isUnregisteredNew?: boolean;
  makeAndModel: string;
  policyExpiryDate: string;
  insurerName: string;
  policyType?: string;
  language?: WhatsAppLanguage;
}

export function buildWhatsAppReminderText(params: WhatsAppReminderParams): string {
  const plate = formatVehiclePlate(params.registrationNumber, params.isUnregisteredNew);
  const formattedDate = formatIndianDate(params.policyExpiryDate);
  const name = params.clientFullName.trim() || "Sir/Madam";
  const lang = params.language ?? "hinglish";
  const pt = (params.policyType ?? "").toUpperCase();

  if (lang === "english") {
    const coverLabel =
      pt === "SAOD"
        ? "Own Damage (OD) insurance"
        : pt === "TP_ONLY"
          ? "Third-Party (TP) insurance"
          : "motor insurance";
    return `Hello ${name}, your ${params.makeAndModel} (${plate}) ${coverLabel} with ${params.insurerName} expires on ${formattedDate}. Please reply here for your renewal quote.`;
  }
  if (lang === "hindi") {
    const coverLabel =
      pt === "SAOD"
        ? "ओन डैमेज (OD) बीमा"
        : pt === "TP_ONLY"
          ? "थर्ड-पार्टी (TP) बीमा"
          : "मोटर बीमा";
    return `नमस्ते ${name} जी, आपकी ${params.makeAndModel} (${plate}) का ${params.insurerName} ${coverLabel} ${formattedDate} को समाप्त हो रहा है। रिन्यूअल कोट के लिए कृपया यहाँ उत्तर दें।`;
  }
  const coverLabel =
    pt === "SAOD"
      ? "Own Damage (OD) insurance"
      : pt === "TP_ONLY"
        ? "Third-Party (TP) insurance"
        : "insurance";
  return `Namaste ${name} ji, aapki ${params.makeAndModel} (${plate}) ka ${params.insurerName} ${coverLabel} ${formattedDate} ko expire ho raha hai. Renewal quote ke liye yahan reply kijiye.`;
}

/**
 * Builds a ₹0 official WhatsApp Click-to-Chat link targeting the client's +91 number.
 */
export function buildWhatsAppRenewalURL(params: WhatsAppReminderParams): string {
  const rawPhone = (params.whatsappNumber?.trim() || params.mobileNumber).replace(/[^0-9]/g, "");
  const phone10 = rawPhone.length === 12 && rawPhone.startsWith("91") ? rawPhone.slice(2) : rawPhone;
  const text = buildWhatsAppReminderText(params);
  return `https://wa.me/91${phone10}?text=${encodeURIComponent(text)}`;
}

export function formatCategoryLabel(category: string): string {
  switch (category) {
    case "2W":
      return "2-Wheeler";
    case "4W_PRIVATE":
      return "Private Car";
    case "GCV":
      return "Commercial GCV";
    case "PCV":
      return "Passenger PCV";
    case "MISC_D":
      return "Misc-D";
    default:
      return category;
  }
}

export function formatPolicyTypeLabel(policyType: string): string {
  switch (policyType) {
    case "COMPREHENSIVE":
      return "Comprehensive";
    case "SAOD":
      return "Standalone OD";
    case "TP_ONLY":
      return "Third-Party";
    default:
      return policyType;
  }
}

/**
 * Strips non-digits and optional Indian +91 / leading 0 prefix, capping cleanly at 10 digits.
 */
export function normalizeIndianMobileDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Reusable React input props enforcing strict 10-digit Indian mobile input while
 * cleanly accepting pasted "+91 98765 43210" / "09876543210" formats.
 */
export const INDIAN_MOBILE_INPUT_PROPS = {
  type: "tel" as const,
  inputMode: "numeric" as const,
  pattern: "[6-9][0-9]{9}",
  maxLength: 10,
  autoComplete: "tel-national",
  onInput: (event: FormEvent<HTMLInputElement>) => {
    const el = event.currentTarget;
    const cleaned = el.value.replace(/\D/g, "").slice(0, 10);
    if (el.value !== cleaned) {
      el.value = cleaned;
    }
  },
  onPaste: (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text");
    const el = event.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const merged = `${el.value.slice(0, start)}${pasted}${el.value.slice(end)}`;
    el.value = normalizeIndianMobileDigits(merged);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  },
};
