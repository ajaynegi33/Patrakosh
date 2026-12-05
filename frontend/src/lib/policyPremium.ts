import type { PolicyType } from "./patrakoshApi";

const DEFAULT_GST_RATE = 0.18;
const GCV_TP_GST_RATE = 0.12;

export function roundPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

export interface PolicyPremiumCalculation {
  od: number;
  tp: number;
  net: number;
  autoGst18: number;
  gst: number;
  gross: number;
  isCustomGst: boolean;
  effectiveGstPercent: number;
  gcvRecommendedGst: number;
}

/**
 * Single source of truth for Indian motor insurance Net + GST = Gross calculation across
 * New Policy, Edit Policy, and 1-Click Renew forms.
 */
export function calculatePolicyPremium(params: {
  policyType: PolicyType;
  odInput: string;
  tpInput: string;
  gstOverrideInput: string;
}): PolicyPremiumCalculation {
  const isTpOnly = params.policyType === "TP_ONLY";
  const isSaod = params.policyType === "SAOD";

  const rawOd = Number.parseFloat(params.odInput);
  const rawTp = Number.parseFloat(params.tpInput);

  const od = isTpOnly ? 0 : roundPaise(Math.max(0, Number.isFinite(rawOd) ? rawOd : 0));
  const tp = isSaod ? 0 : roundPaise(Math.max(0, Number.isFinite(rawTp) ? rawTp : 0));
  const net = roundPaise(od + tp);
  const autoGst18 = roundPaise(net * DEFAULT_GST_RATE);
  const gcvRecommendedGst = roundPaise(od * DEFAULT_GST_RATE + tp * GCV_TP_GST_RATE);

  const isCustomGst = params.gstOverrideInput.trim() !== "";
  const rawGst = Number.parseFloat(params.gstOverrideInput);
  const gst = isCustomGst
    ? roundPaise(Math.max(0, Number.isFinite(rawGst) ? rawGst : 0))
    : autoGst18;
  const gross = roundPaise(net + gst);
  const effectiveGstPercent = net > 0 ? Math.round((gst / net) * 1000) / 10 : 0;

  return {
    od,
    tp,
    net,
    autoGst18,
    gst,
    gross,
    isCustomGst,
    effectiveGstPercent,
    gcvRecommendedGst,
  };
}

export interface PolicyPremiumValidation {
  valid: boolean;
  error?: string;
  missingField?: "od" | "tp" | "gst";
  warning?: string;
}

/**
 * Enforces compulsory policy-type-consistent premium amounts (> ₹0) matching backend rules.
 */
export function validatePolicyPremiumForm(
  policyType: PolicyType,
  calc: Pick<PolicyPremiumCalculation, "od" | "tp" | "net" | "gst" | "gross" | "isCustomGst" | "effectiveGstPercent">,
): PolicyPremiumValidation {
  if (policyType === "SAOD") {
    if (calc.od <= 0) {
      return {
        valid: false,
        missingField: "od",
        error: "Enter Own Damage (OD) premium greater than ₹0.",
      };
    }
  } else if (policyType === "TP_ONLY") {
    if (calc.tp <= 0) {
      return {
        valid: false,
        missingField: "tp",
        error: "Enter Third-Party (TP) premium greater than ₹0.",
      };
    }
  } else {
    if (calc.od <= 0 && calc.tp <= 0) {
      return {
        valid: false,
        missingField: "od",
        error: "Enter Own Damage (OD) and Third-Party (TP) premiums greater than ₹0.",
      };
    }
    if (calc.od <= 0) {
      return {
        valid: false,
        missingField: "od",
        error: "Enter Own Damage (OD) premium greater than ₹0 for a Comprehensive policy.",
      };
    }
    if (calc.tp <= 0) {
      return {
        valid: false,
        missingField: "tp",
        error: "Enter Third-Party (TP) premium greater than ₹0 for a Comprehensive policy.",
      };
    }
  }

  if (calc.gst > calc.net) {
    return {
      valid: false,
      missingField: "gst",
      error: "GST amount cannot exceed the Net premium.",
    };
  }

  if (calc.gross <= 0) {
    return {
      valid: false,
      missingField: policyType === "TP_ONLY" ? "tp" : "od",
      error: "Total Gross premium must be greater than ₹0.",
    };
  }

  let warning: string | undefined;
  if (calc.isCustomGst && calc.effectiveGstPercent > 28) {
    warning = `Custom GST is ${calc.effectiveGstPercent}% of Net — double-check the GST figure.`;
  }

  return { valid: true, warning };
}
