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
import { DocumentListSkeleton, PremiumSpinner } from "@/components/LoadingPrimitives";
import { ConfirmDialog } from "@/components/ModalDialog";
import { useAuth } from "@/lib/authSession";
import { formatCompactBytes, prepareDocumentForUpload } from "@/lib/documentCompression";
import { formatIndianDate, formatVehiclePlate } from "@/lib/indianFormat";
import {
  confirmDocumentUpload,
  deleteDocument,
  getDocumentDownloadUrl,
  listDocuments,
  presignDocumentUpload,
  putBlobDirectToR2,
  type DocumentType,
  type VaultDocument,
} from "@/lib/patrakoshApi";

const DOCUMENT_TYPE_OPTIONS: ReadonlyArray<{ value: DocumentType; label: string }> = [
  { value: "RC_FRONT", label: "RC Front" },
  { value: "RC_BACK", label: "RC Back" },
  { value: "PREVIOUS_POLICY", label: "Previous Policy PDF" },
  { value: "NEW_POLICY", label: "New Policy PDF" },
  { value: "PAN", label: "PAN Card" },
  { value: "MASKED_AADHAAR", label: "Masked Aadhaar (Last 4 only)" },
  { value: "DRIVING_LICENSE", label: "Driving License" },
  { value: "INSPECTION_PHOTO", label: "Break-in Inspection Photo" },
  { value: "PERMIT", label: "Commercial Permit" },
  { value: "FITNESS", label: "Fitness Certificate" },
  { value: "OTHER", label: "Other Document" },
];

interface VaultVehicleOption {
  id: string;
  registrationNumber: string;
  isUnregisteredNew: boolean;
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
  title = "Private R2 Document Vault",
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

  // Clear stale selectedVehicleId if the linked vehicle was deleted on Client 360°.
  useEffect(() => {
    if (!selectedVehicleId || !vehicles) return;
    if (!vehicles.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId("");
    }
  }, [selectedVehicleId, vehicles]);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (documentType === "MASKED_AADHAAR") {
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
        vehicleId: vehicleId ?? (selectedVehicleId || undefined),
        policyId,
        documentType,
        originalFileName: prepared.originalFileName,
        mimeType: prepared.mimeType,
        compressedSizeBytes: prepared.compressedSizeBytes,
        sha256Hash: prepared.sha256Hash,
        aadhaarLastFourDigits:
          documentType === "MASKED_AADHAAR" && aadhaarLastFour.trim()
            ? aadhaarLastFour.trim()
            : undefined,
        aadhaarMaskedConfirmed: documentType === "MASKED_AADHAAR" ? aadhaarMaskedConfirmed : false,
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

      toast.success("Document saved to private R2 vault", {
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

  return (
    <section className="surface-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">{title}</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Photos auto-compress to WebP (~150 KB) before upload · 5-min private preview links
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
              Document Slot
            </label>
            <SelectField
              id="vault-doc-type"
              ariaLabel="Document Slot"
              value={documentType}
              onChange={(val) => setDocumentType(val as DocumentType)}
              options={DOCUMENT_TYPE_OPTIONS}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>

          {!vehicleId && vehicles && vehicles.length > 0 ? (
            <div className="min-w-0 flex-1">
              <label
                htmlFor="vault-vehicle-link"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Attach to Vehicle (optional)
              </label>
              <SelectField
                id="vault-vehicle-link"
                ariaLabel="Attach to Vehicle"
                value={selectedVehicleId}
                onChange={setSelectedVehicleId}
                options={[
                  { value: "", label: "Client-level KYC" },
                  ...vehicles.map((v) => ({
                    value: v.id,
                    label: `${formatVehiclePlate(v.registrationNumber, v.isUnregisteredNew)} · ${v.makeAndModel}`,
                  })),
                ]}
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

        {/* UIDAI Masked Aadhaar compliance block */}
        {documentType === "MASKED_AADHAAR" ? (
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
          <ul className="divide-y divide-[var(--border-subtle)]">
            {documents.map((doc) => {
              const isPDF = doc.mimeType === "application/pdf";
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
                        {doc.vehicleId && vehicles ? (
                          (() => {
                            const matchedVehicle = vehicles.find((v) => v.id === doc.vehicleId);
                            return matchedVehicle ? (
                              <span className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                                {formatVehiclePlate(
                                  matchedVehicle.registrationNumber,
                                  matchedVehicle.isUnregisteredNew,
                                )}
                              </span>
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
                      title="Preview (5-min link)"
                      className="pressable flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenDocument(doc, "attachment")}
                      aria-label={`Download ${doc.originalFileName}`}
                      title="Download"
                      className="pressable flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-700"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {user?.role === "OWNER" ? (
                      <button
                        type="button"
                        onClick={() => setDocPendingDelete(doc)}
                        aria-label={`Delete ${doc.originalFileName}`}
                        title="Delete (Owner only)"
                        className="pressable flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(docPendingDelete)}
        onClose={() => setDocPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete KYC Document"
        message={
          docPendingDelete
            ? `Permanently delete "${docPendingDelete.originalFileName}" from the private R2 vault? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete Document"
        isDestructive
        isLoading={isDeletingDoc}
      />
    </section>
  );
}
