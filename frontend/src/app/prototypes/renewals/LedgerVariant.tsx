"use client";

import { AlertTriangle, CheckCircle2, FileText, MessageCircle, RefreshCw } from "lucide-react";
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
import type { PrototypeDashboardSummary, PrototypeRenewalItem } from "./fixtures";

export interface VariantSharedProps {
  summary: PrototypeDashboardSummary;
  items: PrototypeRenewalItem[];
  activeWindow: string;
  onChangeWindow: (windowKey: string) => void;
  onOpenPolicy: (policy: PrototypeRenewalItem) => void;
  onQuickWhatsApp: (policy: PrototypeRenewalItem) => void;
  onQuickStatusChange: (policyId: string, nextStatus: PrototypeRenewalItem["renewalStatus"]) => void;
  onSaveFollowupNote: (policyId: string, note: string) => void;
}

export function getUrgencyPill(item: PrototypeRenewalItem): { label: string; className: string } {
  if (item.urgencyBucket === "LAPSED_NCB_LOST") {
    return {
      label: `Lapsed ${Math.abs(item.daysRemaining)}d · NCB Lost`,
      className: "bg-rose-100 text-rose-900",
    };
  }
  if (item.urgencyBucket === "LAPSED_BREAK_IN") {
    return {
      label: `Break-in ${Math.abs(item.daysRemaining)}d`,
      className: "bg-[#fef2f2] text-[#dc2626] ring-1 ring-inset ring-red-200",
    };
  }
  if (item.urgencyBucket === "URGENT_7D") {
    return {
      label: item.daysRemaining === 0 ? "Expires today" : `${pluralize(item.daysRemaining, "day", "days")} left`,
      className: "bg-[#fef2f2] text-[#dc2626]",
    };
  }
  if (item.urgencyBucket === "UPCOMING_30D") {
    return {
      label: `${pluralize(item.daysRemaining, "day", "days")} left`,
      className: "bg-[#fffbeb] text-[#b45309]",
    };
  }
  return {
    label: `${pluralize(item.daysRemaining, "day", "days")} left`,
    className: "bg-[#ecfdf5] text-[#059669]",
  };
}

