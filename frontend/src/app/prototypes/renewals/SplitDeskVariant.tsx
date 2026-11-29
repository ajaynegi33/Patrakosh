"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  FileText,
  MessageCircle,
  Phone,
  RefreshCw,
} from "lucide-react";
import {
  buildWhatsAppReminderText,
  buildWhatsAppRenewalURL,
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
  pluralize,
  type WhatsAppLanguage,
} from "@/lib/indianFormat";
import { EmptyRenewalsState } from "./EmptyRenewalsState";
import { getUrgencyPill, type VariantSharedProps } from "./LedgerVariant";
import type { PrototypeRenewalItem } from "./fixtures";

export function SplitDeskVariant({
  summary,
  items,
  activeWindow,
  onChangeWindow,
  onOpenPolicy,
  onQuickWhatsApp,
  onQuickStatusChange,
  onSaveFollowupNote,
}: VariantSharedProps) {
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null);
  const [waLanguage, setWaLanguage] = useState<WhatsAppLanguage>("hinglish");
  const [noteDraftById, setNoteDraftById] = useState<Record<string, string>>({});

  const selectedItem: PrototypeRenewalItem | null =
    items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  const activeNoteValue = selectedItem
    ? (noteDraftById[selectedItem.id] ?? selectedItem.followupNotes)
    : "";

  return (
    <div className="space-y-3">
      {/* Slim command KPI bar */}
      <section
        aria-label="Desk KPI summary"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2.5"
      >
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Urgent ≤7d</span>
            <p className="tabular-figures text-base font-bold text-[#dc2626]">
              {new Intl.NumberFormat("en-IN").format(summary.expiringIn7DaysCount)}
            </p>
          </div>
          <div className="h-7 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
          <div>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Break-in</span>
            <p className="tabular-figures text-base font-bold text-[#b45309]">
              {new Intl.NumberFormat("en-IN").format(summary.lapsedBreakInCount)}
            </p>
          </div>
          <div className="h-7 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
          <div>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Month Pipeline
            </span>
            <p className="tabular-figures text-base font-bold text-[var(--brand-primary)]">
              {formatINR(summary.currentMonthRenewalPipelineInr)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Desk windows">
          {[
            { key: "all", label: "All" },
            { key: "7d", label: "≤7d" },
            { key: "30d", label: "30d" },
            { key: "lapsed", label: "Lapsed" },
          ].map((tab) => {
            const active = activeWindow === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeWindow(tab.key)}
                className={`pressable min-h-9 rounded-lg px-2.5 text-xs font-semibold ${
                  active
                    ? "bg-[var(--brand-primary)] text-white"
                    : "bg-slate-100 text-[var(--text-secondary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {items.length === 0 ? (
        <EmptyRenewalsState />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(360px,430px)] lg:items-start">
          {/* Left Queue Rail (0ms selection switch) */}
          <div
            role="list"
            aria-label="Renewal queue list"
            className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white"
          >
            {items.map((item) => {
              const urgency = getUrgencyPill(item);
              const isSelected = selectedItem?.id === item.id;

              return (
                <div
                  key={item.id}
                  role="listitem"
                  className={`flex items-start justify-between gap-2.5 p-3 ${
                    isSelected ? "bg-blue-50/70 ring-1 ring-inset ring-blue-200" : "bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        onOpenPolicy(item);
                      }
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-[var(--brand-primary)]">
                        {formatVehiclePlate(item.vehicleRegistrationNumber, item.isUnregisteredNew)}
                      </span>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${urgency.className}`}
                      >
                        {urgency.label}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-500">
                        {formatIndianDate(item.policyExpiryDate)}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-sm font-semibold text-[var(--text-primary)]">
                      {item.clientFullName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {item.makeAndModel} · {item.insurerName}
                    </p>
                  </button>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="tabular-figures whitespace-nowrap text-sm font-bold text-[var(--text-primary)]">
                      {formatINR(item.grossPremiumInr)}
                    </span>
                    <div className="flex items-center gap-1 lg:hidden">
                      <a
                        href={buildWhatsAppRenewalURL({
                          mobileNumber: item.clientMobileNumber,
                          whatsappNumber: item.clientWhatsappNumber,
                          clientFullName: item.clientFullName,
                          registrationNumber: item.vehicleRegistrationNumber,
                          isUnregisteredNew: item.isUnregisteredNew,
                          makeAndModel: item.makeAndModel,
                          policyExpiryDate: item.policyExpiryDate,
                          insurerName: item.insurerName,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onQuickWhatsApp(item)}
                        aria-label={`WhatsApp ${item.clientFullName}`}
                        className="pressable flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-[#16a34a] text-white"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenPolicy(item)}
                        aria-label={`Open ${item.vehicleRegistrationNumber}`}
                        className="pressable flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-600"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <span className="hidden text-[11px] font-medium text-slate-500 lg:inline">
                      {item.renewalStatus.replace("_", " ")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Sticky Inspector Pane (Desktop >=1024px) */}
          {selectedItem ? (
            <aside
              aria-label="Selected policy inspector"
              className="hidden rounded-xl border border-[var(--border-subtle)] bg-white p-4 lg:sticky lg:top-16 lg:block"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-[var(--brand-primary)]">
                      {formatVehiclePlate(
                        selectedItem.vehicleRegistrationNumber,
                        selectedItem.isUnregisteredNew,
                      )}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {formatCategoryLabel(selectedItem.vehicleCategory)}
                    </span>
                  </div>
                  <h3 className="heading-tight mt-1.5 break-words text-base font-bold text-[var(--text-primary)]">
                    {selectedItem.clientFullName}
                  </h3>
                  <p className="tabular-figures mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    +91 {selectedItem.clientMobileNumber}
                  </p>
                </div>
                <select
                  aria-label="Update renewal status"
                  value={selectedItem.renewalStatus}
                  onChange={(e) =>
                    onQuickStatusChange(
                      selectedItem.id,
                      e.target.value as PrototypeRenewalItem["renewalStatus"],
                    )
                  }
                  className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="PENDING">Pending</option>
                  <option value="CONTACTED">Contacted</option>
                  <option value="QUOTE_SENT">Quote Sent</option>
                  <option value="RENEWED">Renewed</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">Expiry Date</dt>
                  <dd className="tabular-figures mt-0.5 font-semibold text-[var(--text-primary)]">
                    {formatIndianDate(selectedItem.policyExpiryDate)}
                  </dd>
                  {selectedItem.thirdPartyExpiryDate ? (
                    <dd className="tabular-figures text-[11px] text-slate-500">
                      TP: {formatIndianDate(selectedItem.thirdPartyExpiryDate)}
                    </dd>
                  ) : null}
                </div>
                <div className="rounded-lg bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">NCB Progression</dt>
                  <dd className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--brand-primary)]">
                    {selectedItem.noClaimBonusPercent}%
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="text-[#059669]">{selectedItem.suggestedNextNcbPercent}%</span>
                  </dd>
                  <dd className="text-[11px] text-slate-500">
                    {formatPolicyTypeLabel(selectedItem.policyType)}
                  </dd>
                </div>
              </dl>

              {selectedItem.policyNumber ? (
                <p className="mt-2.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-slate-600 [overflow-wrap:anywhere]">
                  Policy: {selectedItem.policyNumber}
                </p>
              ) : null}

              {/* Inline WhatsApp template switcher */}
              <div className="mt-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900">WhatsApp (₹0)</span>
                  <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px]">
                    {(["hinglish", "english", "hindi"] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setWaLanguage(lang)}
                        className={`rounded-md px-2 py-0.5 font-medium capitalize ${
                          waLanguage === lang
                            ? "bg-[var(--brand-primary)] text-white"
                            : "text-slate-600"
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-emerald-950">
                  {buildWhatsAppReminderText({
                    mobileNumber: selectedItem.clientMobileNumber,
                    whatsappNumber: selectedItem.clientWhatsappNumber,
                    clientFullName: selectedItem.clientFullName,
                    registrationNumber: selectedItem.vehicleRegistrationNumber,
                    isUnregisteredNew: selectedItem.isUnregisteredNew,
                    makeAndModel: selectedItem.makeAndModel,
                    policyExpiryDate: selectedItem.policyExpiryDate,
                    insurerName: selectedItem.insurerName,
                    language: waLanguage,
                  })}
                </p>
                <a
                  href={buildWhatsAppRenewalURL({
                    mobileNumber: selectedItem.clientMobileNumber,
                    whatsappNumber: selectedItem.clientWhatsappNumber,
                    clientFullName: selectedItem.clientFullName,
                    registrationNumber: selectedItem.vehicleRegistrationNumber,
                    isUnregisteredNew: selectedItem.isUnregisteredNew,
                    makeAndModel: selectedItem.makeAndModel,
                    policyExpiryDate: selectedItem.policyExpiryDate,
                    insurerName: selectedItem.insurerName,
                    language: waLanguage,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onQuickWhatsApp(selectedItem)}
                  className="pressable mt-2.5 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  Send WhatsApp Reminder
                </a>
              </div>

              {/* Inline Follow-up Note Editor */}
              <div className="mt-3">
                <label
                  htmlFor="inspector-followup-note"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Call / Follow-up Note
                </label>
                <textarea
                  id="inspector-followup-note"
                  rows={2}
                  value={activeNoteValue}
                  onChange={(e) =>
                    setNoteDraftById((prev) => ({ ...prev, [selectedItem.id]: e.target.value }))
                  }
                  placeholder="Add call summary or quote commitment…"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[var(--text-primary)]"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <FileText className="h-3.5 w-3.5" />
                    {pluralize(selectedItem.documentCount, "doc", "docs")} in R2
                  </span>
                  <button
                    type="button"
                    onClick={() => onSaveFollowupNote(selectedItem.id, activeNoteValue)}
                    className="pressable inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save Note
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenPolicy(selectedItem)}
                className="pressable mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
              >
                <RefreshCw className="h-4 w-4 text-amber-300" />
                1-Click Renew Policy ({formatINR(selectedItem.grossPremiumInr)})
              </button>
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
