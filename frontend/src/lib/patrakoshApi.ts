import {
  apiRequest,
  readStoredBearerToken,
  SESSION_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
} from "./apiClient";
import { getTodayISTISO } from "./indianFormat";

export type UserRole = "OWNER" | "STAFF";
export type VehicleCategory = "2W" | "4W_PRIVATE" | "GCV" | "PCV" | "MISC_D";
export type VehicleSubtype = "" | "BIKE" | "SCOOTER" | "TAXI" | "AUTO" | "BUS" | "TRACTOR" | "JCB";
export type FuelType = "PETROL" | "DIESEL" | "CNG" | "EV" | "HYBRID" | "LPG";
export type PolicyType = "COMPREHENSIVE" | "SAOD" | "TP_ONLY";
export type RenewalStatus = "ACTIVE" | "PENDING" | "CONTACTED" | "QUOTE_SENT" | "RENEWED" | "LOST";
export type UrgencyBucket =
  | "LAPSED_NCB_LOST"
  | "LAPSED_BREAK_IN"
  | "URGENT_7D"
  | "UPCOMING_30D"
  | "ACTIVE";

export type DocumentType =
  | "RC_FRONT"
  | "RC_BACK"
  | "PREVIOUS_POLICY"
  | "NEW_POLICY"
  | "PAN"
  | "MASKED_AADHAAR"
  | "DRIVING_LICENSE"
  | "INSPECTION_PHOTO"
  | "PERMIT"
  | "FITNESS"
  | "OTHER";

