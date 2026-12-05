"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, MessageCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ComboboxInput } from "@/components/Dropdown";
import { PremiumSpinner } from "@/components/LoadingPrimitives";
import { ModalDialog } from "@/components/ModalDialog";
import {
  buildWhatsAppReminderText,
  buildWhatsAppRenewalURL,
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
  INDIAN_MOTOR_INSURERS,
  type WhatsAppLanguage,
} from "@/lib/indianFormat";
import {
  renewPolicy,
  updatePolicyFollowup,
  type PolicyRecord,
  type RenewalQueueItem,
} from "@/lib/patrakoshApi";
import {
  calculatePolicyPremium,
  validatePolicyPremiumForm,
} from "@/lib/policyPremium";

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
  const [waLanguage, setWaLanguage] = useState<WhatsAppLanguage>("hinglish");
  const [policyNumber, setPolicyNumber] = useState("");
  const [insurerName, setInsurerName] = useState("");
  const [ownDamagePremium, setOwnDamagePremium] = useState("");
  const [thirdPartyPremium, setThirdPartyPremium] = useState("");
  const [gstOverride, setGstOverride] = useState("");
  const [claimTaken, setClaimTaken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!policy) return;
    setPolicyNumber("");
    setInsurerName(policy.insurerName);
    setOwnDamagePremium(policy.ownDamagePremiumInr > 0 ? String(policy.ownDamagePremiumInr) : "");
    setThirdPartyPremium(policy.thirdPartyPremiumInr > 0 ? String(policy.thirdPartyPremiumInr) : "");
    setGstOverride("");
    setClaimTaken(false);
  }, [policy]);

  const effectivePolicyType = policy?.policyType ?? "COMPREHENSIVE";
  const isTpOnly = effectivePolicyType === "TP_ONLY";
  const isSaod = effectivePolicyType === "SAOD";

  const premiumCalc = calculatePolicyPremium({
    policyType: effectivePolicyType,
    odInput: ownDamagePremium,
    tpInput: thirdPartyPremium,
    gstOverrideInput: gstOverride,
  });
  const premiumCheck = validatePolicyPremiumForm(effectivePolicyType, premiumCalc);
  const {
    od: odNum,
    tp: tpNum,
    net: computedNet,
    autoGst18,
    gst: computedGST,
    gross: computedGross,
    isCustomGst: hasGstOverride,
    effectiveGstPercent,
  } = premiumCalc;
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

    if (!premiumCheck.valid) {
      toast.error(premiumCheck.error ?? "Enter valid renewal premium details.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await renewPolicy(policy.id, {
        insurerName: insurerName.trim() || policy.insurerName,
        policyNumber: policyNumber.trim(),
        claimTakenPreviousYear: claimTaken,
        noClaimBonusPercent: effectiveNextNcb,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
        gstAmountInr: hasGstOverride ? computedGST : undefined,
      });
      toast.success(
        `Renewed ${formatVehiclePlate(policy.vehicleRegistrationNumber, policy.isUnregisteredNew)}`,
        {
          description: `Next expiry ${formatIndianDate(result.policy.policyExpiryDate)} · ${result.policy.noClaimBonusPercent}% NCB`,
        },
      );
      onRenewed(policy.id, result.policy);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to renew policy");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!policy) return null;

  const formattedPlate = formatVehiclePlate(
    policy.vehicleRegistrationNumber,
    policy.isUnregisteredNew,
  );

  return (
    <ModalDialog
      isOpen={true}
      onClose={onClose}
      title={policy.clientFullName}
      subtitle={`${formattedPlate} · ${formatCategoryLabel(policy.vehicleCategory)} · ${policy.makeAndModel} · +91 ${policy.clientMobileNumber}`}
    >
      <div className="p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2 text-xs">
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
            <p className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--text-primary)]">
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
              isUnregisteredNew: policy.isUnregisteredNew,
              makeAndModel: policy.makeAndModel,
              policyExpiryDate: policy.policyExpiryDate,
              insurerName: policy.insurerName,
              policyType: policy.policyType,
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
              policyType: policy.policyType,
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
        <form
          onSubmit={handleSubmitRenew}
          className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="renew-insurer"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Insurer Name
              </label>
              <div className="mt-1">
                <ComboboxInput
                  id="renew-insurer"
                  required
                  maxLength={100}
                  value={insurerName}
                  onChange={setInsurerName}
                  options={INDIAN_MOTOR_INSURERS}
                  placeholder="HDFC ERGO"
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="renew-policy-no"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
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

          <div className={`grid grid-cols-1 gap-2.5 ${!isTpOnly && !isSaod ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            {!isTpOnly ? (
              <div>
                <label
                  htmlFor="renew-od"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  OD Premium (₹) <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="renew-od"
                  type="number"
                  inputMode="decimal"
                  required
                  min="0.01"
                  step="0.01"
                  placeholder="e.g. 4500"
                  value={ownDamagePremium}
                  onChange={(e) => setOwnDamagePremium(e.target.value)}
                  className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            ) : null}
            {!isSaod ? (
              <div>
                <label
                  htmlFor="renew-tp"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  TP Premium (₹) <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="renew-tp"
                  type="number"
                  inputMode="decimal"
                  required
                  min="0.01"
                  step="0.01"
                  placeholder="e.g. 3416"
                  value={thirdPartyPremium}
                  onChange={(e) => setThirdPartyPremium(e.target.value)}
                  className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            ) : null}
            <div>
              <label
                htmlFor="renew-gst"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                GST Override (blank = 18%)
              </label>
              <input
                id="renew-gst"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={gstOverride}
                onChange={(e) => setGstOverride(e.target.value)}
                placeholder={String(autoGst18)}
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
              />
            </div>
          </div>

          {!isTpOnly ? (
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={claimTaken}
                onChange={(e) => setClaimTaken(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Claim was taken in previous year (resets NCB to 0%)
            </label>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-canvas)] px-3 py-2 text-xs">
            <span className="tabular-figures text-[var(--text-secondary)]">
              Net {formatINR(computedNet, true)} +{" "}
              {hasGstOverride ? `Custom GST (${effectiveGstPercent}%)` : "18% GST"}{" "}
              {formatINR(computedGST, true)}
            </span>
            <span
              className={`tabular-figures font-bold ${
                computedGross > 0 ? "text-[var(--text-primary)]" : "text-amber-700"
              }`}
            >
              Gross {formatINR(computedGross, true)}
            </span>
          </div>

          {!premiumCheck.valid ? (
            <p role="alert" className="text-xs font-medium text-[#dc2626]">
              {premiumCheck.error}
            </p>
          ) : premiumCheck.warning ? (
            <p role="status" className="text-xs font-medium text-amber-800">
              {premiumCheck.warning}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting || !premiumCheck.valid}
            className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
          >
            {isSubmitting ? (
              <PremiumSpinner className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {premiumCheck.valid
              ? isSaod
                ? `Confirm Own Damage Renewal (${formatINR(computedGross, true)})`
                : isTpOnly
                  ? `Confirm Third-Party Renewal (${formatINR(computedGross, true)})`
                  : `Confirm 1-Click Renewal (${formatINR(computedGross, true)})`
              : "Enter Renewal Premium to Confirm"}
          </button>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
            {isSaod
              ? "Only renews this Own Damage policy — any separate Third-Party policy stays active."
              : isTpOnly
                ? "Only renews this Third-Party policy — any separate Own Damage policy stays active."
                : "Auto-calculates next year (+1 yr − 1 day) and archives the old policy."}
          </p>
        </form>
      </div>
    </ModalDialog>
  );
}