export function LedgerVariant({
  summary,
  items,
  activeWindow,
  onChangeWindow,
  onOpenPolicy,
  onQuickWhatsApp,
  onQuickStatusChange,
}: VariantSharedProps) {
  const monthTotal = summary.currentMonthRenewedCount + summary.currentMonthPendingCount;
  const renewedPct = monthTotal > 0 ? Math.round((summary.currentMonthRenewedCount / monthTotal) * 100) : 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Compact hairline KPI strip */}
      <section
        aria-label="Morning KPI summary"
        className="grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white sm:grid-cols-4 sm:divide-y-0"
      >
        <div className="min-w-0 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Urgent ≤7d
          </p>
          <p className="tabular-figures mt-1 text-xl font-bold text-[#dc2626]">
            {new Intl.NumberFormat("en-IN").format(summary.expiringIn7DaysCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {pluralize(summary.lapsedBreakInCount, "break-in", "break-ins")}
          </p>
        </div>
        <div className="min-w-0 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Next 8–30d
          </p>
          <p className="tabular-figures mt-1 text-xl font-bold text-[#b45309]">
            {new Intl.NumberFormat("en-IN").format(summary.expiringIn8To30DaysCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {pluralize(summary.followupsDueTodayCount, "call due today", "calls due today")}
          </p>
        </div>
        <div className="min-w-0 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Month Pipeline
          </p>
          <p className="tabular-figures mt-1 text-lg font-bold text-[var(--brand-primary)] sm:text-xl">
            {formatINR(summary.currentMonthRenewalPipelineInr)}
          </p>
          <p className="tabular-figures mt-0.5 text-[11px] text-slate-500">
            {renewedPct}% renewed ({summary.currentMonthRenewedCount}/{monthTotal})
          </p>
        </div>
        <div className="min-w-0 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Active Book
          </p>
          <p className="tabular-figures mt-1 text-xl font-bold text-[var(--text-primary)]">
            {new Intl.NumberFormat("en-IN").format(summary.activePolicies)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {pluralize(summary.totalClients, "client", "clients")}
          </p>
        </div>
      </section>

      {/* Crisp 0ms filter rail */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Expiry windows">
          {[
            { key: "all", label: "All Due" },
            { key: "7d", label: "≤7 Days" },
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
                className={`pressable min-h-10 rounded-lg border px-3 text-xs font-semibold ${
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
        <span className="tabular-figures text-xs font-medium text-[var(--text-secondary)]">
          Showing {pluralize(items.length, "policy", "policies")}
        </span>
      </div>

      {/* Semantic @container responsive table (modern-web-guidance: responsive-table) */}
      {items.length === 0 ? (
        <EmptyRenewalsState />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="ledger-renewals-caption"
          className="ledger-table-wrapper rounded-xl border border-[var(--border-subtle)] bg-white"
        >
          <table className="ledger-table">
            <caption id="ledger-renewals-caption" className="sr-only">
              Motor insurance renewals operational ledger
            </caption>
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                  Vehicle &amp; Client
                </th>
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                  Insurer &amp; Policy
                </th>
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                  Expiry &amp; NCB
                </th>
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5 text-right">
                  Premium
                </th>
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                  Status
                </th>
                <th scope="col" className="border-b border-[var(--border-subtle)] px-3 py-2.5 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {items.map((item) => {
                const urgency = getUrgencyPill(item);
                const visibleAddons = item.addons.slice(0, 2);
                const extraAddonCount = Math.max(0, item.addons.length - visibleAddons.length);

                return (
                  <tr key={item.id} className="hover-card transition-colors duration-150">
                    <th scope="row" className="px-3 py-2.5 font-normal align-top">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="shrink-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs font-bold text-[var(--brand-primary)]">
                              {formatVehiclePlate(item.vehicleRegistrationNumber, item.isUnregisteredNew)}
                            </span>
                            <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {formatCategoryLabel(item.vehicleCategory)}
                            </span>
                          </div>
                          <p
                            className="mt-1 break-words text-sm font-semibold text-[var(--text-primary)]"
                            title={item.clientFullName}
                          >
                            {item.clientFullName}
                          </p>
                          <p className="tabular-figures text-xs text-[var(--text-secondary)]">
                            +91 {item.clientMobileNumber}
                            {item.subAgentName ? ` · ${item.subAgentName}` : ""}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500" title={item.makeAndModel}>
                            {item.makeAndModel}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold md:hidden ${urgency.className}`}
                        >
                          {urgency.label}
                        </span>
                      </div>
                    </th>

                    <td data-label="Insurer" className="px-3 py-2.5 align-top">
                      <div className="min-w-0 max-w-[240px] text-right md:text-left">
                        <p className="break-words text-xs font-semibold text-[var(--text-primary)]">
                          {item.insurerName}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {formatPolicyTypeLabel(item.policyType)}
                        </p>
                        {item.policyNumber ? (
                          <p
                            className="mt-0.5 font-mono text-[11px] text-slate-500 [overflow-wrap:anywhere]"
                            title={item.policyNumber}
                          >
                            {item.policyNumber}
                          </p>
                        ) : null}
                        {visibleAddons.length > 0 ? (
                          <div className="mt-1 flex flex-wrap justify-end gap-1 md:justify-start">
                            {visibleAddons.map((tag) => (
                              <span
                                key={tag}
                                className="shrink-0 whitespace-nowrap rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-800"
                              >
                                {tag}
                              </span>
                            ))}
                            {extraAddonCount > 0 ? (
                              <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                +{extraAddonCount}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </td>

                    <td data-label="Expiry" className="px-3 py-2.5 align-top">
                      <div className="min-w-0 text-right md:text-left">
                        <p className="tabular-figures whitespace-nowrap text-xs font-semibold text-[var(--text-primary)]">
                          {formatIndianDate(item.policyExpiryDate)}
                        </p>
                        <span
                          className={`mt-1 hidden whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold md:inline-flex ${urgency.className}`}
                        >
                          {urgency.label}
                        </span>
                        <p className="tabular-figures mt-1 whitespace-nowrap text-[11px] text-slate-500">
                          NCB {item.noClaimBonusPercent}% → {item.suggestedNextNcbPercent}%
                        </p>
                        {item.thirdPartyExpiryDate ? (
                          <p className="tabular-figures whitespace-nowrap text-[11px] text-slate-500">
                            TP: {formatIndianDate(item.thirdPartyExpiryDate)}
                          </p>
                        ) : null}
                      </div>
                    </td>

                    <td data-label="Premium" className="px-3 py-2.5 text-right align-top">
                      <div className="min-w-0">
                        <p className="tabular-figures whitespace-nowrap text-sm font-bold text-[var(--text-primary)]">
                          {formatINR(item.grossPremiumInr)}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-slate-500">
                          <FileText className="h-3 w-3 shrink-0" />
                          {pluralize(item.documentCount, "doc", "docs")}
                        </p>
                      </div>
                    </td>

                    <td data-label="Status" className="px-3 py-2.5 align-top">
                      <select
                        aria-label={`Renewal status for ${item.vehicleRegistrationNumber}`}
                        value={item.renewalStatus}
                        onChange={(e) =>
                          onQuickStatusChange(
                            item.id,
                            e.target.value as PrototypeRenewalItem["renewalStatus"],
                          )
                        }
                        className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="PENDING">Pending</option>
                        <option value="CONTACTED">Contacted</option>
                        <option value="QUOTE_SENT">Quote Sent</option>
                        <option value="RENEWED">Renewed</option>
                        <option value="LOST">Lost</option>
                      </select>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="flex w-full items-center justify-end gap-1.5">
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
                          aria-label={`Send WhatsApp reminder to ${item.clientFullName}`}
                          className="pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
                        >
                          <MessageCircle className="h-4 w-4 shrink-0" />
                          <span className="sm:hidden lg:inline">WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenPolicy(item)}
                          className="pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
                        >
                          {item.renewalStatus === "RENEWED" ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                          ) : item.urgencyBucket === "LAPSED_BREAK_IN" ? (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          )}
                          Renew
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
