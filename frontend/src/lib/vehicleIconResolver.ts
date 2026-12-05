import type { VehicleCategory } from "./patrakoshApi";

export type VehicleIconSlug =
  | "vehicle-scooter-activa"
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
  "vehicle-bike-duke390",
  "vehicle-car-fortuner",
  "vehicle-truck-tata",
  "vehicle-auto-pcv",
  "vehicle-bus-pcv",
  "vehicle-taxi-pcv",
  "vehicle-tractor-miscd",
  "vehicle-jcb-miscd",
];

// Keyword heuristic ceiling: resolves Indian makes/models without a DB subtype column;
// upgrade path is an explicit vehicle_subtype column if agency fleets need custom overrides.
const SCOOTER_PATTERN =
  /\b(activa|jupiter|access|ntorq|dio|destini|fascino|ray|rayzr|pleasure|maestro|burgman|vespa|chetak|ola|s1|ather|iqube|vida|aerox|aprilia|scooter|scooty|pept|pep|wego|aviator|grazia|xoom)\b/i;

const AUTO_PATTERN =
  /\b(auto|rickshaw|e-?rickshaw|ape|piaggio|tuk|3w|three[\s-]*wheeler|bajaj\s+re|maxima|atul)\b/i;

const BUS_PATTERN =
  /\b(bus|traveller|traveler|coach|volvo|starbus|minibus|school|skyline|urbania)\b/i;

const JCB_PATTERN =
  /\b(jcb|excavator|backhoe|loader|crane|dozer|bulldozer|earthmover|hitachi|poclain|bobcat|roller|grader|forklift)\b/i;

/**
 * Resolves the database vehicle category + free-text make/model into an
 * instantly recognizable Indian motor vehicle illustration slug.
 */
export function resolveVehicleIcon(
  category: VehicleCategory,
  makeAndModel?: string | null,
): VehicleIconSlug {
  const model = makeAndModel?.trim() ?? "";

  switch (category) {
    case "2W":
      return SCOOTER_PATTERN.test(model) ? "vehicle-scooter-activa" : "vehicle-bike-duke390";
    case "4W_PRIVATE":
      return "vehicle-car-fortuner";
    case "GCV":
      return "vehicle-truck-tata";
    case "PCV":
      if (AUTO_PATTERN.test(model)) return "vehicle-auto-pcv";
      if (BUS_PATTERN.test(model)) return "vehicle-bus-pcv";
      return "vehicle-taxi-pcv";
    case "MISC_D":
      return JCB_PATTERN.test(model) ? "vehicle-jcb-miscd" : "vehicle-tractor-miscd";
    default:
      return "vehicle-car-fortuner";
  }
}
