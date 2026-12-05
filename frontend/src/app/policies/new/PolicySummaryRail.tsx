"use client";

import { ArrowRight, CheckCircle2, Circle } from "lucide-react";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { PremiumSpinner } from "@/components/LoadingPrimitives";
import {
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
} from "@/lib/indianFormat";
import type { PolicyType, VehicleWithLatestPolicy } from "@/lib/patrakoshApi";

const IRDAI_NCB_SLABS = [0, 20, 25, 35, 45, 50] as const;

function getNextNcbPercent(current: number, claimTaken: boolean): number {
  if (claimTaken) return 0;
  const idx = IRDAI_NCB_SLABS.indexOf(current as (typeof IRDAI_NCB_SLABS)[number]);
  if (idx === -1) return 20;
  return IRDAI_NCB_SLABS[Math.min(idx + 1, IRDAI_NCB_SLABS.length - 1)];
}

function getTermDays(startISO: string, expiryISO: string): number | null {
  if (!startISO || !expiryISO) return null;
  const start = Date.parse(`${startISO}T00:00:00Z`);
  const end = Date.parse(`${expiryISO}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 86_400_000) + 1;
}

export interface SplitSummaryInfo {
  tpInsurerName: string;
  tpStartDate: string;
  tpExpiryDate: string;
  tpNetNum: number;
  tpGstNum: number;
  tpGrossNum: number;
  tpIsCustomGst: boolean;
  tpEffectiveGstPercent: number;
  tpPremiumValid: boolean;
  tpPremiumWarning?: string;
  tpAddons: string[];
}

interface PolicySummaryRailProps {
  formId: string;
  clientName: string;
  vehicle: VehicleWithLatestPolicy | null;
  insurerName: string;
  policyType: PolicyType;
  startDate: string;
  expiryDate: string;
  idvNum: number;
  ncbPercent: number;
  claimTaken: boolean;
  addons: string[];
  odNum: number;
  tpNum: number;
  netNum: number;
  gstNum: number;
  isCustomGst: boolean;
  effectiveGstPercent: number;
  grossNum: number;
  premiumValid: boolean;
  premiumMissingHint?: string;
  premiumWarning?: string;
  splitSummary?: SplitSummaryInfo | null;
  isSaving: boolean;
}

export function PolicySummaryRail({
  formId,
  clientName,
  vehicle,
  insurerName,
  policyType,
  startDate,
  expiryDate,
  idvNum,
  ncbPercent,
  claimTaken,
  addons,
  odNum,
  tpNum,
  netNum,
  gstNum,
  isCustomGst,
  effectiveGstPercent,
  grossNum,
  premiumValid,
  premiumMissingHint,
  premiumWarning,
  splitSummary,
  isSaving,
}: PolicySummaryRailProps) {
  const isSplit = Boolean(splitSummary);
  const isTpOnly = !isSplit && policyType === "TP_ONLY";
  const isSaod = !isSplit && policyType === "SAOD";
  const nextNcb = getNextNcbPercent(ncbPercent, claimTaken);
  const termDays = getTermDays(startDate, expiryDate);
  const combinedGross = splitSummary ? grossNum + splitSummary.tpGrossNum : grossNum;

  const missingSteps: string[] = [];
  if (!clientName) missingSteps.push("Select a client");
  if (!vehicle) missingSteps.push("Select a vehicle");
  if (splitSummary) {
    if (!insurerName.trim()) missingSteps.push("Enter Own Damage (OD) insurer");
    if (!premiumValid) missingSteps.push("Enter Own Damage (OD) premium");
    if (!splitSummary.tpInsurerName.trim()) missingSteps.push("Enter Third-Party (TP) insurer");
    if (!splitSummary.tpPremiumValid) missingSteps.push("Enter Third-Party (TP) premium");
  } else {
    if (!insurerName.trim()) missingSteps.push("Enter insurer name");
    if (!premiumValid) missingSteps.push(premiumMissingHint || "Enter premium details");
  }

  return (
    <aside aria-label="Live policy summary" className="lg:sticky lg:top-5">
      <div className="surface-card rounded-2xl p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3.5">
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
            {isSplit ? "Split cover summary" : "Policy summary"}
          </h2>
          <span className="rounded-md bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
            {isSplit ? "2 Companies · OD + TP" : formatPolicyTypeLabel(policyType)}
          </span>
        </div>

        {/* Key Metadata */}
        <dl className="mt-3.5 space-y-2.5 text-xs">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">Client</dt>
            <dd className="max-w-[190px] truncate text-right font-semibold text-[var(--text-primary)]">
              {clientName || <span className="font-normal text-zinc-400">Not selected</span>}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">Vehicle</dt>
            <dd className="text-right">
              {vehicle ? (
                <IndianNumberPlate
                  registrationNumber={vehicle.registrationNumber}
                  isUnregisteredNew={vehicle.isUnregisteredNew}
                  category={vehicle.vehicleCategory}
                  fuelType={vehicle.fuelType}
                  size="sm"
                />
              ) : (
                <span className="font-sans font-normal text-zinc-400">Not selected</span>
              )}
            </dd>
          </div>

          {splitSummary ? (
            <>
              <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                    Policy 1 · OD
                  </span>
                  <span className="tabular-figures font-bold text-[var(--text-primary)]">
                    {formatINR(grossNum, true)}
                  </span>
                </div>
                <p className="truncate font-semibold text-[var(--text-primary)]">
                  {insurerName.trim() || <span className="font-normal text-zinc-400">OD insurer not entered</span>}
                </p>
                <p className="tabular-figures text-[11px] text-[var(--text-secondary)]">
                  {formatIndianDate(startDate)} – {formatIndianDate(expiryDate)} · NCB {ncbPercent}% → {nextNcb}%
                </p>
              </div>

              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                    Policy 2 · TP
                  </span>
                  <span className="tabular-figures font-bold text-[var(--text-primary)]">
                    {formatINR(splitSummary.tpGrossNum, true)}
                  </span>
                </div>
                <p className="truncate font-semibold text-[var(--text-primary)]">
                  {splitSummary.tpInsurerName.trim() || (
                    <span className="font-normal text-zinc-400">TP insurer not entered</span>
                  )}
                </p>
                <p className="tabular-figures text-[11px] text-[var(--text-secondary)]">
                  {formatIndianDate(splitSummary.tpStartDate)} –{" "}
                  {formatIndianDate(splitSummary.tpExpiryDate)}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[var(--text-secondary)]">Insurer</dt>
                <dd className="max-w-[190px] truncate text-right font-semibold text-[var(--text-primary)]">
                  {insurerName.trim() || <span className="font-normal text-zinc-400">Not entered</span>}
                </dd>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[var(--text-secondary)]">Coverage</dt>
                <dd className="tabular-figures text-right font-medium text-[var(--text-primary)]">
                  {formatIndianDate(startDate)} – {formatIndianDate(expiryDate)}
                  {termDays ? (
                    <span className="block text-[11px] text-[var(--text-secondary)]">
                      {termDays} days
                    </span>
                  ) : null}
                </dd>
              </div>

              {!isTpOnly ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)]">IDV</dt>
                    <dd className="tabular-figures text-right font-semibold text-[var(--text-primary)]">
                      {idvNum > 0 ? formatINR(idvNum) : "—"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)]">NCB slab</dt>
                    <dd className="tabular-figures inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                      <span>{ncbPercent}%</span>
                      <ArrowRight className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                      <span className={claimTaken ? "text-amber-700" : "text-[#059669]"}>
                        {nextNcb}% next yr
                      </span>
                    </dd>
                  </div>
                </>
              ) : null}

              {addons.length > 0 ? (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--text-secondary)]">Add-ons</dt>
                    <dd className="tabular-figures text-right font-medium text-[var(--text-primary)]">
                      {addons.length} selected
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {addons.slice(0, 6).map((tag) => (
                      <span
                        key={tag}
                        className="max-w-full truncate rounded-md border border-emerald-200/80 bg-[#ecfdf5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857]"
                        title={tag}
                      >
                        {tag}
                      </span>
                    ))}
                    {addons.length > 6 ? (
                      <span className="tabular-figures rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        +{addons.length - 6} more
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </dl>

        {/* Financial Breakdown */}
        <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3.5 text-xs">
          {splitSummary ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Own damage (OD + GST)</span>
                <span className="tabular-figures font-medium text-[var(--text-primary)]">
                  {formatINR(grossNum, true)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Third-party (TP + GST)</span>
                <span className="tabular-figures font-medium text-[var(--text-primary)]">
                  {formatINR(splitSummary.tpGrossNum, true)}
                </span>
              </div>
            </>
          ) : (
            <>
              {!isTpOnly ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Own damage (OD)</span>
                  <span className="tabular-figures font-medium text-[var(--text-primary)]">
                    {formatINR(odNum, true)}
                  </span>
                </div>
              ) : null}
              {!isSaod ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Third-party (TP)</span>
                  <span className="tabular-figures font-medium text-[var(--text-primary)]">
                    {formatINR(tpNum, true)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Net premium</span>
                <span className="tabular-figures font-medium text-[var(--text-primary)]">
                  {formatINR(netNum, true)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[var(--text-secondary)]">
                  {isCustomGst ? `GST (custom ${effectiveGstPercent}%)` : "GST (18%)"}
                </span>
                <span className="tabular-figures font-medium text-[var(--text-primary)]">
                  {formatINR(gstNum, true)}
                </span>
              </div>
            </>
          )}

          <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {isSplit ? "Combined total" : "Gross payable"}
            </span>
            <span
              className={`tabular-figures text-lg font-bold ${
                combinedGross > 0 ? "text-[var(--text-primary)]" : "text-amber-700"
              }`}
            >
              {formatINR(combinedGross, true)}
            </span>
          </div>
          {premiumWarning ? (
            <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
              {premiumWarning}
            </p>
          ) : null}
          {splitSummary?.tpPremiumWarning ? (
            <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
              TP: {splitSummary.tpPremiumWarning}
            </p>
          ) : null}
        </div>

        {/* Readiness Hints */}
        {missingSteps.length > 0 ? (
          <ul
            aria-label="Remaining required items"
            className="mt-4 space-y-1.5 rounded-xl bg-[var(--surface-canvas)] px-3 py-2.5 text-xs text-[var(--text-secondary)]"
          >
            {missingSteps.map((step) => (
              <li key={step} className="flex items-center gap-2">
                <Circle className="h-3 w-3 shrink-0 text-zinc-400" strokeWidth={2} />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {/* Primary CTA */}
        <button
          type="submit"
          form={formId}
          disabled={isSaving}
          className="pressable btn-primary-hover mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
        >
          {isSaving ? (
            <PremiumSpinner className="h-4 w-4" />
          ) : (
            <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
          )}
          {isSaving
            ? isSplit
              ? "Saving both policies…"
              : "Saving policy…"
            : isSplit
              ? "Save both policies"
              : "Save policy"}
        </button>
      </div>
    </aside>
  );
}
