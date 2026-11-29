"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, MessageCircle, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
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
import {
  renewPolicy,
  updatePolicyFollowup,
  type PolicyRecord,
  type RenewalQueueItem,
} from "@/lib/patrakoshApi";

interface QuickRenewDialogProps {
  policy: RenewalQueueItem | null;
  onClose: () => void;
  onRenewed: (oldPolicyId: string, newPolicy: PolicyRecord) => void;
  onFollowupUpdated: (updated: PolicyRecord) => void;
}

export function QuickRenewDialog({
  policy,
  onClose,
  onRenewed,
  onFollowupUpdated,
}: QuickRenewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [waLanguage, setWaLanguage] = useState<WhatsAppLanguage>("hinglish");
  const [policyNumber, setPolicyNumber] = useState("");
  const [insurerName, setInsurerName] = useState("");
  const [ownDamagePremium, setOwnDamagePremium] = useState("");
  const [thirdPartyPremium, setThirdPartyPremium] = useState("");
  const [claimTaken, setClaimTaken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (policy) {
      setPolicyNumber("");
      setInsurerName(policy.insurerName);
      setOwnDamagePremium(String(policy.ownDamagePremiumInr || 0));
      setThirdPartyPremium(String(policy.thirdPartyPremiumInr || 0));
      setClaimTaken(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [policy]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => onClose();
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

  const odNum = Number.parseFloat(ownDamagePremium) || 0;
  const tpNum = Number.parseFloat(thirdPartyPremium) || 0;
  const computedNet = Math.round((odNum + tpNum) * 100) / 100;
  const computedGST = Math.round(computedNet * 0.18 * 100) / 100;
  const computedGross = Math.round((computedNet + computedGST) * 100) / 100;
  const effectiveNextNcb = claimTaken ? 0 : (policy?.suggestedNextNcbPercent ?? 0);

  const handleWhatsAppClick = () => {
    if (!policy) return;
    void updatePolicyFollowup(policy.id, { markWhatsappReminded: true })
      .then((res) => {
        onFollowupUpdated(res.policy);
        toast.success(`WhatsApp opened for ${policy.clientFullName}`, {
          description: "Marked reminder sent today",
        });
      })
      .catch(() => {
        // WhatsApp link already opened; non-fatal if timestamp call fails.
      });
  };

  const handleSubmitRenew = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!policy || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const result = await renewPolicy(policy.id, {
        insurerName: insurerName.trim() || policy.insurerName,
        policyNumber: policyNumber.trim(),
        claimTakenPreviousYear: claimTaken,
        noClaimBonusPercent: effectiveNextNcb,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
      });
      toast.success(`Renewed ${formatVehiclePlate(policy.vehicleRegistrationNumber)}`, {
        description: `Next expiry ${formatIndianDate(result.policy.policyExpiryDate)} · ${result.policy.noClaimBonusPercent}% NCB`,
      });
      onRenewed(policy.id, result.policy);
      dialogRef.current?.close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to renew policy");
    } finally {
      setIsSubmitting(false);
    }
  };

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
                  {formatVehiclePlate(policy.vehicleRegistrationNumber)}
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
                {policy.makeAndModel} · +91 {policy.clientMobileNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close renewal dialog"
              className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-slate-600"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Current Expiry</p>
              <p className="tabular-figures mt-0.5 font-semibold text-[var(--text-primary)]">
                {formatIndianDate(policy.policyExpiryDate)}
              </p>
              {policy.thirdPartyExpiryDate ? (
                <p className="tabular-figures mt-0.5 text-[11px] text-slate-500">
                  TP till {formatIndianDate(policy.thirdPartyExpiryDate)}
                </p>
              ) : null}
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">IRDAI NCB Slab</p>
              <p className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--brand-primary)]">
                <span>{policy.noClaimBonusPercent}%</span>
                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="text-[#059669]">{effectiveNextNcb}%</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {formatPolicyTypeLabel(policy.policyType)}
              </p>
            </div>
          </div>

          {/* Free ₹0 WhatsApp Reminder */}
          <div className="mt-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-[#16a34a]" />
                WhatsApp Reminder (₹0)
              </span>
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
                mobileNumber: policy.clientMobileNumber,
                whatsappNumber: policy.clientWhatsappNumber,
                clientFullName: policy.clientFullName,
                registrationNumber: policy.vehicleRegistrationNumber,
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
                makeAndModel: policy.makeAndModel,
                policyExpiryDate: policy.policyExpiryDate,
                insurerName: policy.insurerName,
                language: waLanguage,
              })}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleWhatsAppClick}
              className="pressable mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              Open WhatsApp &amp; Mark Contacted
            </a>
          </div>

          {/* 1-Click Renewal Form */}
          <form onSubmit={handleSubmitRenew} className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="renew-insurer" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Insurer Name
                </label>
                <input
                  id="renew-insurer"
                  type="text"
                  required
                  maxLength={100}
                  value={insurerName}
                  onChange={(e) => setInsurerName(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="renew-policy-no" className="block text-xs font-medium text-[var(--text-secondary)]">
                  New Policy No. (optional)
                </label>
                <input
                  id="renew-policy-no"
                  type="text"
                  maxLength={64}
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  placeholder="Can add later"
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="renew-od" className="block text-xs font-medium text-[var(--text-secondary)]">
                  OD Premium (₹)
                </label>
                <input
                  id="renew-od"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={ownDamagePremium}
                  onChange={(e) => setOwnDamagePremium(e.target.value)}
                  className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="renew-tp" className="block text-xs font-medium text-[var(--text-secondary)]">
                  TP Premium (₹)
                </label>
                <input
                  id="renew-tp"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={thirdPartyPremium}
                  onChange={(e) => setThirdPartyPremium(e.target.value)}
                  className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </div>

            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={claimTaken}
                onChange={(e) => setClaimTaken(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Claim was taken in previous year (resets NCB to 0%)
            </label>

            <div className="flex items-center justify-between rounded-lg bg-[var(--surface-canvas)] px-3 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Net {formatINR(computedNet, true)} + 18% GST {formatINR(computedGST, true)}
              </span>
              <span className="tabular-figures font-bold text-[var(--brand-primary)]">
                Gross {formatINR(computedGross, true)}
              </span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-amber-300" />
              )}
              Confirm 1-Click Renewal
            </button>
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
              Auto-calculates next year (+1 yr − 1 day), carries SAOD TP expiry, and archives old
              policy.
            </p>
          </form>
        </div>
      ) : null}
    </dialog>
  );
}
