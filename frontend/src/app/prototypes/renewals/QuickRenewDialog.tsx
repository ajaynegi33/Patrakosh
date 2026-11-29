"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, FileText, MessageCircle, ShieldCheck, X } from "lucide-react";
import {
  buildWhatsAppReminderText,
  buildWhatsAppRenewalURL,
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
  type WhatsAppLanguage,
} from "@/lib/indianFormat";
import type { PrototypeRenewalItem } from "./fixtures";

interface QuickRenewDialogProps {
  policy: PrototypeRenewalItem | null;
  onClose: () => void;
  onConfirmRenew: (policyId: string, nextNcb: number, grossPremiumInr: number) => void;
  onMarkWhatsApp: (policyId: string, language: WhatsAppLanguage) => void;
}

export function QuickRenewDialog({
  policy,
  onClose,
  onConfirmRenew,
  onMarkWhatsApp,
}: QuickRenewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [waLanguage, setWaLanguage] = useState<WhatsAppLanguage>("hinglish");
  const [customPremium, setCustomPremium] = useState<string>("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (policy) {
      setCustomPremium(String(policy.grossPremiumInr));
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [policy]);

  // Safari fallback for <dialog closedby="any"> per modern-web-guidance: light-dismiss-a-dialog
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      onClose();
    };
    dialog.addEventListener("close", handleNativeClose);

    const needsFallback = !("closedBy" in HTMLDialogElement.prototype);
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    if (needsFallback) {
      dialog.addEventListener("click", handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener("close", handleNativeClose);
      if (needsFallback) {
        dialog.removeEventListener("click", handleBackdropClick);
      }
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="patrakosh-dialog"
    >
      {policy ? (
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex shrink-0 items-center rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold tracking-wide text-[var(--brand-primary)]">
                  {formatVehiclePlate(policy.vehicleRegistrationNumber, policy.isUnregisteredNew)}
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  {formatCategoryLabel(policy.vehicleCategory)}
                </span>
              </div>
              <h2
                id={titleId}
                className="heading-tight mt-1.5 break-words text-base font-bold text-[var(--text-primary)]"
              >
                {policy.clientFullName}
              </h2>
              <p className="mt-0.5 break-words text-xs text-[var(--text-secondary)]">
                {policy.makeAndModel} · {policy.insurerName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close policy dialog"
              className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-slate-600"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          {/* Policy & Indian NCB progression summary */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Policy Expiry</p>
              <p className="tabular-figures mt-0.5 font-semibold text-[var(--text-primary)]">
                {formatIndianDate(policy.policyExpiryDate)}
              </p>
              {policy.thirdPartyExpiryDate ? (
                <p className="tabular-figures mt-0.5 text-[11px] text-slate-500">
                  TP valid till {formatIndianDate(policy.thirdPartyExpiryDate)}
                </p>
              ) : null}
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">IRDAI NCB Slab</p>
              <p className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--brand-primary)]">
                <span>{policy.noClaimBonusPercent}%</span>
                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="text-[#059669]">{policy.suggestedNextNcbPercent}%</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {formatPolicyTypeLabel(policy.policyType)}
              </p>
            </div>
          </div>

          {policy.policyNumber ? (
            <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">Policy No: </span>
              <span className="font-mono text-[var(--text-primary)] [overflow-wrap:anywhere]">
                {policy.policyNumber}
              </span>
            </div>
          ) : null}

          {/* WhatsApp Reminder Template Preview */}
          <div className="mt-4 rounded-xl border border-emerald-200 bg-[#ecfdf5]/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-[#16a34a]" />
                Free WhatsApp Reminder (₹0)
              </span>
              <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px]">
                {(["hinglish", "english", "hindi"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setWaLanguage(lang)}
                    className={`rounded-md px-2 py-1 font-medium capitalize ${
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
                mobileNumber: policy.clientMobileNumber,
                whatsappNumber: policy.clientWhatsappNumber,
                clientFullName: policy.clientFullName,
                registrationNumber: policy.vehicleRegistrationNumber,
                isUnregisteredNew: policy.isUnregisteredNew,
                makeAndModel: policy.makeAndModel,
                policyExpiryDate: policy.policyExpiryDate,
                insurerName: policy.insurerName,
                language: waLanguage,
              })}
            </p>
            <a
              href={buildWhatsAppRenewalURL({
                mobileNumber: policy.clientMobileNumber,
                whatsappNumber: policy.clientWhatsappNumber,
                clientFullName: policy.clientFullName,
                registrationNumber: policy.vehicleRegistrationNumber,
                isUnregisteredNew: policy.isUnregisteredNew,
                makeAndModel: policy.makeAndModel,
                policyExpiryDate: policy.policyExpiryDate,
                insurerName: policy.insurerName,
                language: waLanguage,
              })}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onMarkWhatsApp(policy.id, waLanguage)}
              className="pressable mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#16a34a] px-3 py-2 text-xs font-semibold text-white"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              Open WhatsApp &amp; Mark Contacted
            </a>
          </div>

          {/* 1-Click Quick Renew Form */}
          <form
            className="mt-4 border-t border-[var(--border-subtle)] pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = Number.parseFloat(customPremium);
              const validGross =
                Number.isFinite(parsed) && parsed >= 0 ? parsed : policy.grossPremiumInr;
              onConfirmRenew(policy.id, policy.suggestedNextNcbPercent, validGross);
              dialogRef.current?.close();
            }}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="quick-renew-gross"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Renewed Gross Premium (₹)
                </label>
                <input
                  id="quick-renew-gross"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={customPremium}
                  onChange={(e) => setCustomPremium(e.target.value)}
                  className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <button
                type="submit"
                className="pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-white"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-300" />
                Confirm 1-Click Renew
              </button>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
              Sets next year expiry (+1 yr − 1 day), updates NCB to {policy.suggestedNextNcbPercent}%,
              and archives old policy ({formatINR(policy.grossPremiumInr)}).
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {policy.documentCount} vault {policy.documentCount === 1 ? "document" : "documents"} attached
            </div>
          </form>
        </div>
      ) : null}
    </dialog>
  );
}
