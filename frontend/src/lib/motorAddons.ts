import type { FuelType, PolicyType, VehicleCategory } from "./patrakoshApi";

export const MAX_POLICY_ADDONS = 20;
export const MAX_POLICY_ADDON_LENGTH = 60;

export const CORE_MOTOR_ADDONS = [
  "Zero Dep",
  "Engine Protect",
  "RSA",
  "Return to Invoice (RTI)",
  "Consumables",
  "Key Cover",
  "Tyre & Rim Protect",
  "NCB Protect",
  "CPA Cover",
  "Loss of Personal Belongings",
] as const;

export const EV_MOTOR_ADDONS = [
  "Battery & Charger Protect",
  "EV Motor & Cable Cover",
] as const;

export const COMMERCIAL_MOTOR_ADDONS = [
  "IMT-23",
  "Paid Driver Cover",
  "Cleaner / Conductor Cover",
  "Passenger Cover (LL)",
  "Towing Charges",
] as const;

export const TP_ONLY_ADDONS = [
  "CPA Cover",
  "Paid Driver Cover",
  "Unnamed Passenger Cover",
  "CNG / LPG Kit TP",
] as const;

export const EXTENDED_INDIAN_ADDONS = [
  "Daily Allowance",
  "EMI Protector",
  "Hydrostatic Lock",
  "Windshield / Glass Cover",
  "Outstation Emergency Cover",
  "Hospital Cash",
  "Depreciation Waiver",
  "Bi-Fuel / CNG Kit Cover",
  "Geographical Extension",
  "Personal Accident (Pillion)",
  "Emergency Transport & Hotel",
  "Rim Damage Cover",
  "Repair of Glass, Fiber & Plastic",
  "Loss of Driving License / RC",
  "Pay As You Drive (PAYD)",
] as const;

const OD_ONLY_ADDON_KEYS = new Set<string>([
  "zero dep",
  "zero depreciation",
  "depreciation waiver",
  "engine protect",
  "rsa",
  "roadside assistance",
  "rti",
  "return to invoice",
  "return to invoice (rti)",
  "consumables",
  "key cover",
  "key replacement",
  "tyre & rim protect",
  "tyre protect",
  "rim damage cover",
  "ncb protect",
  "loss of personal belongings",
  "imt-23",
  "imt 23",
  "battery & charger protect",
  "ev motor & cable cover",
  "daily allowance",
  "emi protector",
  "hydrostatic lock",
  "windshield / glass cover",
  "outstation emergency cover",
  "emergency transport & hotel",
  "repair of glass, fiber & plastic",
  "pay as you drive (payd)",
  "towing charges",
]);

/**
 * Strips Own-Damage-only add-ons when switching a policy to Third-Party Only (TP_ONLY),
 * preserving TP-valid riders (CPA Cover, Paid Driver, Unnamed Passenger, CNG/LPG Kit TP, etc.).
 */
export function stripOdOnlyAddons(addons: readonly string[]): {
  next: string[];
  removed: string[];
} {
  const next: string[] = [];
  const removed: string[] = [];
  for (const tag of addons) {
    const key = tag.trim().toLowerCase();
    if (!key) continue;
    if (OD_ONLY_ADDON_KEYS.has(key)) {
      removed.push(tag);
    } else {
      next.push(tag);
    }
  }
  return { next, removed };
}

export function hasAddonCaseInsensitive(list: readonly string[], tag: string): boolean {
  const key = tag.trim().toLowerCase();
  if (!key) return false;
  return list.some((item) => item.trim().toLowerCase() === key);
}

export function toggleAddonCaseInsensitive(
  current: readonly string[],
  tag: string,
  maxAddons = MAX_POLICY_ADDONS,
): { next: string[]; limitReached: boolean } {
  const trimmed = tag.trim();
  if (!trimmed) return { next: [...current], limitReached: false };

  const key = trimmed.toLowerCase();
  const exists = current.some((item) => item.trim().toLowerCase() === key);
  if (exists) {
    return {
      next: current.filter((item) => item.trim().toLowerCase() !== key),
      limitReached: false,
    };
  }
  if (current.length >= maxAddons) {
    return { next: [...current], limitReached: true };
  }
  return { next: [...current, trimmed], limitReached: false };
}

