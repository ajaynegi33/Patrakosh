"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { PremiumSpinner } from "@/components/LoadingPrimitives";
import { useAuth } from "@/lib/authSession";
import {
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatVehiclePlate,
} from "@/lib/indianFormat";
import {
  commitCSVImport,
  downloadRenewalsCSV,
  previewCSVImport,
  type CSVImportCommitResult,
  type CSVImportPreview,
} from "@/lib/patrakoshApi";

const SAMPLE_EXCEL_CSV =
  "\uFEFFClient Name,Mobile,WhatsApp,City,Sub-Agent,Vehicle No,Category,Make & Model,Fuel,Insurer,Policy Number,Policy Type,Start Date,Expiry Date,TP Expiry Date,IDV,NCB %,OD Premium,TP Premium,Gross Premium,Notes\n" +
  "Rahul Sharma,9811245678,9811245678,Delhi,Ramesh POSP,DL8CAF4921,Car,Hyundai Creta SX,Diesel,HDFC ERGO,2311204958120300,SAOD,03/12/2025,02/12/2026,02/12/2028,1140000,25,13966,0,16480,Prefers evening calls\n" +
  "Priya Nair,+91 98450-11223,,Bengaluru,Direct,KA01MJ7720,Scooter,Honda Activa 6G,Petrol,Go Digit,D112093481,Comprehensive,,15/12/2026,,58000,35,0,0,1690,Paid via UPI last year\n" +
  "Suresh Kulkarni,9820155443,9820155443,Pune,Direct,MH12TR8841,Truck,Tata Ace Gold,Diesel,New India Assurance,,Comprehensive,,25/11/2026,,420000,20,0,0,21850,Commercial GCV\n";

export default function ImportExportPage() {
  return (
    <AppShell>
      <ImportExportContent />
    </AppShell>
  );
}

