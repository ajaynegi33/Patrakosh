"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { SelectField } from "@/components/Dropdown";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { DocumentListSkeleton, PremiumSpinner } from "@/components/LoadingPrimitives";
import { ConfirmDialog } from "@/components/ModalDialog";
import { PaginationBar } from "@/components/PaginationBar";
import { useAuth } from "@/lib/authSession";
import { formatCompactBytes, prepareDocumentForUpload } from "@/lib/documentCompression";
import {
  getAvailableDocumentTypes,
  getDocumentScope,
  getEligibleVehiclesForDocType,
} from "@/lib/documentScope";
import { formatIndianDate, formatVehiclePlate } from "@/lib/indianFormat";
import {
  confirmDocumentUpload,
  deleteDocument,
  getDocumentDownloadUrl,
  listDocuments,
  presignDocumentUpload,
  putBlobDirectToR2,
  type DocumentType,
  type FuelType,
  type VaultDocument,
  type VehicleCategory,
} from "@/lib/patrakoshApi";

interface VaultVehicleOption {
  id: string;
  registrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: VehicleCategory;
  fuelType?: FuelType;
  makeAndModel: string;
}

interface DocumentVaultPanelProps {
  clientId?: string;
  vehicleId?: string;
  policyId?: string;
  vehicles?: VaultVehicleOption[];
  title?: string;
}