export interface AddCustomAddonsResult {
  next: string[];
  added: string[];
  duplicates: string[];
  tooLong: string[];
  limitReached: boolean;
}

/**
 * Adds one or more comma-separated custom add-on labels into `current`,
 * matching canonical casing from known suggestions when available, deduplicating
 * case-insensitively, and enforcing length & count caps.
 */
export function addCustomAddons(
  current: readonly string[],
  rawInput: string,
  knownPool: readonly string[] = [],
  maxAddons = MAX_POLICY_ADDONS,
  maxLength = MAX_POLICY_ADDON_LENGTH,
): AddCustomAddonsResult {
  const parts = rawInput
    .split(",")
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  const next = [...current];
  const added: string[] = [];
  const duplicates: string[] = [];
  const tooLong: string[] = [];
  let limitReached = false;

  for (const part of parts) {
    if (Array.from(part).length > maxLength) {
      tooLong.push(part);
      continue;
    }

    const key = part.toLowerCase();
    const canonical = knownPool.find((k) => k.trim().toLowerCase() === key) ?? part;

    if (next.some((item) => item.trim().toLowerCase() === key)) {
      duplicates.push(canonical);
      continue;
    }

    if (next.length >= maxAddons) {
      limitReached = true;
      continue;
    }

    next.push(canonical);
    added.push(canonical);
  }

  return { next, added, duplicates, tooLong, limitReached };
}

export interface VisibleAddonChips {
  presetChips: string[];
  insurerSavedChips: string[];
  customSelectedChips: string[];
  autocompletePool: string[];
}

export function buildVisibleAddonChips(params: {
  policyType: PolicyType;
  vehicleCategory?: VehicleCategory | null;
  fuelType?: FuelType | null;
  selectedAddons: readonly string[];
  insurerAddons?: readonly string[];
  agencyAddons?: readonly string[];
}): VisibleAddonChips {
  const {
    policyType,
    vehicleCategory,
    fuelType,
    selectedAddons,
    insurerAddons = [],
    agencyAddons = [],
  } = params;

  const isTpOnly = policyType === "TP_ONLY";
  const isCommercial =
    vehicleCategory === "GCV" || vehicleCategory === "PCV" || vehicleCategory === "MISC_D";
  const isEv = fuelType === "EV" || fuelType === "HYBRID";

  const presetChips: string[] = [];
  const pushUnique = (target: string[], item: string, seen: Set<string>) => {
    const trimmed = item.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    target.push(trimmed);
  };

  const presetSeen = new Set<string>();
  if (isTpOnly) {
    for (const tag of TP_ONLY_ADDONS) pushUnique(presetChips, tag, presetSeen);
  } else {
    for (const tag of CORE_MOTOR_ADDONS) pushUnique(presetChips, tag, presetSeen);
    if (isEv) {
      for (const tag of EV_MOTOR_ADDONS) pushUnique(presetChips, tag, presetSeen);
    }
    if (isCommercial) {
      for (const tag of COMMERCIAL_MOTOR_ADDONS) pushUnique(presetChips, tag, presetSeen);
    }
  }

  // Insurer-learned add-ons that aren't already in the visible preset list
  const insurerSavedChips: string[] = [];
  const visibleSeen = new Set<string>(presetSeen);
  for (const tag of insurerAddons) {
    pushUnique(insurerSavedChips, tag, visibleSeen);
  }

  // Any selected custom/copied add-ons not already shown in presets or insurer-learned rows
  const customSelectedChips: string[] = [];
  for (const tag of selectedAddons) {
    pushUnique(customSelectedChips, tag, visibleSeen);
  }

  // Autocomplete pool merges insurer history, agency history, all curated presets, and extended Indian add-ons
  const autocompletePool: string[] = [];
  const poolSeen = new Set<string>();
  for (const tag of [
    ...insurerAddons,
    ...agencyAddons,
    ...CORE_MOTOR_ADDONS,
    ...EV_MOTOR_ADDONS,
    ...COMMERCIAL_MOTOR_ADDONS,
    ...TP_ONLY_ADDONS,
    ...EXTENDED_INDIAN_ADDONS,
  ]) {
    pushUnique(autocompletePool, tag, poolSeen);
  }

  return {
    presetChips,
    insurerSavedChips,
    customSelectedChips,
    autocompletePool,
  };
}
