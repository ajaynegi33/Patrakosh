"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Download,
  FolderLock,
  Lock,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { SelectField } from "@/components/Dropdown";
import { HumanAvatar } from "@/components/HumanAvatar";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { VehicleIcon } from "@/components/VehicleIcon";
import { formatINR, INDIAN_MOTOR_INSURERS } from "@/lib/indianFormat";
import {
  DEMO_IMPORT_PREVIEW_ROWS,
  DEMO_POLICIES,
  DEMO_STAFF_ACCOUNTS,
  type DemoRenewalItem,
} from "./demoData";

interface DemoClientsTabProps {
  onOpenRenewal: (item: DemoRenewalItem, tab: "remind" | "docs") => void;
}

export function DemoClientsTab({ onOpenRenewal }: DemoClientsTabProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = DEMO_POLICIES.filter(
    (c) =>
      !q ||
      c.clientName.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q) ||
      c.registrationNumber.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
            Client Directory
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Every client’s vehicles, renewal value, and private KYC documents in one 360° profile.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search sample clients"
            placeholder="Search client, city, plate…"
            className="min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white py-1.5 pr-3 pl-9 text-base text-[var(--text-primary)] sm:text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {visible.map((client) => (
          <div
            key={client.id}
            className="surface-card flex flex-col justify-between gap-3 rounded-xl p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <HumanAvatar name={client.clientName} seed={client.id} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {client.clientName}
                  </p>
                  <p className="tabular-figures truncate text-xs text-[var(--text-secondary)]">
                    {client.mobileNumber} · {client.city}
                  </p>
                </div>
              </div>
              <span className="tabular-figures shrink-0 text-sm font-bold text-[var(--text-primary)]">
                {formatINR(client.grossPremiumInr)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-canvas)] p-2.5">
              <VehicleIcon
                category={client.vehicleCategory}
                makeAndModel={client.makeAndModel}
                fuelType={client.fuelType}
                subtype={client.vehicleSubtype}
                size={30}
                framed={false}
              />
              <IndianNumberPlate
                registrationNumber={client.registrationNumber}
                category={client.vehicleCategory}
                fuelType={client.fuelType}
                size="sm"
              />
              <span className="truncate text-xs text-[var(--text-secondary)]">
                {client.makeAndModel}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-interactive)]">
                <FolderLock className="h-3.5 w-3.5" aria-hidden="true" />
                {client.documents.length} private docs
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenRenewal(client, "docs")}
                  className="pressable btn-secondary-hover min-h-8 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Open Docs
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRenewal(client, "remind")}
                  className="pressable btn-primary-hover min-h-8 rounded-lg bg-[var(--brand-primary)] px-2.5 text-xs font-semibold text-white"
                >
                  View Renewal
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DemoNewPolicyTab() {
  const [plate, setPlate] = useState("MH 01 DE 4521");
  const [insurer, setInsurer] = useState("HDFC ERGO");
  const [policyType, setPolicyType] = useState("COMPREHENSIVE");
  const [ncb, setNcb] = useState("25");
  const [premium, setPremium] = useState("19450");

  const handlePreviewSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Sample policy preview ready", {
      description: `${plate} (${insurer}) — in your live Patrakosh desk, this saves to your Renewals Desk in under 20 seconds.`,
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
          Add Motor Policy
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Quick entry built for Indian motor agents — auto-formats number plates and tracks OD, TP, and NCB cleanly.
        </p>
      </div>

      <form
        onSubmit={handlePreviewSave}
        className="surface-card grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2 sm:p-5"
      >
        <div>
          <label
            htmlFor="demo-new-plate"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Vehicle Registration Number
          </label>
          <input
            id="demo-new-plate"
            type="text"
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 font-mono text-sm font-semibold text-[var(--text-primary)]"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-[var(--text-primary)]">
            Insurance Company
          </span>
          <div className="mt-1">
            <SelectField
              ariaLabel="Sample insurer"
              value={insurer}
              onChange={setInsurer}
              options={INDIAN_MOTOR_INSURERS.slice(0, 8).map((name) => ({
                value: name,
                label: name,
              }))}
              className="min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-sm font-medium text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-[var(--text-primary)]">
            Policy Type
          </span>
          <div className="mt-1 grid grid-cols-3 gap-1.5">
            {[
              { value: "COMPREHENSIVE", label: "Comprehensive" },
              { value: "SAOD", label: "Own Damage" },
              { value: "TP_ONLY", label: "Third-Party" },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPolicyType(opt.value)}
                className={`min-h-10 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                  policyType === opt.value
                    ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]"
                    : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="demo-new-ncb"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Current NCB %
            </label>
            <input
              id="demo-new-ncb"
              type="text"
              value={ncb}
              onChange={(e) => setNcb(e.target.value)}
              className="tabular-figures mt-1 min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="demo-new-premium"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Gross Premium (₹)
            </label>
            <input
              id="demo-new-premium"
              type="text"
              value={premium}
              onChange={(e) => setPremium(e.target.value)}
              className="tabular-figures mt-1 min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 sm:col-span-2">
          <div className="flex items-center gap-2">
            <IndianNumberPlate
              registrationNumber={plate.replace(/\s+/g, "") || "MH01DE4521"}
              category="4W_PRIVATE"
              fuelType="PETROL"
              size="sm"
            />
            <span className="text-xs text-[var(--text-secondary)]">
              Live HSRP plate preview
            </span>
          </div>

          <button
            type="submit"
            className="pressable btn-primary-hover inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Save Sample Policy
          </button>
        </div>
      </form>
    </div>
  );
}

export function DemoImportExportTab() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
            Import / Export Excel
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Owner-only workspace · Preview every row before saving, or download your full renewals book anytime.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#fff7e6] px-2.5 py-1 text-xs font-semibold text-[#9a3412] ring-1 ring-inset ring-[#fed7aa]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Owner Access Only
        </span>
      </div>

      <div className="surface-card space-y-4 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <CrayonIllustration name="spot-csv-import" size={56} />
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Scanned 3 sample rows · 3 ready to import
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Zero duplicates · Plates and expiry dates verified automatically before saving.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                toast.success("Sample Excel upload verified", {
                  description: "In your real desk, 3 rows would be added straight to Renewals.",
                })
              }
              className="pressable btn-primary-hover inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import 3 Valid Rows
            </button>
            <button
              type="button"
              onClick={() =>
                toast.success("Owner Excel export ready", {
                  description: "Only Agency Owners can download the complete client & renewals sheet.",
                })
              }
              className="pressable btn-secondary-hover inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download Full Excel
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[var(--surface-canvas)] text-[11px] font-semibold text-[var(--text-secondary)] uppercase">
              <tr>
                <th className="px-3 py-2">Client</th>
                <th className="px-3 py-2">Vehicle</th>
                <th className="px-3 py-2">Insurer</th>
                <th className="px-3 py-2">Expiry</th>
                <th className="px-3 py-2 text-right">Premium</th>
                <th className="px-3 py-2">Check</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
              {DEMO_IMPORT_PREVIEW_ROWS.map((row) => (
                <tr key={row.rowNum}>
                  <td className="px-3 py-2.5 font-semibold text-[var(--text-primary)]">
                    {row.clientName}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {row.plate}
                    </span>{" "}
                    · {row.vehicle}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--text-secondary)]">{row.insurer}</td>
                  <td className="tabular-figures px-3 py-2.5 text-[var(--text-secondary)]">
                    {row.expiry}
                  </td>
                  <td className="tabular-figures px-3 py-2.5 text-right font-semibold text-[var(--text-primary)]">
                    {formatINR(row.premiumInr)}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Valid
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function DemoStaffSecurityTab() {
  const [staffActive, setStaffActive] = useState(true);

  const handleToggleStaff = () => {
    setStaffActive((prev) => {
      const next = !prev;
      toast.success(
        next
          ? "Reactivated Ramesh Verma"
          : "Deactivated Ramesh Verma · Signed out from all devices",
      );
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
          Staff &amp; Security
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Let office staff send renewals without exposing your full Excel book — and revoke access in one tap.
        </p>
      </div>

      <div className="surface-card space-y-3 rounded-xl p-4 sm:p-5">
        <div className="flex items-center gap-3 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5]/75 p-3">
          <CrayonIllustration name="spot-owner-lock" size={44} />
          <p className="text-xs leading-relaxed text-[#064e3b]">
            <span className="font-semibold">Owner protection active:</span> Staff accounts can view
            assigned renewals and send ₹0 WhatsApp reminders, but bulk Excel exports stay locked to
            the Agency Owner.
          </p>
        </div>

        <ul role="list" className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-white">
          {DEMO_STAFF_ACCOUNTS.map((member) => {
            const isOwner = member.role === "OWNER";
            const active = isOwner ? true : staffActive;
            return (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <HumanAvatar name={member.fullName} seed={member.id} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {member.fullName}
                      </p>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                          isOwner
                            ? "bg-[#ecfdf5] text-[#047857]"
                            : active
                              ? "bg-zinc-100 text-zinc-700"
                              : "bg-[#fef2f2] text-[#dc2626]"
                        }`}
                      >
                        {isOwner ? "OWNER" : active ? "STAFF · ACTIVE" : "DEACTIVATED"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {member.permissionNote}
                    </p>
                  </div>
                </div>

                {isOwner ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Primary Owner
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleStaff}
                    className={`pressable inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                      active
                        ? "btn-danger-hover border-red-200 bg-[#fef2f2] text-[#dc2626]"
                        : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-primary)]"
                    }`}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {active ? "Deactivate & Sign Out" : "Reactivate Staff"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
