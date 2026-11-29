"use client";

import { CalendarClock, CarFront, FileText, MessageCircle, Phone, RefreshCw } from "lucide-react";
import {
  buildWhatsAppRenewalURL,
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
  pluralize,
} from "@/lib/indianFormat";
import { EmptyRenewalsState } from "./EmptyRenewalsState";
import { getUrgencyPill, type VariantSharedProps } from "./LedgerVariant";
import type { PrototypeRenewalItem } from "./fixtures";

function getUrgencyRailColor(bucket: PrototypeRenewalItem["urgencyBucket"]): string {
  switch (bucket) {
    case "LAPSED_NCB_LOST":
      return "bg-rose-800";
    case "LAPSED_BREAK_IN":
    case "URGENT_7D":
      return "bg-[#dc2626]";
    case "UPCOMING_30D":
      return "bg-[#d97706]";
    default:
      return "bg-[#059669]";
  }
}

export function FieldCardsVariant({
  summary,
  items,
  activeWindow,
  onChangeWindow,
  onOpenPolicy,
  onQuickWhatsApp,
}: VariantSharedProps) {
  return (
    <div className="space-y-4">
      {/* Bento KPI grid tuned for 320px thumb scannability */}
      <section aria-label="Field KPI summary" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onChangeWindow("7d")}
          className="pressable rounded-xl border border-red-200 bg-[#fef2f2] p-3 text-left"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-red-700">
            Expiring ≤7d
          </span>
          <p className="tabular-figures mt-1 text-2xl font-bold text-[#dc2626]">
            {new Intl.NumberFormat("en-IN").format(summary.expiringIn7DaysCount)}
          </p>
          <span className="text-[11px] font-medium text-red-800/80">Tap to focus urgent</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeWindow("lapsed")}
          className="pressable rounded-xl border border-amber-200 bg-[#fffbeb] p-3 text-left"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            Break-in Lapsed
          </span>
          <p className="tabular-figures mt-1 text-2xl font-bold text-[#b45309]">
            {new Intl.NumberFormat("en-IN").format(summary.lapsedBreakInCount)}
          </p>
          <span className="text-[11px] font-medium text-amber-900/80">NCB saveable (&lt;90d)</span>
        </button>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            This Month
          </span>
          <p className="tabular-figures mt-1 text-lg font-bold text-[var(--brand-primary)] sm:text-2xl">
            {formatINR(summary.currentMonthRenewalPipelineInr)}
          </p>
          <span className="tabular-figures text-[11px] text-slate-500">
            {summary.currentMonthRenewedCount} renewed · {summary.currentMonthPendingCount} pending
          </span>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Active Fleet
          </span>
          <p className="tabular-figures mt-1 text-2xl font-bold text-[var(--text-primary)]">
            {new Intl.NumberFormat("en-IN").format(summary.activePolicies)}
          </p>
          <span className="text-[11px] text-slate-500">
            {pluralize(summary.totalVehicles, "vehicle", "vehicles")}
          </span>
        </div>
      </section>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Renewal filters">
          {[
            { key: "all", label: "All Due" },
            { key: "7d", label: "Urgent 7d" },
            { key: "30d", label: "30 Days" },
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
                className={`pressable min-h-10 rounded-full border px-3.5 text-xs font-semibold ${
                  active
                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                    : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="tabular-figures text-xs text-[var(--text-secondary)]">
          {pluralize(items.length, "policy", "policies")}
        </span>
      </div>

      {/* Field Cards Grid */}
      {items.length === 0 ? (
        <EmptyRenewalsState />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const urgency = getUrgencyPill(item);
            const visibleAddons = item.addons.slice(0, 3);
            const extraCount = Math.max(0, item.addons.length - visibleAddons.length);

            return (
              <article
                key={item.id}
                className="hover-card relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors duration-150"
              >
                {/* Left urgency color rail */}
                <span
                  className={`absolute inset-y-0 left-0 w-1.5 ${getUrgencyRailColor(item.urgencyBucket)}`}
                  aria-hidden="true"
                />

                <div className="flex flex-1 flex-col p-3.5 pl-4">
                  {/* Top row: Indian Number Plate + Urgency Pill */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="inline-flex min-w-0 items-center gap-1.5 rounded-md border-2 border-slate-800/85 bg-white px-2 py-0.5 shadow-xs">
                      <span className="text-[9px] font-bold uppercase text-blue-700">IND</span>
                      <span className="truncate font-mono text-xs font-extrabold tracking-wider text-slate-900">
                        {formatVehiclePlate(item.vehicleRegistrationNumber, item.isUnregisteredNew)}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${urgency.className}`}
                    >
                      {urgency.label}
                    </span>
                  </div>

                  {/* Client & Vehicle identity */}
                  <div className="mt-2.5 min-w-0">
                    <h3 className="break-words text-base font-bold text-[var(--text-primary)]">
                      {item.clientFullName}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <CarFront className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate" title={item.makeAndModel}>
                        {item.makeAndModel}
                      </span>
                    </p>
                  </div>

                  {/* Key metrics box */}
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-canvas)] p-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Expiry
                      </span>
                      <p className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        {formatIndianDate(item.policyExpiryDate)}
                      </p>
                      {item.thirdPartyExpiryDate ? (
                        <p className="tabular-figures text-[11px] text-slate-500">
                          TP: {formatIndianDate(item.thirdPartyExpiryDate)}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Last Gross
                      </span>
                      <p className="tabular-figures mt-0.5 text-sm font-bold text-[var(--brand-primary)]">
                        {formatINR(item.grossPremiumInr)}
                      </p>
                      <p className="tabular-figures text-[11px] text-emerald-700">
                        NCB {item.noClaimBonusPercent}% → {item.suggestedNextNcbPercent}%
                      </p>
                    </div>
                  </div>

                  {/* Insurer, category, add-ons */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {formatCategoryLabel(item.vehicleCategory)}
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {formatPolicyTypeLabel(item.policyType)}
                    </span>
                    <span className="truncate font-medium text-slate-600" title={item.insurerName}>
                      {item.insurerName}
                    </span>
                  </div>

                  {visibleAddons.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {visibleAddons.map((tag) => (
                        <span
                          key={tag}
                          className="shrink-0 whitespace-nowrap rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-800"
                        >
                          {tag}
                        </span>
                      ))}
                      {extraCount > 0 ? (
                        <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          +{extraCount}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {item.followupNotes ? (
                    <p className="mt-2 line-clamp-2 whitespace-pre-line text-xs text-[var(--text-secondary)]">
                      {item.followupNotes}
                    </p>
                  ) : null}

                  {/* Thumb-friendly 44px action bar */}
                  <div className="mt-auto flex items-center gap-2 pt-3.5">
                    <a
                      href={`tel:+91${item.clientMobileNumber}`}
                      aria-label={`Call ${item.clientFullName}`}
                      className="pressable flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white text-slate-700"
                    >
                      <Phone className="h-4 w-4" />
                    </a>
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
                      className="pressable inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#16a34a] px-3 text-xs font-semibold text-white"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenPolicy(item)}
                      className="pressable inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      Renew
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">{item.subAgentName || "Direct"}</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <FileText className="h-3 w-3" />
                      {pluralize(item.documentCount, "doc", "docs")}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