export interface AgencyUser {
  id: string;
  fullName: string;
  email: string;
  mobileNumber?: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionPayload {
  accessToken: string;
  expiresAt: string;
  user: AgencyUser;
}

export interface ClientRecord {
  id: string;
  fullName: string;
  mobileNumber: string;
  whatsappNumber?: string | null;
  city: string;
  address: string;
  subAgentName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientVehiclePreview {
  id: string;
  registrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  fuelType?: FuelType;
  makeAndModel: string;
}

export interface ClientListItem extends ClientRecord {
  vehicleCount: number;
  activePolicyCount: number;
  lapsedPolicyCount?: number;
  expiringSoonCount?: number;
  nearestExpiryDate?: string | null;
  daysToNearestExpiry?: number | null;
  nearestUrgencyBucket?: UrgencyBucket | "";
  totalBookPremiumInr?: number;
  documentCount?: number;
  vehiclePreviews?: ClientVehiclePreview[];
}

export interface ClientDirectorySummary {
  totalClients: number;
  actionNeededCount: number;
  fleetCount: number;
  needsSetupCount: number;
}

export type ClientDirectorySegment = "all" | "action_needed" | "fleet" | "needs_setup";
export type ClientDirectorySort = "recent" | "expiry_asc" | "premium_desc" | "name_asc";

export interface VehicleRecord {
  id: string;
  clientId: string;
  registrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  makeAndModel: string;
  fuelType: FuelType;
  manufacturingYear?: number | null;
  engineNumber: string;
  chassisNumber: string;
  hypothecationFinancer: string;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyRecord {
  id: string;
  vehicleId: string;
  previousPolicyId?: string | null;
  insurerName: string;
  policyNumber: string;
  policyType: PolicyType;
  policyStartDate: string;
  policyExpiryDate: string;
  thirdPartyExpiryDate?: string | null;
  insuredDeclaredValueInr: number;
  noClaimBonusPercent: number;
  claimTakenPreviousYear: boolean;
  addons: string[];
  ownDamagePremiumInr: number;
  thirdPartyPremiumInr: number;
  netPremiumInr: number;
  gstAmountInr: number;
  grossPremiumInr: number;
  renewalStatus: RenewalStatus;
  nextFollowupDate?: string | null;
  lastWhatsappRemindedAt?: string | null;
  followupNotes: string;
  daysRemaining: number;
  urgencyBucket: UrgencyBucket;
  suggestedNextNcbPercent: number;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleWithLatestPolicy extends VehicleRecord {
  latestPolicy?: PolicyRecord | null;
  activePolicies?: PolicyRecord[];
}

export interface ClientDetail extends ClientRecord {
  vehicles: VehicleWithLatestPolicy[];
  documentCount: number;
}

export interface VehicleDetail extends VehicleRecord {
  client: ClientRecord;
  policies: PolicyRecord[];
  documentCount: number;
}

export interface RenewalQueueItem extends PolicyRecord {
  vehicleRegistrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  makeAndModel: string;
  fuelType?: FuelType;
  clientId: string;
  clientFullName: string;
  clientMobileNumber: string;
  clientWhatsappNumber?: string | null;
  subAgentName: string;
}

export interface DashboardSummary {
  asOfDateIst: string;
  totalClients: number;
  totalVehicles: number;
  activePolicies: number;
  expiringIn7DaysCount: number;
  expiringIn8To30DaysCount: number;
  lapsedBreakInCount: number;
  lapsedExpiredCount: number;
  followupsDueTodayCount: number;
  currentMonthRenewalPipelineInr: number;
  currentMonthRenewedCount: number;
  currentMonthPendingCount: number;
  activeCategoryBreakdown: {
    "2W": number;
    "4W_PRIVATE": number;
    GCV: number;
    PCV: number;
    MISC_D: number;
  };
}

export interface OmniboxMatch {
  entityType: "CLIENT" | "VEHICLE" | "POLICY";
  entityId: string;
  title: string;
  subtitle: string;
  clientId: string;
  vehicleId?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface VaultDocument {
  id: string;
  clientId?: string | null;
  vehicleId?: string | null;
  policyId?: string | null;
  documentType: DocumentType;
  r2ObjectKey: string;
  originalFileName: string;
  mimeType: string;
  compressedSizeBytes: number;
  sha256Hash: string;
  aadhaarLastFourDigits?: string | null;
  createdAt: string;
}

export type PresignUploadResponse =
  | {
      status: "already_exists";
      document: VaultDocument;
    }
  | {
      status: "upload_required";
      uploadUrl: string;
      uploadToken: string;
      expiresInSeconds: number;
      requiredHeaders: Record<string, string>;
    };

// --- Auth & Staff ---

export function getSetupStatus(): Promise<{ ownerInitialized: boolean }> {
  return apiRequest("/api/v1/auth/setup-status", { method: "GET", skipAuth: true });
}

export function setupInitialOwner(payload: {
  fullName: string;
  email: string;
  mobileNumber?: string;
  password: string;
}): Promise<AuthSessionPayload> {
  return apiRequest("/api/v1/auth/setup-owner", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify(payload),
  });
}

export function loginWithPassword(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionPayload> {
  return apiRequest("/api/v1/auth/login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(bearerToken?: string): Promise<{
  user: AgencyUser;
  expiresAt: string;
}> {
  return apiRequest("/api/v1/auth/me", { method: "GET", bearerToken });
}

export function logoutCurrentSession(): Promise<void> {
  return apiRequest("/api/v1/auth/logout", { method: "POST" });
}

export function logoutAllSessions(): Promise<void> {
  return apiRequest("/api/v1/auth/logout-all", { method: "POST" });
}

export function changeOwnPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ status: string }> {
  return apiRequest("/api/v1/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAgencyUsers(): Promise<{ users: AgencyUser[] }> {
  return apiRequest("/api/v1/users", { method: "GET" });
}

export function createAgencyUser(payload: {
  fullName: string;
  email: string;
  mobileNumber?: string;
  password: string;
  role: UserRole;
}): Promise<{ user: AgencyUser }> {
  return apiRequest("/api/v1/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAgencyUserStatus(
  userId: string,
  isActive: boolean,
): Promise<{ user: AgencyUser }> {
  return apiRequest(`/api/v1/users/${userId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

// --- Motor Dashboard, Search, Clients, Vehicles, Policies ---

export function getDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest("/api/v1/dashboard/summary", { method: "GET" });
}

export function searchOmnibox(
  query: string,
  signal?: AbortSignal,
): Promise<{ matches: OmniboxMatch[] }> {
  return apiRequest(`/api/v1/search?q=${encodeURIComponent(query)}`, {
    method: "GET",
    signal,
  });
}

export interface ClientQuickMatch {
  id: string;
  fullName: string;
  mobileNumber: string;
  city: string;
  subAgentName: string;
  vehicleCount: number;
}

export function searchClientsQuick(
  query: string,
  limit = 20,
  signal?: AbortSignal,
): Promise<{ items: ClientQuickMatch[]; totalCount: number; limit: number }> {
  const qs = new URLSearchParams();
  qs.set("q", query);
  qs.set("limit", String(limit));
  return apiRequest(`/api/v1/clients/quick?${qs.toString()}`, { method: "GET", signal });
}

export function listClients(
  params: {
    search?: string;
    subAgent?: string;
    segment?: ClientDirectorySegment;
    sort?: ClientDirectorySort;
    limit?: number;
    offset?: number;
  },
  signal?: AbortSignal,
): Promise<PaginatedResult<ClientListItem> & { summary?: ClientDirectorySummary }> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.subAgent) qs.set("subAgent", params.subAgent);
  if (params.segment && params.segment !== "all") qs.set("segment", params.segment);
  if (params.sort && params.sort !== "recent") qs.set("sort", params.sort);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  return apiRequest(`/api/v1/clients?${qs.toString()}`, { method: "GET", signal });
}

export function createClient(payload: {
  fullName: string;
  mobileNumber: string;
  whatsappNumber?: string;
  city?: string;
  address?: string;
  subAgentName?: string;
  notes?: string;
}): Promise<{ client: ClientRecord }> {
  return apiRequest("/api/v1/clients", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getClientDetail(clientId: string): Promise<{ client: ClientDetail }> {
  return apiRequest(`/api/v1/clients/${clientId}`, { method: "GET" });
}

export function updateClient(
  clientId: string,
  payload: Partial<{
    fullName: string;
    mobileNumber: string;
    whatsappNumber: string;
    city: string;
    address: string;
    subAgentName: string;
    notes: string;
  }>,
): Promise<{ client: ClientRecord }> {
  return apiRequest(`/api/v1/clients/${clientId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteClient(clientId: string): Promise<void> {
  return apiRequest(`/api/v1/clients/${clientId}`, { method: "DELETE" });
}

export function createVehicle(payload: {
  clientId: string;
  registrationNumber: string;
  isUnregisteredNew?: boolean;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  makeAndModel: string;
  fuelType?: FuelType;
  manufacturingYear?: number | null;
  engineNumber?: string;
  chassisNumber?: string;
  hypothecationFinancer?: string;
}): Promise<{ vehicle: VehicleRecord }> {
  return apiRequest("/api/v1/vehicles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getVehicleDetail(vehicleId: string): Promise<{ vehicle: VehicleDetail }> {
  return apiRequest(`/api/v1/vehicles/${vehicleId}`, { method: "GET" });
}

export function updateVehicle(
  vehicleId: string,
  payload: Partial<{
    registrationNumber: string;
    isUnregisteredNew: boolean;
    vehicleCategory: VehicleCategory;
    vehicleSubtype: VehicleSubtype;
    makeAndModel: string;
    fuelType: FuelType;
    manufacturingYear: number;
    engineNumber: string;
    chassisNumber: string;
    hypothecationFinancer: string;
  }>,
): Promise<{ vehicle: VehicleRecord }> {
  return apiRequest(`/api/v1/vehicles/${vehicleId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteVehicle(vehicleId: string): Promise<void> {
  return apiRequest(`/api/v1/vehicles/${vehicleId}`, { method: "DELETE" });
}

export function listRenewals(
  params: {
    window?: string;
    category?: string;
    insurer?: string;
    subAgent?: string;
    status?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
  },
  signal?: AbortSignal,
): Promise<PaginatedResult<RenewalQueueItem>> {
  const qs = new URLSearchParams();
  if (params.window && params.window !== "all") qs.set("window", params.window);
  if (params.category) qs.set("category", params.category);
  if (params.insurer) qs.set("insurer", params.insurer);
  if (params.subAgent) qs.set("subAgent", params.subAgent);
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);
  if (params.fromDate) qs.set("fromDate", params.fromDate);
  if (params.toDate) qs.set("toDate", params.toDate);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset) qs.set("offset", String(params.offset));
  return apiRequest(`/api/v1/policies/renewals?${qs.toString()}`, { method: "GET", signal });
}

export interface PolicyAddonSuggestions {
  insurerAddons: string[];
  agencyAddons: string[];
}

export function listPolicyAddonSuggestions(
  insurer?: string,
  signal?: AbortSignal,
): Promise<PolicyAddonSuggestions> {
  const qs = new URLSearchParams();
  if (insurer?.trim()) qs.set("insurer", insurer.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest(`/api/v1/policies/addons${suffix}`, { method: "GET", signal });
}

export function createPolicy(payload: {
  vehicleId: string;
  insurerName: string;
  policyNumber?: string;
  policyType: PolicyType;
  policyStartDate: string;
  policyExpiryDate?: string;
  thirdPartyExpiryDate?: string;
  insuredDeclaredValueInr?: number;
  noClaimBonusPercent?: number;
  claimTakenPreviousYear?: boolean;
  addons?: string[];
  ownDamagePremiumInr?: number;
  thirdPartyPremiumInr?: number;
  gstAmountInr?: number;
  grossPremiumInr?: number;
  renewalStatus?: RenewalStatus;
  nextFollowupDate?: string;
  followupNotes?: string;
}): Promise<{ policy: PolicyRecord }> {
  return apiRequest("/api/v1/policies", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface SplitPolicyLegInput {
  insurerName: string;
  policyNumber?: string;
  policyStartDate: string;
  policyExpiryDate?: string;
  insuredDeclaredValueInr?: number;
  noClaimBonusPercent?: number;
  claimTakenPreviousYear?: boolean;
  addons?: string[];
  ownDamagePremiumInr?: number;
  thirdPartyPremiumInr?: number;
  gstAmountInr?: number;
  followupNotes?: string;
}

export function createSplitPolicies(payload: {
  vehicleId: string;
  od: SplitPolicyLegInput;
  tp: SplitPolicyLegInput;
}): Promise<{ odPolicy: PolicyRecord; tpPolicy: PolicyRecord }> {
  return apiRequest("/api/v1/policies/split", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePolicy(
  policyId: string,
  payload: Partial<{
    insurerName: string;
    policyNumber: string;
    policyType: PolicyType;
    policyStartDate: string;
    policyExpiryDate: string;
    thirdPartyExpiryDate: string;
    insuredDeclaredValueInr: number;
    noClaimBonusPercent: number;
    claimTakenPreviousYear: boolean;
    addons: string[];
    ownDamagePremiumInr: number;
    thirdPartyPremiumInr: number;
    gstAmountInr: number;
    grossPremiumInr: number;
    renewalStatus: RenewalStatus;
    nextFollowupDate: string;
    followupNotes: string;
  }>,
): Promise<{ policy: PolicyRecord }> {
  return apiRequest(`/api/v1/policies/${policyId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function updatePolicyFollowup(
  policyId: string,
  payload: {
    renewalStatus?: RenewalStatus;
    nextFollowupDate?: string;
    followupNotes?: string;
    markWhatsappReminded?: boolean;
  },
): Promise<{ policy: PolicyRecord }> {
  return apiRequest(`/api/v1/policies/${policyId}/followup`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function renewPolicy(
  policyId: string,
  payload: {
    insurerName?: string;
    policyNumber?: string;
    policyType?: PolicyType;
    policyStartDate?: string;
    policyExpiryDate?: string;
    thirdPartyExpiryDate?: string;
    insuredDeclaredValueInr?: number;
    noClaimBonusPercent?: number;
    claimTakenPreviousYear?: boolean;
    addons?: string[];
    ownDamagePremiumInr?: number;
    thirdPartyPremiumInr?: number;
    gstAmountInr?: number;
    grossPremiumInr?: number;
    followupNotes?: string;
  },
): Promise<{ previousPolicyId: string; policy: PolicyRecord }> {
  return apiRequest(`/api/v1/policies/${policyId}/renew`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deletePolicy(policyId: string): Promise<void> {
  return apiRequest(`/api/v1/policies/${policyId}`, { method: "DELETE" });
}

// --- Hardened Cloudflare R2 Document Vault ---

export function listDocuments(
  params: {
    clientId?: string;
    vehicleId?: string;
    policyId?: string;
  },
  signal?: AbortSignal,
): Promise<{ documents: VaultDocument[] }> {
  const qs = new URLSearchParams();
  if (params.clientId) qs.set("clientId", params.clientId);
  if (params.vehicleId) qs.set("vehicleId", params.vehicleId);
  if (params.policyId) qs.set("policyId", params.policyId);
  return apiRequest(`/api/v1/documents?${qs.toString()}`, { method: "GET", signal });
}

export function presignDocumentUpload(payload: {
  clientId?: string;
  vehicleId?: string;
  policyId?: string;
  documentType: DocumentType;
  originalFileName: string;
  mimeType: string;
  compressedSizeBytes: number;
  sha256Hash: string;
  aadhaarLastFourDigits?: string;
  aadhaarMaskedConfirmed?: boolean;
}): Promise<PresignUploadResponse> {
  return apiRequest("/api/v1/documents/presign-upload", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Uploads compressed bytes directly from the browser to Cloudflare R2.
 * Browser automatically sets exact Content-Length verified against R2's SigV4 signature.
 */
export async function putBlobDirectToR2(
  uploadUrl: string,
  blob: Blob,
  requiredHeaders: Record<string, string>,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(uploadUrl, {
      method: "PUT",
      headers: requiredHeaders,
      body: blob,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new Error(
      "R2 upload failed. Check bucket CORS configuration, network connectivity, and presigned URL validity.",
    );
  }
  if (!response.ok) {
    throw new Error(`Direct R2 storage upload failed (HTTP ${response.status})`);
  }
}

export function confirmDocumentUpload(uploadToken: string): Promise<{ document: VaultDocument }> {
  return apiRequest("/api/v1/documents/confirm", {
    method: "POST",
    body: JSON.stringify({ uploadToken }),
  });
}

export function getDocumentDownloadUrl(
  documentId: string,
  disposition: "inline" | "attachment" = "inline",
): Promise<{ url: string; expiresInSeconds: number; document: VaultDocument }> {
  return apiRequest(`/api/v1/documents/${documentId}/download-url?disposition=${disposition}`, {
    method: "GET",
  });
}

export function deleteDocument(documentId: string): Promise<void> {
  return apiRequest(`/api/v1/documents/${documentId}`, { method: "DELETE" });
}

// --- OWNER-Only Excel/CSV Smart Migration Import & Export ---

export interface CSVRowError {
  rowNumber: number;
  message: string;
}

export interface ParsedImportRow {
  rowNumber: number;
  clientFullName: string;
  mobileNumber: string;
  registrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  makeAndModel: string;
  insurerName: string;
  policyType: PolicyType;
  policyStartDate: string;
  policyExpiryDate: string;
  noClaimBonusPercent: number;
  grossPremiumInr: number;
}

export interface CSVImportPreview {
  totalRows: number;
  validCount: number;
  errorCount: number;
  previewRows: ParsedImportRow[];
  rowErrors: CSVRowError[];
}

export interface CSVImportCommitResult {
  totalRows: number;
  clientsCreated: number;
  clientsMatched: number;
  vehiclesCreated: number;
  vehiclesMatched: number;
  policiesCreated: number;
  skippedDuplicates: number;
  errorCount: number;
  rowErrors: CSVRowError[];
}

export function previewCSVImport(csvContent: string): Promise<CSVImportPreview> {
  return apiRequest("/api/v1/import/csv/preview", {
    method: "POST",
    body: JSON.stringify({ csvContent }),
  });
}

export function commitCSVImport(csvContent: string): Promise<CSVImportCommitResult> {
  return apiRequest("/api/v1/import/csv/commit", {
    method: "POST",
    body: JSON.stringify({ csvContent }),
  });
}

export async function downloadRenewalsCSV(params?: {
  fromDate?: string;
  toDate?: string;
  status?: RenewalStatus | "";
}): Promise<void> {
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080").replace(
    /\/+$/,
    "",
  );
  const qs = new URLSearchParams();
  if (params?.fromDate) qs.set("fromDate", params.fromDate);
  if (params?.toDate) qs.set("toDate", params.toDate);
  if (params?.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const token = readStoredBearerToken();
  const response = await fetch(`${apiBase}/api/v1/export/renewals.csv${suffix}`, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== "undefined") {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    let message = `Export failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Ignore non-JSON error body.
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `patrakosh-renewals-${getTodayISTISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