export function DocumentVaultPanel({
  clientId,
  vehicleId,
  policyId,
  vehicles,
  title = "Private Document Vault",
}: DocumentVaultPanelProps) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [documentType, setDocumentType] = useState<DocumentType>("RC_FRONT");
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("");
  const [aadhaarLastFour, setAadhaarLastFour] = useState("");
  const [aadhaarMaskedConfirmed, setAadhaarMaskedConfirmed] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [docPendingDelete, setDocPendingDelete] = useState<VaultDocument | null>(null);
  const [isDeletingDoc, setIsDeletingDoc] = useState(false);
  const [docTypeFilter, setDocTypeFilter] = useState<string>("");
  const [docPage, setDocPage] = useState(1);

  const DOCS_PAGE_SIZE = 20;
  const filteredDocs = docTypeFilter
    ? documents.filter((d) => d.documentType === docTypeFilter)
    : documents;
  const totalDocPages = Math.max(1, Math.ceil(filteredDocs.length / DOCS_PAGE_SIZE));
  const safeDocPage = Math.min(docPage, totalDocPages);
  const visibleDocs = filteredDocs.slice(
    (safeDocPage - 1) * DOCS_PAGE_SIZE,
    safeDocPage * DOCS_PAGE_SIZE,
  );
  const distinctDocTypes = Array.from(new Set(documents.map((d) => d.documentType)));

  const availableDocTypes = getAvailableDocumentTypes(vehicles, vehicleId);
  const effectiveDocType: DocumentType = availableDocTypes.some((o) => o.value === documentType)
    ? documentType
    : (availableDocTypes[0]?.value ?? "PAN");
  const docScope = getDocumentScope(effectiveDocType);
  const eligibleVehicles = getEligibleVehiclesForDocType(effectiveDocType, vehicles);
  const requiresVehicle = docScope === "VEHICLE" || docScope === "COMMERCIAL_VEHICLE";
  const showVehicleSelector =
    !vehicleId &&
    eligibleVehicles.length > 0 &&
    (requiresVehicle || docScope === "FLEXIBLE");

  // Auto-pick the first eligible vehicle for vehicle-only slots so users never upload an unlinked RC.
  const effectiveSelectedVehicleId =
    docScope === "CLIENT_KYC"
      ? ""
      : requiresVehicle
        ? eligibleVehicles.some((v) => v.id === selectedVehicleId)
          ? selectedVehicleId
          : (eligibleVehicles[0]?.id ?? "")
        : eligibleVehicles.some((v) => v.id === selectedVehicleId)
          ? selectedVehicleId
          : "";

  const loadDocs = useCallback(async () => {
    if (!clientId && !vehicleId && !policyId) return;
    setIsLoading(true);
    try {
      const res = await listDocuments({ clientId, vehicleId, policyId });
      setDocuments(res.documents);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setIsLoading(false);
    }
  }, [clientId, policyId, vehicleId]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const targetVehicleId =
      docScope === "CLIENT_KYC"
        ? undefined
        : (vehicleId ?? (effectiveSelectedVehicleId || undefined));

    if (requiresVehicle && !targetVehicleId) {
      toast.error("Please select a vehicle for this document.");
      event.target.value = "";
      return;
    }

    if (effectiveDocType === "MASKED_AADHAAR") {
      if (!aadhaarMaskedConfirmed) {
        toast.error("Confirm that the first 8 Aadhaar digits are masked before uploading.");
        event.target.value = "";
        return;
      }
      if (aadhaarLastFour.trim() !== "" && !/^[0-9]{4}$/.test(aadhaarLastFour.trim())) {
        toast.error("Enter only the last 4 digits of Aadhaar (UIDAI rule).");
        event.target.value = "";
        return;
      }
    }

    setIsUploading(true);
    const toastId = toast.loading("Compressing & preparing document…");

    try {
      const prepared = await prepareDocumentForUpload(file);

      toast.loading(
        `Uploading ${formatCompactBytes(prepared.compressedSizeBytes)} to private vault…`,
        { id: toastId },
      );

      const presign = await presignDocumentUpload({
        clientId,
        vehicleId: targetVehicleId,
        policyId: docScope === "CLIENT_KYC" ? undefined : policyId,
        documentType: effectiveDocType,
        originalFileName: prepared.originalFileName,
        mimeType: prepared.mimeType,
        compressedSizeBytes: prepared.compressedSizeBytes,
        sha256Hash: prepared.sha256Hash,
        aadhaarLastFourDigits:
          effectiveDocType === "MASKED_AADHAAR" && aadhaarLastFour.trim()
            ? aadhaarLastFour.trim()
            : undefined,
        aadhaarMaskedConfirmed:
          effectiveDocType === "MASKED_AADHAAR" ? aadhaarMaskedConfirmed : false,
      });

      if (presign.status === "already_exists") {
        toast.info("This exact file is already saved in this slot.", { id: toastId });
        return;
      }

      await putBlobDirectToR2(presign.uploadUrl, prepared.blob, presign.requiredHeaders);
      const confirmed = await confirmDocumentUpload(presign.uploadToken);

      setDocuments((prev) => [confirmed.document, ...prev]);
      const savingsNote =
        prepared.originalSizeBytes > prepared.compressedSizeBytes
          ? `Compressed ${formatCompactBytes(prepared.originalSizeBytes)} → ${formatCompactBytes(prepared.compressedSizeBytes)}`
          : `${formatCompactBytes(prepared.compressedSizeBytes)} saved`;

      toast.success("Document saved", {
        id: toastId,
        description: savingsNote,
      });
      setAadhaarLastFour("");
      setAadhaarMaskedConfirmed(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed", { id: toastId });
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleOpenDocument = async (doc: VaultDocument, disposition: "inline" | "attachment") => {
    try {
      const res = await getDocumentDownloadUrl(doc.id, disposition);
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open document");
    }
  };

  const handleConfirmDelete = async () => {
    if (!docPendingDelete || isDeletingDoc) return;
    setIsDeletingDoc(true);
    try {
      await deleteDocument(docPendingDelete.id);
      setDocuments((prev) => prev.filter((item) => item.id !== docPendingDelete.id));
      toast.success(`Deleted ${docPendingDelete.originalFileName}`);
      setDocPendingDelete(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete document");
    } finally {
      setIsDeletingDoc(false);
    }
  };

  const vehicleOptions = requiresVehicle
    ? eligibleVehicles.map((v) => ({
        value: v.id,
        label: `${formatVehiclePlate(v.registrationNumber, v.isUnregisteredNew)} · ${v.makeAndModel}`,
      }))
    : [
        { value: "", label: "Client (General)" },
        ...eligibleVehicles.map((v) => ({
          value: v.id,
          label: `${formatVehiclePlate(v.registrationNumber, v.isUnregisteredNew)} · ${v.makeAndModel}`,
        })),
      ];

  return (
    <section className="surface-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">{title}</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Upload photos or PDFs securely · Photos optimize automatically
          </p>
        </div>
      </div>

      {/* Upload control row */}
      <div className="mt-3 space-y-2.5 rounded-xl bg-[var(--surface-canvas)] p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="vault-doc-type"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Document Type
            </label>
            <SelectField
              id="vault-doc-type"
              ariaLabel="Document Type"
              value={effectiveDocType}
              onChange={(val) => setDocumentType(val as DocumentType)}
              options={availableDocTypes.map((o) => ({ value: o.value, label: o.label }))}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>

          {showVehicleSelector ? (
            <div className="min-w-0 flex-1">
              <label
                htmlFor="vault-vehicle-link"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                {docScope === "COMMERCIAL_VEHICLE" ? (
                  <>
                    Select Commercial Vehicle{" "}
                    <span className="text-red-600" aria-hidden="true">*</span>
                  </>
                ) : requiresVehicle ? (
                  <>
                    Select Vehicle <span className="text-red-600" aria-hidden="true">*</span>
                  </>
                ) : (
                  "Belongs to"
                )}
              </label>
              <SelectField
                id="vault-vehicle-link"
                ariaLabel={requiresVehicle ? "Select Vehicle" : "Belongs to"}
                value={effectiveSelectedVehicleId}
                onChange={setSelectedVehicleId}
                options={vehicleOptions}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="pressable btn-primary-hover inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
          >
            {isUploading ? (
              <PremiumSpinner className="h-4 w-4" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Upload Image / PDF
          </button>
        </div>

        {!vehicleId && (!vehicles || vehicles.length === 0) ? (
          <p className="text-[11px] text-[var(--text-secondary)]">
            Add a vehicle above to upload RC, policy PDFs, or inspection photos.
          </p>
        ) : null}

        {/* UIDAI Masked Aadhaar compliance block */}
        {effectiveDocType === "MASKED_AADHAAR" ? (
          <div className="rounded-lg border border-amber-200 bg-[#fffbeb] p-3 text-xs text-amber-950">
            <p className="flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#d97706]" />
              UIDAI &amp; DPDP Act Compliance
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-amber-900">
              Never upload an unmasked 12-digit Aadhaar. Use Masked Aadhaar from myAadhaar or hide
              the first 8 digits before uploading.
            </p>
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={aadhaarMaskedConfirmed}
                  onChange={(e) => setAadhaarMaskedConfirmed(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400"
                />
                I confirm first 8 Aadhaar digits are masked
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                pattern="[0-9]{4}"
                value={aadhaarLastFour}
                onChange={(e) => setAadhaarLastFour(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                placeholder="Last 4 digits (optional)"
                aria-label="Aadhaar last 4 digits"
                className="tabular-figures min-h-10 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-slate-900 sm:w-44"
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* Stored documents list */}
      <div className="mt-3">
        {isLoading ? (
          <DocumentListSkeleton />
        ) : documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-7 text-center">
            <CrayonIllustration name="empty-vault" size={88} />
            <p className="heading-tight mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
              No documents uploaded yet
            </p>
            <p className="prose-cap mt-1 text-xs text-[var(--text-secondary)]">
              Add RC, PAN, Previous Policy PDF, or Masked Aadhaar above.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {documents.length > DOCS_PAGE_SIZE ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDocTypeFilter("");
                    setDocPage(1);
                  }}
                  className={`pressable rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    docTypeFilter === ""
                      ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                      : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                  }`}
                >
                  All ({documents.length})
                </button>
                {distinctDocTypes.map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => {
                      setDocTypeFilter(dt);
                      setDocPage(1);
                    }}
                    className={`pressable rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      docTypeFilter === dt
                        ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                        : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                    }`}
                  >
                    {dt.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            ) : null}

            <ul className="divide-y divide-[var(--border-subtle)]">
              {visibleDocs.map((doc) => {
              const isPDF = doc.mimeType === "application/pdf";
              const isClientKyc = getDocumentScope(doc.documentType) === "CLIENT_KYC";
              return (
                <li key={doc.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-[var(--text-primary)]">
                      {isPDF ? (
                        <FileText className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <ImageIcon className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {doc.documentType.replace(/_/g, " ")}
                        </span>
                        {isClientKyc ? (
                          <span className="shrink-0 rounded bg-[#ecfdf5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857]">
                            Client KYC
                          </span>
                        ) : doc.vehicleId && vehicles ? (
                          (() => {
                            const matchedVehicle = vehicles.find((v) => v.id === doc.vehicleId);
                            return matchedVehicle ? (
                              <IndianNumberPlate
                                registrationNumber={matchedVehicle.registrationNumber}
                                isUnregisteredNew={matchedVehicle.isUnregisteredNew}
                                category={matchedVehicle.vehicleCategory}
                                fuelType={matchedVehicle.fuelType}
                                size="sm"
                              />
                            ) : null;
                          })()
                        ) : null}
                        {doc.aadhaarLastFourDigits ? (
                          <span className="tabular-figures shrink-0 font-mono text-[11px] text-slate-500">
                            XXXX-{doc.aadhaarLastFourDigits}
                          </span>
                        ) : null}
                      </div>
                      <p
                        className="mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]"
                        title={doc.originalFileName}
                      >
                        {doc.originalFileName}
                      </p>
                      <p className="tabular-figures text-[11px] text-slate-500">
                        {formatCompactBytes(doc.compressedSizeBytes)} ·{" "}
                        {formatIndianDate(doc.createdAt.slice(0, 10))}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleOpenDocument(doc, "inline")}
                      aria-label={`Preview ${doc.originalFileName}`}
                      title="Preview document"
                      className="pressable btn-secondary-hover flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenDocument(doc, "attachment")}
                      aria-label={`Download ${doc.originalFileName}`}
                      title="Download document"
                      className="pressable btn-secondary-hover flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-700"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {user?.role === "OWNER" ? (
                      <button
                        type="button"
                        onClick={() => setDocPendingDelete(doc)}
                        aria-label={`Delete ${doc.originalFileName}`}
                        title="Delete (Owner only)"
                        className="pressable btn-danger-hover flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
            </ul>

            {filteredDocs.length > DOCS_PAGE_SIZE ? (
              <PaginationBar
                page={safeDocPage}
                pageSize={DOCS_PAGE_SIZE}
                totalCount={filteredDocs.length}
                itemLabel={["document", "documents"]}
                onPageChange={setDocPage}
              />
            ) : null}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(docPendingDelete)}
        onClose={() => setDocPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Document"
        message={
          docPendingDelete
            ? `Permanently delete "${docPendingDelete.originalFileName}"? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete Document"
        isDestructive
        isLoading={isDeletingDoc}
      />
    </section>
  );
}
