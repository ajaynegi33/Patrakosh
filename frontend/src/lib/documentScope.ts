import type { DocumentType, VehicleCategory } from "./patrakoshApi";

export type DocumentScope = "CLIENT_KYC" | "VEHICLE" | "COMMERCIAL_VEHICLE" | "FLEXIBLE";

export interface DocumentTypeOption {
  value: DocumentType;
  label: string;
  scope: DocumentScope;
}

export interface DocumentVehicleCandidate {
  id: string;
  vehicleCategory: VehicleCategory;
}

const COMMERCIAL_CATEGORIES = new Set<VehicleCategory>(["GCV", "PCV", "MISC_D"]);

export const ALL_DOCUMENT_TYPE_OPTIONS: readonly DocumentTypeOption[] = [
  { value: "RC_FRONT", label: "RC Front", scope: "VEHICLE" },
  { value: "RC_BACK", label: "RC Back", scope: "VEHICLE" },
  { value: "PREVIOUS_POLICY", label: "Previous Policy PDF", scope: "VEHICLE" },
  { value: "NEW_POLICY", label: "New Policy PDF", scope: "VEHICLE" },
  { value: "PAN", label: "PAN Card", scope: "CLIENT_KYC" },
  { value: "MASKED_AADHAAR", label: "Masked Aadhaar (Last 4 only)", scope: "CLIENT_KYC" },
  { value: "DRIVING_LICENSE", label: "Driving License", scope: "CLIENT_KYC" },
  { value: "INSPECTION_PHOTO", label: "Break-in Inspection Photo", scope: "VEHICLE" },
  { value: "PERMIT", label: "Commercial Permit", scope: "COMMERCIAL_VEHICLE" },
  { value: "FITNESS", label: "Fitness Certificate", scope: "VEHICLE" },
  { value: "OTHER", label: "Other Document", scope: "FLEXIBLE" },
];

export function isCommercialVehicleCategory(category: VehicleCategory): boolean {
  return COMMERCIAL_CATEGORIES.has(category);
}

export function getDocumentScope(docType: DocumentType): DocumentScope {
  const match = ALL_DOCUMENT_TYPE_OPTIONS.find((item) => item.value === docType);
  return match ? match.scope : "FLEXIBLE";
}

/**
 * Returns only document slots relevant to the client's actual vehicles so users
 * never see unrelated options (e.g., no RC/Policy when 0 vehicles, no Commercial Permit
 * when the client only owns private cars/2-wheelers).
 */
export function getAvailableDocumentTypes(
  vehicles?: readonly DocumentVehicleCandidate[],
  fixedVehicleId?: string,
): DocumentTypeOption[] {
  if (fixedVehicleId) {
    return ALL_DOCUMENT_TYPE_OPTIONS.filter((opt) => opt.scope !== "CLIENT_KYC");
  }
  const list = vehicles ?? [];
  const hasAnyVehicle = list.length > 0;
  const hasCommercialVehicle = list.some((v) => isCommercialVehicleCategory(v.vehicleCategory));

  return ALL_DOCUMENT_TYPE_OPTIONS.filter((opt) => {
    if (opt.scope === "VEHICLE") return hasAnyVehicle;
    if (opt.scope === "COMMERCIAL_VEHICLE") return hasCommercialVehicle;
    return true;
  });
}

/**
 * Returns the vehicles eligible for a given document type:
 * - CLIENT_KYC: empty array (never attach PAN/Aadhaar/DL to a vehicle)
 * - COMMERCIAL_VEHICLE: only GCV/PCV/MISC_D vehicles
 * - VEHICLE / FLEXIBLE: all client vehicles
 */
export function getEligibleVehiclesForDocType<T extends DocumentVehicleCandidate>(
  docType: DocumentType,
  vehicles?: readonly T[],
): T[] {
  const list = vehicles ?? [];
  const scope = getDocumentScope(docType);
  if (scope === "CLIENT_KYC") return [];
  if (scope === "COMMERCIAL_VEHICLE") {
    return list.filter((v) => isCommercialVehicleCategory(v.vehicleCategory));
  }
  return [...list];
}
