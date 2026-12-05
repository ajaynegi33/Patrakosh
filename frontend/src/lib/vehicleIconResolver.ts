import type { FuelType, VehicleCategory, VehicleSubtype } from "./patrakoshApi";

export type VehicleIconSlug =
  | "vehicle-scooter-activa"
  | "vehicle-ev-scooter"
  | "vehicle-bike-duke390"
  | "vehicle-car-fortuner"
  | "vehicle-truck-tata"
  | "vehicle-auto-pcv"
  | "vehicle-bus-pcv"
  | "vehicle-taxi-pcv"
  | "vehicle-tractor-miscd"
  | "vehicle-jcb-miscd";

export const ALL_VEHICLE_ICON_SLUGS: readonly VehicleIconSlug[] = [
  "vehicle-scooter-activa",
  "vehicle-ev-scooter",
  "vehicle-bike-duke390",
  "vehicle-car-fortuner",
  "vehicle-truck-tata",
  "vehicle-auto-pcv",
  "vehicle-bus-pcv",
  "vehicle-taxi-pcv",
  "vehicle-tractor-miscd",
  "vehicle-jcb-miscd",
];

export interface SubtypeOption {
  value: Exclude<VehicleSubtype, "">;
  label: string;
}

export const SUBTYPE_OPTIONS_BY_CATEGORY: Partial<Record<VehicleCategory, readonly SubtypeOption[]>> = {
  "2W": [
    { value: "BIKE", label: "Motorcycle (Bike)" },
    { value: "SCOOTER", label: "Scooter / Scooty" },
  ],
  PCV: [
    { value: "TAXI", label: "Taxi / Cab" },
    { value: "AUTO", label: "Auto-Rickshaw" },
    { value: "BUS", label: "Bus / Traveller" },
  ],
  MISC_D: [
    { value: "TRACTOR", label: "Tractor" },
    { value: "JCB", label: "JCB / Earthmover" },
  ],
};

// Keyword heuristic ceiling: used only as smart default in forms and fallback for legacy rows
// without an explicit vehicleSubtype column value.
const EV_SCOOTER_BRAND_PATTERN =
  /\b(ola|s1|ather|iqube|chetak|vida|ampere|simple\s*one|river\s*indie|okinawa|bounce|komaki)\b/i;

const EV_MOTORCYCLE_PATTERN =
  /\b(revolt|rv400|ultraviolette|f77|tork|kratos|oben|rorr|matter\s*aera|kabira|hop\s*oxo)\b/i;

const SCOOTER_PATTERN =
  /\b(activa|jupiter|access|ntorq|dio|destini|fascino|ray|rayzr|pleasure|maestro|burgman|vespa|chetak|ola|s1|ather|iqube|vida|aerox|aprilia|scooter|scooty|pept|pep|wego|aviator|grazia|xoom)\b/i;

const AUTO_PATTERN =
  /\b(auto|rickshaw|e-?rickshaw|ape|piaggio|tuk|3w|three[\s-]*wheeler|bajaj\s+re|maxima|atul)\b/i;

const BUS_PATTERN =
  /\b(bus|traveller|traveler|coach|volvo|starbus|minibus|school|skyline|urbania)\b/i;

const JCB_PATTERN =
  /\b(jcb|excavator|backhoe|loader|crane|dozer|bulldozer|earthmover|hitachi|poclain|bobcat|roller|grader|forklift)\b/i;

/**
 * Infers the best default vehicleSubtype from category, make/model, and fuel type.
 * Returns "" for categories without subtypes (4W_PRIVATE, GCV).
 */
export function inferVehicleSubtype(
  category: VehicleCategory,
  makeAndModel?: string | null,
  fuelType?: FuelType | null,
): VehicleSubtype {
  const model = makeAndModel?.trim() ?? "";

  switch (category) {
    case "2W": {
      if (EV_MOTORCYCLE_PATTERN.test(model)) return "BIKE";
      if (SCOOTER_PATTERN.test(model) || EV_SCOOTER_BRAND_PATTERN.test(model)) return "SCOOTER";
      if (fuelType === "EV") return "SCOOTER";
      return "BIKE";
    }
    case "PCV": {
      if (AUTO_PATTERN.test(model)) return "AUTO";
      if (BUS_PATTERN.test(model)) return "BUS";
      return "TAXI";
    }
    case "MISC_D":
      return JCB_PATTERN.test(model) ? "JCB" : "TRACTOR";
    case "4W_PRIVATE":
    case "GCV":
    default:
      return "";
  }
}

/**
 * Resolves database vehicle category, optional explicit subtype, fuelType, and make/model
 * into an unmistakable Indian motor vehicle illustration slug.
 */
export function resolveVehicleIcon(
  category: VehicleCategory,
  makeAndModel?: string | null,
  fuelType?: FuelType | null,
  subtype?: VehicleSubtype | null,
): VehicleIconSlug {
  const model = makeAndModel?.trim() ?? "";
  const effectiveSubtype: VehicleSubtype =
    subtype || inferVehicleSubtype(category, model, fuelType);

  switch (category) {
    case "2W": {
      if (effectiveSubtype === "SCOOTER") {
        const isEvScooter = fuelType === "EV" || EV_SCOOTER_BRAND_PATTERN.test(model);
        return isEvScooter ? "vehicle-ev-scooter" : "vehicle-scooter-activa";
      }
      return "vehicle-bike-duke390";
    }
    case "4W_PRIVATE":
      return "vehicle-car-fortuner";
    case "GCV":
      return "vehicle-truck-tata";
    case "PCV": {
      if (effectiveSubtype === "AUTO") return "vehicle-auto-pcv";
      if (effectiveSubtype === "BUS") return "vehicle-bus-pcv";
      return "vehicle-taxi-pcv";
    }
    case "MISC_D":
      return effectiveSubtype === "JCB" ? "vehicle-jcb-miscd" : "vehicle-tractor-miscd";
    default:
      return "vehicle-car-fortuner";
  }
}
