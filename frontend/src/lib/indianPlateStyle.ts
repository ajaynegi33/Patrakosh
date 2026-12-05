import type { FuelType, VehicleCategory } from "./patrakoshApi";

export type IndianPlateVariant =
  | "PRIVATE"
  | "PRIVATE_EV"
  | "COMMERCIAL"
  | "COMMERCIAL_EV"
  | "TEMP_NEW";

export interface IndianPlateStyle {
  variant: IndianPlateVariant;
  /** Short MoRTH CMVR Rule 50 tooltip description */
  title: string;
  /** Left strip label ("IND" for HSRP permanent, "TR" for temporary/new) */
  stripLabel: "IND" | "TR";
  /** Tailwind classes for the plate outer frame + background + text */
  plateClassName: string;
  /** Tailwind classes for the left HSRP blue strip or TR strip */
  stripClassName: string;
  /** Tailwind classes for the tiny Ashoka Chakra hologram dot inside the HSRP strip */
  chakraDotClassName: string;
}

const COMMERCIAL_CATEGORIES = new Set<VehicleCategory>(["GCV", "PCV", "MISC_D"]);

/**
 * Resolves authentic Indian MoRTH / CMVR Rule 50 HSRP number plate colors:
 * - Temporary / Unregistered New: Yellow plate with Red lettering
 * - Private EV (2W / 4W_PRIVATE + EV): Green plate with White lettering
 * - Commercial EV (GCV / PCV / MISC_D + EV): Green plate with Yellow lettering
 * - Commercial Non-EV (GCV / PCV / MISC_D): Yellow plate with Black lettering
 * - Private Non-EV (2W / 4W_PRIVATE): White plate with Black lettering
 */
export function resolveIndianPlateStyle(params: {
  category: VehicleCategory;
  fuelType?: FuelType | null;
  isUnregisteredNew?: boolean;
  registrationNumber?: string;
}): IndianPlateStyle {
  const cleanReg = (params.registrationNumber ?? "").trim().toUpperCase();
  if (params.isUnregisteredNew || cleanReg === "NEW") {
    return {
      variant: "TEMP_NEW",
      title: "Temporary / Unregistered Vehicle Plate (CMVR Rule 50: Red on Yellow)",
      stripLabel: "TR",
      plateClassName: "border-[#b91c1c]/80 bg-[#fde047] text-[#b91c1c]",
      stripClassName: "border-r border-[#b91c1c]/35 bg-[#fef08a] text-[#b91c1c]",
      chakraDotClassName: "bg-[#dc2626]",
    };
  }

  const isCommercial = COMMERCIAL_CATEGORIES.has(params.category);
  const isEV = params.fuelType === "EV";

  if (isEV && isCommercial) {
    return {
      variant: "COMMERCIAL_EV",
      title: "Commercial EV HSRP Plate (CMVR Rule 50: Yellow on Green)",
      stripLabel: "IND",
      plateClassName: "border-[#14532d] bg-[#15803d] text-[#fde047]",
      stripClassName: "border-r border-[#14532d]/60 bg-[#1d4ed8] text-white",
      chakraDotClassName: "bg-sky-200",
    };
  }

  if (isEV) {
    return {
      variant: "PRIVATE_EV",
      title: "Private EV HSRP Plate (CMVR Rule 50: White on Green)",
      stripLabel: "IND",
      plateClassName: "border-[#14532d] bg-[#15803d] text-white",
      stripClassName: "border-r border-[#14532d]/60 bg-[#1d4ed8] text-white",
      chakraDotClassName: "bg-sky-200",
    };
  }

  if (isCommercial) {
    return {
      variant: "COMMERCIAL",
      title: "Commercial Transport HSRP Plate (CMVR Rule 50: Black on Yellow)",
      stripLabel: "IND",
      plateClassName: "border-zinc-900/80 bg-[#facc15] text-zinc-950",
      stripClassName: "border-r border-zinc-900/35 bg-[#1d4ed8] text-white",
      chakraDotClassName: "bg-sky-200",
    };
  }

  return {
    variant: "PRIVATE",
    title: "Private Vehicle HSRP Plate (CMVR Rule 50: Black on White)",
    stripLabel: "IND",
    plateClassName: "border-zinc-800/85 bg-white text-zinc-900",
    stripClassName: "border-r border-zinc-800/20 bg-[#1d4ed8] text-white",
    chakraDotClassName: "bg-sky-200",
  };
}