function ImportExportContent() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [csvContent, setCsvContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<CSVImportPreview | null>(null);
  const [commitResult, setCommitResult] = useState<CSVImportCommitResult | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportFromDate, setExportFromDate] = useState("");
  const [exportToDate, setExportToDate] = useState("");

  if (user?.role !== "OWNER") {
    return (
      <div className="surface-card mx-auto flex max-w-xl flex-col items-center rounded-2xl p-6 text-center sm:p-8">
        <CrayonIllustration name="spot-owner-lock" size={88} />
        <h1 className="heading-tight mt-3 text-base font-bold text-[var(--text-primary)]">
          Owner Access Only
        </h1>
        <p className="prose-cap mt-1 text-xs text-[var(--text-secondary)]">
          Bulk CSV import and export are restricted to the Agency Owner to protect client records.
        </p>
        <Link
          href="/renewals"
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-interactive)] underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Renewals
        </Link>
      </div>
    );
  }

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_EXCEL_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "patrakosh-motor-import-template.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleSelectCSV = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("CSV exceeds 2 MB limit. Split large spreadsheets into smaller files.");
      event.target.value = "";
      return;
    }

    setIsPreviewing(true);
    setCommitResult(null);
    try {
      const text = await file.text();
      setCsvContent(text);
      setFileName(file.name);
      const res = await previewCSVImport(text);
      setPreview(res);
      toast.success(`Scanned ${res.totalRows} rows (${res.validCount} ready to import)`);
    } catch (err) {
      setPreview(null);
      toast.error(err instanceof Error ? err.message : "Failed to parse CSV");
    } finally {
      setIsPreviewing(false);
      event.target.value = "";
    }
  };

  const handleCommit = async () => {
    if (!csvContent || !preview || preview.validCount === 0 || isCommitting) return;
    setIsCommitting(true);
    const toastId = toast.loading(`Importing ${preview.validCount} valid rows…`);
    try {
      const res = await commitCSVImport(csvContent);
      setCommitResult(res);
      toast.success(
        `Imported ${res.policiesCreated} policies (${res.clientsCreated} new clients, ${res.vehiclesCreated} new vehicles)`,
        { id: toastId },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import commit failed", { id: toastId });
    } finally {
      setIsCommitting(false);
    }
  };

  const handleExportCSV = async () => {
    if (isExporting) return;
    if (exportFromDate && exportToDate && exportToDate < exportFromDate) {
      toast.error("Expiry To date cannot be earlier than From date.");
      return;
    }
    setIsExporting(true);
    try {
      await downloadRenewalsCSV({
        fromDate: exportFromDate || undefined,
        toDate: exportToDate || undefined,
      });
      toast.success("Downloaded renewals backup CSV");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link
            href="/staff"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Staff &amp; Settings
          </Link>
          <h1 className="heading-tight mt-1 text-lg font-bold text-[var(--text-primary)]">
            Excel / CSV Smart Migration &amp; Backup
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Save your existing Excel sheet as <strong>CSV UTF-8</strong> — Patrakosh normalizes
            Indian dates (<span className="font-mono">DD/MM/YYYY</span>), <span className="font-mono">+91</span>{" "}
            phones, RC numbers, and <span className="font-mono">₹</span> amounts automatically.
          </p>
        </div>
      </div>

      {/* Step 1 & 2 Controls */}
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <CrayonIllustration name="spot-csv-import" size={56} />
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Import Motor Policies from Excel CSV
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Dry-run preview checks every row before touching your database. Up to 2,000 rows per
                upload.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSample}
              className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Download className="h-4 w-4 text-slate-500" />
              Sample Template
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleSelectCSV}
              className="hidden"
            />
            <button
              type="button"
              disabled={isPreviewing}
              onClick={() => fileInputRef.current?.click()}
              className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
            >
              {isPreviewing ? (
                <PremiumSpinner className="h-4 w-4" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Select CSV File
            </button>
          </div>
        </div>
      </section>

      {/* Dry-run Preview Results */}
      {preview ? (
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Dry-Run Preview: <span className="font-mono text-xs">{fileName}</span>
              </h2>
              <p className="tabular-figures mt-0.5 text-xs text-[var(--text-secondary)]">
                Total: <strong>{preview.totalRows}</strong> · Ready:{" "}
                <strong className="text-[#059669]">{preview.validCount}</strong> · Errors:{" "}
                <strong className={preview.errorCount > 0 ? "text-[#dc2626]" : "text-slate-600"}>
                  {preview.errorCount}
                </strong>
              </p>
            </div>

            <button
              type="button"
              disabled={preview.validCount === 0 || isCommitting}
              onClick={() => void handleCommit()}
              className="pressable inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#059669] px-4 text-xs font-semibold text-white disabled:opacity-50"
            >
              {isCommitting ? (
                <PremiumSpinner className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Import {preview.validCount} Valid Rows
            </button>
          </div>

          {commitResult ? (
            <div className="rounded-xl border border-emerald-200 bg-[#ecfdf5] p-3 text-xs text-emerald-950">
              <p className="font-bold">Import completed safely</p>
              <p className="tabular-figures mt-1">
                Clients: {commitResult.clientsCreated} created, {commitResult.clientsMatched}{" "}
                matched · Vehicles: {commitResult.vehiclesCreated} created,{" "}
                {commitResult.vehiclesMatched} matched · Policies: {commitResult.policiesCreated}{" "}
                created, {commitResult.skippedDuplicates} duplicates skipped.
              </p>
            </div>
          ) : null}

          {preview.rowErrors.length > 0 ? (
            <div className="rounded-xl border border-red-200 bg-[#fef2f2] p-3">
              <p className="text-xs font-bold text-[#dc2626]">
                Rows needing correction ({preview.rowErrors.length} skipped automatically if you
                proceed)
              </p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-red-900">
                {preview.rowErrors.map((errItem) => (
                  <li key={`${errItem.rowNumber}-${errItem.message}`} className="tabular-figures">
                    <strong>Row {errItem.rowNumber}:</strong> {errItem.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.previewRows.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Vehicle</th>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2">Insurer</th>
                    <th className="px-3 py-2">Expiry</th>
                    <th className="px-3 py-2 text-right">Gross</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {preview.previewRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-3 py-2">
                        <span className="font-mono font-bold text-[var(--text-primary)]">
                          {formatVehiclePlate(row.registrationNumber, row.isUnregisteredNew)}
                        </span>
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          {formatCategoryLabel(row.vehicleCategory)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {row.clientFullName}
                        </p>
                        <p className="tabular-figures text-[11px] text-slate-500">
                          +91 {row.mobileNumber}
                        </p>
                      </td>
                      <td className="px-3 py-2">{row.insurerName}</td>
                      <td className="tabular-figures whitespace-nowrap px-3 py-2">
                        {formatIndianDate(row.policyExpiryDate)}
                      </td>
                      <td className="tabular-figures whitespace-nowrap px-3 py-2 text-right font-semibold">
                        {formatINR(row.grossPremiumInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Owner-Only Streaming CSV Backup Export */}
      <section className="surface-card space-y-3 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Owner-Only CSV Backup Export
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Streams full or date-filtered policies directly as an Excel-safe UTF-8 CSV (no
              10,000-row cap; audited &amp; blocked for Staff accounts).
            </p>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportCSV()}
            className="pressable btn-secondary-hover inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--brand-primary)] bg-white px-4 text-xs font-semibold text-[var(--brand-primary)] disabled:opacity-60"
          >
            {isExporting ? <PremiumSpinner className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            {exportFromDate || exportToDate ? "Export Filtered CSV" : "Export Full Backup CSV"}
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          <div>
            <label
              htmlFor="exp-from"
              className="block text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Expiry From (optional)
            </label>
            <input
              id="exp-from"
              type="date"
              value={exportFromDate}
              onChange={(e) => setExportFromDate(e.target.value)}
              className="tabular-figures mt-1 min-h-10 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-xs text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="exp-to"
              className="block text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Expiry To (optional)
            </label>
            <input
              id="exp-to"
              type="date"
              min={exportFromDate || undefined}
              value={exportToDate}
              onChange={(e) => setExportToDate(e.target.value)}
              className="tabular-figures mt-1 min-h-10 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-xs text-[var(--text-primary)]"
            />
          </div>
          {exportFromDate || exportToDate ? (
            <button
              type="button"
              onClick={() => {
                setExportFromDate("");
                setExportToDate("");
              }}
              className="pressable btn-ghost-hover min-h-10 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Clear dates
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
