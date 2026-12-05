"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ComboboxInput } from "@/components/Dropdown";
import { PolicyAddonPicker } from "@/components/PolicyAddonPicker";
import {
  formatIndianDate,
  formatINR,
  getTodayISTISO,
  INDIAN_MOTOR_INSURERS,
} from "@/lib/indianFormat";
import { stripOdOnlyAddons } from "@/lib/motorAddons";
import {
  calculatePolicyPremium,
  validatePolicyPremiumForm,
} from "@/lib/policyPremium";
import {
  createPolicy,
  createSplitPolicies,
  getClientDetail,
  listPolicyAddonSuggestions,
  type ClientDetail,
  type PolicyType,
  type VehicleWithLatestPolicy,
} from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";
import {
  ClientVehiclePicker,
  QuickAddClientModal,
  QuickAddVehicleModal,
} from "./ClientVehiclePicker";
import { PolicySummaryRail } from "./PolicySummaryRail";

const FORM_ID = "new-policy-form";

type EntryMode = PolicyType | "SPLIT";

const COVERAGE_MODES: ReadonlyArray<{
  value: EntryMode;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    value: "COMPREHENSIVE",
    label: "1 Company · Full",
    shortLabel: "Full Cover",
    hint: "OD + TP together",
  },
  {
    value: "SPLIT",
    label: "2 Companies · Split",
    shortLabel: "2 Companies",
    hint: "OD + TP in 1 save",
  },
  {
    value: "SAOD",
    label: "Own Damage Only",
    shortLabel: "OD Only",
    hint: "TP is separate",
  },
  {
    value: "TP_ONLY",
    label: "Third-Party Only",
    shortLabel: "TP Only",
    hint: "Legal cover only",
  },
];

const NCB_SLABS = [0, 20, 25, 35, 45, 50] as const;

function calculateYearsExpiryISO(startISO: string, years: number): string {
  const parts = startISO.split("-");
  if (parts.length !== 3) return "";
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return "";
  const dt = new Date(Date.UTC(y + years, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

function blurOnWheel(event: React.WheelEvent<HTMLInputElement>): void {
  event.currentTarget.blur();
}

export default function NewPolicyPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <NewPolicyFormContent />
      </Suspense>
    </AppShell>
  );
}

function NewPolicyFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedClientId = searchParams.get("clientId") ?? "";
  const preselectedVehicleId = searchParams.get("vehicleId") ?? "";
  const rawPreselectedType = (searchParams.get("policyType") ?? "").toUpperCase();
  const hasExplicitPreselectedType =
    rawPreselectedType === "SAOD" ||
    rawPreselectedType === "TP_ONLY" ||
    rawPreselectedType === "SPLIT" ||
    rawPreselectedType === "COMPREHENSIVE";
  const initialEntryMode: EntryMode =
    rawPreselectedType === "SAOD" ||
    rawPreselectedType === "TP_ONLY" ||
    rawPreselectedType === "SPLIT"
      ? rawPreselectedType
      : "COMPREHENSIVE";

  const formRef = useRef<HTMLFormElement>(null);
  const clientSectionRef = useRef<HTMLElement>(null);
  const insurerInputRef = useRef<HTMLInputElement>(null);
  const tpInsurerInputRef = useRef<HTMLInputElement>(null);
  const odInputRef = useRef<HTMLInputElement>(null);
  const tpInputRef = useRef<HTMLInputElement>(null);
  const gstInputRef = useRef<HTMLInputElement>(null);
  const splitTpPremiumRef = useRef<HTMLInputElement>(null);
  const splitTpGstRef = useRef<HTMLInputElement>(null);
  useFormAriaSync(formRef);

  const [selectedClientId, setSelectedClientId] = useState(preselectedClientId);
  const [selectedClient, setSelectedClient] = useState<Pick<
    ClientDetail,
    "id" | "fullName" | "mobileNumber" | "city" | "subAgentName"
  > | null>(null);
  const [isLoadingClient, setIsLoadingClient] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleWithLatestPolicy[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(preselectedVehicleId);

  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [quickClientInitialQuery, setQuickClientInitialQuery] = useState("");
  const [quickVehicleOpen, setQuickVehicleOpen] = useState(false);

  const [entryMode, setEntryMode] = useState<EntryMode>(initialEntryMode);
  const [modeManuallyPicked, setModeManuallyPicked] = useState(hasExplicitPreselectedType);
  const [insurerName, setInsurerName] = useState("");
  const [initialTodayISO] = useState(() => getTodayISTISO());
  const [startDate, setStartDate] = useState(initialTodayISO);
  const [expiryDate, setExpiryDate] = useState(() => calculateYearsExpiryISO(initialTodayISO, 1));
  const [tpExpiryDate, setTpExpiryDate] = useState("");

  // Policy 2 (Third-Party) state used when entryMode === "SPLIT"
  const [splitTpInsurerName, setSplitTpInsurerName] = useState("");
  const [splitTpPolicyNumber, setSplitTpPolicyNumber] = useState("");
  const [splitTpStartDate, setSplitTpStartDate] = useState(initialTodayISO);
  const [splitTpExpiryDate, setSplitTpExpiryDate] = useState(() =>
    calculateYearsExpiryISO(initialTodayISO, 1),
  );
  const [splitTpPremium, setSplitTpPremium] = useState("");
  const [splitTpGstOverride, setSplitTpGstOverride] = useState("");
  const [splitTpAddons, setSplitTpAddons] = useState<string[]>([]);
  const [splitTpInsurerAddons, setSplitTpInsurerAddons] = useState<string[]>([]);

  const [idvInput, setIdvInput] = useState("");
  const [ncbPercent, setNcbPercent] = useState<number>(0);
  const [claimTaken, setClaimTaken] = useState(false);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [insurerAddons, setInsurerAddons] = useState<string[]>([]);
  const [agencyAddons, setAgencyAddons] = useState<string[]>([]);

  const [odPremium, setOdPremium] = useState("");
  const [tpPremium, setTpPremium] = useState("");
  const [gstOverride, setGstOverride] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const loadClientVehicles = useCallback(
    async (clientId: string, preferredVehicleId?: string) => {
      if (!clientId) {
        setSelectedClient(null);
        setVehicles([]);
        setSelectedVehicleId("");
        return;
      }
      setIsLoadingClient(true);
      try {
        const res = await getClientDetail(clientId);
        setSelectedClient({
          id: res.client.id,
          fullName: res.client.fullName,
          mobileNumber: res.client.mobileNumber,
          city: res.client.city,
          subAgentName: res.client.subAgentName,
        });
        setVehicles(res.client.vehicles);
        const targetId = preferredVehicleId || preselectedVehicleId;
        if (targetId && res.client.vehicles.some((v) => v.id === targetId)) {
          setSelectedVehicleId(targetId);
        } else {
          setSelectedVehicleId(res.client.vehicles[0]?.id ?? "");
        }
      } catch {
        setVehicles([]);
      } finally {
        setIsLoadingClient(false);
      }
    },
    [preselectedVehicleId],
  );

  useEffect(() => {
    void loadClientVehicles(selectedClientId);
  }, [loadClientVehicles, selectedClientId]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void listPolicyAddonSuggestions(insurerName)
        .then((res) => {
          if (cancelled) return;
          setInsurerAddons(res.insurerAddons ?? []);
          setAgencyAddons(res.agencyAddons ?? []);
        })
        .catch(() => {
          // Non-fatal: built-in presets and custom add-on entry still work offline.
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [insurerName]);

  useEffect(() => {
    if (entryMode !== "SPLIT") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void listPolicyAddonSuggestions(splitTpInsurerName)
        .then((res) => {
          if (cancelled) return;
          setSplitTpInsurerAddons(res.insurerAddons ?? []);
        })
        .catch(() => {
          // Non-fatal.
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [entryMode, splitTpInsurerName]);

  const isSplitMode = entryMode === "SPLIT";
  const policyType: PolicyType = isSplitMode ? "SAOD" : entryMode;
  const isTpOnly = entryMode === "TP_ONLY";
  const isSaod = entryMode === "SAOD";

  const idvNum = isTpOnly ? 0 : Math.max(0, Number.parseFloat(idvInput) || 0);
  const premiumCalc = calculatePolicyPremium({
    policyType,
    odInput: odPremium,
    tpInput: tpPremium,
    gstOverrideInput: gstOverride,
  });
  const premiumCheck = validatePolicyPremiumForm(policyType, premiumCalc);
  const {
    od: odNum,
    tp: tpNum,
    net: netNum,
    autoGst18,
    gst: gstNum,
    gross: grossNum,
    isCustomGst,
    effectiveGstPercent,
    gcvRecommendedGst,
  } = premiumCalc;

  const splitTpCalc = calculatePolicyPremium({
    policyType: "TP_ONLY",
    odInput: "",
    tpInput: splitTpPremium,
    gstOverrideInput: splitTpGstOverride,
  });
  const splitTpCheck = validatePolicyPremiumForm("TP_ONLY", splitTpCalc);

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  const activeVehiclePolicies = selectedVehicle?.activePolicies ?? [];
  const pairedTpPolicy = activeVehiclePolicies.find((p) => p.policyType === "TP_ONLY") ?? null;
  const pairedSaodPolicy = activeVehiclePolicies.find((p) => p.policyType === "SAOD") ?? null;
  const activeSplitConflict =
    entryMode === "COMPREHENSIVE"
      ? (activeVehiclePolicies.find(
          (p) => (p.policyType === "SAOD" || p.policyType === "TP_ONLY") && p.daysRemaining >= 0,
        ) ?? null)
      : null;
  const prevPolicy =
    activeVehiclePolicies.find((p) => p.policyType === policyType) ??
    selectedVehicle?.latestPolicy ??
    null;
  const isGcvVehicle = selectedVehicle?.vehicleCategory === "GCV";
  const isTwoWheeler = selectedVehicle?.vehicleCategory === "2W";

  // Smart auto-selection: when a vehicle already has ONE active split half (SAOD or TP_ONLY),
  // automatically pick the missing complementary half so non-technical staff never overwrite it
  // with the default Comprehensive mode.
  useEffect(() => {
    if (modeManuallyPicked || !selectedVehicle) return;
    if (pairedSaodPolicy && !pairedTpPolicy) {
      setEntryMode("TP_ONLY");
    } else if (pairedTpPolicy && !pairedSaodPolicy) {
      setEntryMode("SAOD");
    }
  }, [modeManuallyPicked, selectedVehicle, pairedSaodPolicy, pairedTpPolicy]);

  useEffect(() => {
    if (isSaod && pairedTpPolicy && !tpExpiryDate) {
      setTpExpiryDate(pairedTpPolicy.policyExpiryDate);
    }
  }, [isSaod, pairedTpPolicy, tpExpiryDate]);

  const applyGcvGst12 = () => {
    setGstOverride(String(gcvRecommendedGst));
  };

  const handleEntryModeChange = (nextMode: EntryMode) => {
    setModeManuallyPicked(true);
    setEntryMode(nextMode);
    if (gstOverride.trim() !== "") {
      setGstOverride("");
    }
    if (nextMode === "TP_ONLY") {
      const { next, removed } = stripOdOnlyAddons(selectedAddons);
      if (removed.length > 0) {
        setSelectedAddons(next);
        toast.info(`Removed ${removed.length} OD-only add-on(s) not applicable to Third-Party`);
      }
    }
  };

  const applyPreviousPolicyDefaults = () => {
    if (!prevPolicy) return;
    setInsurerName(prevPolicy.insurerName);
    setModeManuallyPicked(true);
    setEntryMode(prevPolicy.policyType);
    setNcbPercent(prevPolicy.suggestedNextNcbPercent);
    setClaimTaken(false);
    if (prevPolicy.addons?.length) {
      setSelectedAddons(prevPolicy.addons);
    }
    if (prevPolicy.thirdPartyExpiryDate) {
      setTpExpiryDate(prevPolicy.thirdPartyExpiryDate);
    }
    toast.success("Copied insurer and advanced NCB from previous policy");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    if (!selectedClientId || !selectedVehicleId) {
      toast.error("Choose a client and vehicle before saving.");
      clientSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (!insurerName.trim()) {
      toast.error(
        isSplitMode
          ? "Enter the Own Damage (OD) insurance company name."
          : "Enter the insurance company name.",
      );
      insurerInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      insurerInputRef.current?.focus();
      return;
    }

    if (!premiumCheck.valid) {
      toast.error(premiumCheck.error ?? "Enter valid premium details before saving.");
      const targetRef =
        premiumCheck.missingField === "tp"
          ? tpInputRef
          : premiumCheck.missingField === "gst"
            ? gstInputRef
            : odInputRef;
      targetRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      targetRef.current?.focus();
      return;
    }

    const fd = new FormData(event.currentTarget);
    const notesValue = String(fd.get("followupNotes") ?? "").trim();

    if (isSplitMode) {
      if (!splitTpInsurerName.trim()) {
        toast.error("Enter the Third-Party (TP) insurance company name.");
        tpInsurerInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        tpInsurerInputRef.current?.focus();
        return;
      }
      if (!splitTpCheck.valid) {
        toast.error(splitTpCheck.error ?? "Enter valid Third-Party premium details before saving.");
        const targetRef =
          splitTpCheck.missingField === "gst" ? splitTpGstRef : splitTpPremiumRef;
        targetRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        targetRef.current?.focus();
        return;
      }

      setIsSaving(true);
      try {
        await createSplitPolicies({
          vehicleId: selectedVehicleId,
          od: {
            insurerName: insurerName.trim(),
            policyNumber: String(fd.get("policyNumber") ?? "").trim(),
            policyStartDate: startDate,
            policyExpiryDate: expiryDate || undefined,
            insuredDeclaredValueInr: idvNum,
            noClaimBonusPercent: ncbPercent,
            claimTakenPreviousYear: claimTaken,
            addons: selectedAddons,
            ownDamagePremiumInr: odNum,
            gstAmountInr: isCustomGst ? gstNum : undefined,
            followupNotes: notesValue,
          },
          tp: {
            insurerName: splitTpInsurerName.trim(),
            policyNumber: splitTpPolicyNumber.trim(),
            policyStartDate: splitTpStartDate,
            policyExpiryDate: splitTpExpiryDate || undefined,
            addons: splitTpAddons,
            thirdPartyPremiumInr: splitTpCalc.tp,
            gstAmountInr: splitTpCalc.isCustomGst ? splitTpCalc.gst : undefined,
            followupNotes: notesValue,
          },
        });
        toast.success("Saved both Own Damage & Third-Party policies", {
          description: `${insurerName.trim()} (OD) + ${splitTpInsurerName.trim()} (TP) are both active.`,
        });
        router.push(`/clients/view?id=${encodeURIComponent(selectedClientId)}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to save split policies. Try again.");
      } finally {
        setIsSaving(false);
      }
      return;
    }

    setIsSaving(true);
    try {
      await createPolicy({
        vehicleId: selectedVehicleId,
        insurerName: insurerName.trim(),
        policyNumber: String(fd.get("policyNumber") ?? "").trim(),
        policyType,
        policyStartDate: startDate,
        policyExpiryDate: expiryDate || undefined,
        thirdPartyExpiryDate: isSaod && tpExpiryDate.trim() ? tpExpiryDate.trim() : undefined,
        insuredDeclaredValueInr: idvNum,
        noClaimBonusPercent: isTpOnly ? 0 : ncbPercent,
        claimTakenPreviousYear: isTpOnly ? false : claimTaken,
        addons: selectedAddons,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
        gstAmountInr: isCustomGst ? gstNum : undefined,
        followupNotes: notesValue,
      });
      if (policyType === "SAOD" && !pairedTpPolicy) {
        toast.success("Own Damage (SAOD) policy saved", {
          description: "Need to record Third-Party cover from another insurer?",
          action: {
            label: "Add Third-Party →",
            onClick: () =>
              router.push(
                `/policies/new?clientId=${encodeURIComponent(selectedClientId)}&vehicleId=${encodeURIComponent(selectedVehicleId)}&policyType=TP_ONLY`,
              ),
          },
        });
      } else if (policyType === "TP_ONLY" && !pairedSaodPolicy) {
        toast.success("Third-Party policy saved", {
          description: "Need to record Own Damage from another insurer?",
          action: {
            label: "Add Own Damage →",
            onClick: () =>
              router.push(
                `/policies/new?clientId=${encodeURIComponent(selectedClientId)}&vehicleId=${encodeURIComponent(selectedVehicleId)}&policyType=SAOD`,
              ),
          },
        });
      } else {
        toast.success("Policy saved");
      }
      router.push(`/clients/view?id=${encodeURIComponent(selectedClientId)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to save policy. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const backHref = preselectedClientId
    ? `/clients/view?id=${encodeURIComponent(preselectedClientId)}`
    : "/";
  const backLabel = preselectedClientId ? "Client profile" : "Renewals";

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          {backLabel}
        </Link>
        <h1 className="heading-tight mt-1.5 text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
          New motor policy
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Record coverage, Indian NCB slab, and premium breakdown.
        </p>
      </div>

      {/* Asymmetric 2-Column Workspace (Form + Sticky Live Policy Summary Rail) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start">
        <form
          id={FORM_ID}
          ref={formRef}
          onSubmit={handleSubmit}
          className="surface-card divide-y divide-[var(--border-subtle)] rounded-2xl"
        >
          {/* Section 1: Client & Vehicle */}
          <section
            ref={clientSectionRef}
            aria-labelledby="sec-client-vehicle"
            className="p-3 sm:p-4"
          >
            <h2
              id="sec-client-vehicle"
              className="heading-tight text-sm font-bold text-[var(--text-primary)]"
            >
              Client &amp; vehicle
            </h2>
            <div className="mt-3">
              <ClientVehiclePicker
                selectedClientId={selectedClientId}
                selectedClient={selectedClient}
                isLoadingClient={isLoadingClient}
                vehicles={vehicles}
                selectedVehicleId={selectedVehicleId}
                onSelectClient={(client) => {
                  setSelectedClient(client);
                  setSelectedClientId(client.id);
                }}
                onClearClient={() => {
                  setSelectedClientId("");
                  setSelectedClient(null);
                  setVehicles([]);
                  setSelectedVehicleId("");
                }}
                onSelectVehicle={setSelectedVehicleId}
                onRequestNewClient={(initialQuery) => {
                  setQuickClientInitialQuery(initialQuery);
                  setQuickClientOpen(true);
                }}
                onRequestAddVehicle={() => setQuickVehicleOpen(true)}
              />
            </div>

            {prevPolicy ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Previous: <strong className="text-[var(--text-primary)]">{prevPolicy.insurerName}</strong>{" "}
                  · Expired {formatIndianDate(prevPolicy.policyExpiryDate)} · Next NCB{" "}
                  <strong className="text-[#047857]">{prevPolicy.suggestedNextNcbPercent}%</strong>
                </span>
                <button
                  type="button"
                  onClick={applyPreviousPolicyDefaults}
                  className="pressable inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-[var(--brand-interactive)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Copy defaults
                </button>
              </div>
            ) : null}
          </section>

          {/* Section 2: Policy & Coverage Dates */}
          <section aria-labelledby="sec-policy-dates" className="space-y-3.5 p-3 sm:p-4">
            <div>
              <h2
                id="sec-policy-dates"
                className="heading-tight text-sm font-bold text-[var(--text-primary)]"
              >
                Policy &amp; coverage dates
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Choose the coverage type; expiry defaults to 1 year minus 1 day.
              </p>
            </div>

            {/* 4-Way Plain-English Coverage Selector */}
            <div>
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                How is this vehicle insured? <span className="text-red-600" aria-hidden="true">*</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Coverage mode"
                className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-muted)] p-1 sm:grid-cols-4"
              >
                {COVERAGE_MODES.map((option) => {
                  const active = entryMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleEntryModeChange(option.value)}
                      className={`pressable min-h-12 rounded-lg px-2 py-1.5 text-center ${
                        active
                          ? "bg-white text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)] ring-1 ring-emerald-200"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="block truncate text-xs font-semibold">
                        <span className="sm:hidden">{option.shortLabel}</span>
                        <span className="hidden sm:inline">{option.label}</span>
                      </span>
                      <span className="block truncate text-[10px] text-zinc-500">
                        {option.hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isSplitMode ? (
                <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-900">
                  <strong>Two-company split cover:</strong> Enter <strong>Own Damage (Company A)</strong>{" "}
                  below and <strong>Third-Party (Company B)</strong> in the section underneath. Both
                  policies save together and track renewals separately.
                </div>
              ) : null}

              {isSaod && pairedTpPolicy ? (
                <div className="mt-2 rounded-xl border border-emerald-200 bg-[#ecfdf5]/70 px-3 py-2 text-xs text-[#047857]">
                  Vehicle already has active <strong>Third-Party</strong> with{" "}
                  <strong>{pairedTpPolicy.insurerName}</strong> (expires{" "}
                  {formatIndianDate(pairedTpPolicy.policyExpiryDate)}). Saving Own Damage keeps{" "}
                  <strong>both</strong> policies active.
                </div>
              ) : null}

              {isTpOnly && pairedSaodPolicy ? (
                <div className="mt-2 rounded-xl border border-emerald-200 bg-[#ecfdf5]/70 px-3 py-2 text-xs text-[#047857]">
                  Vehicle already has active <strong>Own Damage (SAOD)</strong> with{" "}
                  <strong>{pairedSaodPolicy.insurerName}</strong> (expires{" "}
                  {formatIndianDate(pairedSaodPolicy.policyExpiryDate)}). Saving Third-Party keeps{" "}
                  <strong>both</strong> policies active.
                </div>
              ) : null}

              {activeSplitConflict ? (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p>
                      This vehicle already has an active{" "}
                      <strong>
                        {activeSplitConflict.policyType === "SAOD" ? "Own Damage (SAOD)" : "Third-Party"}
                      </strong>{" "}
                      policy with <strong>{activeSplitConflict.insurerName}</strong> (expires{" "}
                      {formatIndianDate(activeSplitConflict.policyExpiryDate)}). Saving a{" "}
                      <strong>Comprehensive</strong> policy will mark it as Replaced/Renewed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleEntryModeChange(
                        activeSplitConflict.policyType === "SAOD" ? "TP_ONLY" : "SAOD",
                      )
                    }
                    className="pressable shrink-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Switch to{" "}
                    {activeSplitConflict.policyType === "SAOD"
                      ? "Add Third-Party Only"
                      : "Add Own Damage Only"}
                  </button>
                </div>
              ) : null}
            </div>

            {isSplitMode ? (
              <div className="flex items-center gap-2 pt-1">
                <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                  Policy 1 · Own Damage (OD)
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  Company covering vehicle theft &amp; accident damage
                </span>
              </div>
            ) : null}

            {/* Insurer + Policy Number */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="field-group">
                <label
                  htmlFor="pol-insurer"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {isSplitMode ? "Own Damage (OD) insurer" : "Insurer"}{" "}
                  <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <div className="mt-1">
                  <ComboboxInput
                    inputRef={insurerInputRef}
                    id="pol-insurer"
                    name="insurerName"
                    required
                    maxLength={100}
                    value={insurerName}
                    onChange={setInsurerName}
                    options={INDIAN_MOTOR_INSURERS}
                    dataError="pol-insurer-error"
                    placeholder="HDFC ERGO"
                    className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
                <p id="pol-insurer-error" className="field-error-msg">
                  Enter the insurance company name.
                </p>
              </div>

              <div>
                <label
                  htmlFor="pol-number"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {isSplitMode ? "OD policy number (optional)" : "Policy number (optional)"}
                </label>
                <input
                  id="pol-number"
                  name="policyNumber"
                  type="text"
                  maxLength={64}
                  placeholder="2311204958120300"
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono uppercase text-[var(--text-primary)] placeholder:font-sans placeholder:normal-case"
                />
              </div>
            </div>

            {/* Quick 1-Tap Popular Insurer Chips */}
            {/* <div className="flex flex-wrap gap-1.5">
              {TOP_INSURER_CHIPS.map((ins) => {
                const selected = insurerName.trim().toLowerCase() === ins.toLowerCase();
                return (
                  <button
                    key={ins}
                    type="button"
                    onClick={() => setInsurerName(ins)}
                    className={`pressable min-h-8 rounded-full border px-2.5 text-xs font-medium ${
                      selected
                        ? "border-emerald-200 bg-[#ecfdf5] font-semibold text-[#047857]"
                        : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:border-zinc-300"
                    }`}
                  >
                    {ins} t
                  </button>
                );
              })}
            </div> */}

            {/* Dates + Quick Term Presets */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="field-group">
                <label
                  htmlFor="pol-start"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Start date <span className="text-red-600" aria-hidden="true">*</span>
                </label>
                <input
                  id="pol-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setExpiryDate(calculateYearsExpiryISO(e.target.value, 1));
                  }}
                  data-error="pol-start-error"
                  className="tabular-figures mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
                />
                <p id="pol-start-error" className="field-error-msg">
                  Choose a policy start date.
                </p>
              </div>

              <div className="field-group">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pol-expiry"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Expiry date <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {([1, 3, 5] as const).map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setExpiryDate(calculateYearsExpiryISO(startDate, yr))}
                        className="pressable rounded-md border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {yr} yr
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="pol-expiry"
                  type="date"
                  required
                  min={startDate}
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  data-error="pol-expiry-error"
                  className="tabular-figures mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
                />
                <p id="pol-expiry-error" className="field-error-msg">
                  Choose an expiry date on or after the start date.
                </p>
              </div>
            </div>

            {isSaod ? (
              <div className="rounded-xl bg-[var(--surface-canvas)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="pol-tp-expiry"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Long-term third-party expiry (optional)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTpExpiryDate(calculateYearsExpiryISO(startDate, 3))}
                      className={`pressable rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        !isTwoWheeler
                          ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                          : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                      }`}
                    >
                      +3 yr car
                    </button>
                    <button
                      type="button"
                      onClick={() => setTpExpiryDate(calculateYearsExpiryISO(startDate, 5))}
                      className={`pressable rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        isTwoWheeler
                          ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                          : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                      }`}
                    >
                      +5 yr 2W
                    </button>
                  </div>
                </div>
                <input
                  id="pol-tp-expiry"
                  name="thirdPartyExpiryDate"
                  type="date"
                  min={startDate}
                  value={tpExpiryDate}
                  onChange={(e) => setTpExpiryDate(e.target.value)}
                  className="tabular-figures mt-2 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 sm:w-64"
                />
              </div>
            ) : null}
          </section>

          {/* Section 3: Valuation, NCB & Add-ons (IDV & NCB hidden for TP_ONLY; TP add-ons stay available) */}
          <section aria-labelledby="sec-valuation" className="space-y-3.5 p-3 sm:p-4">
            <div>
              <h2
                id="sec-valuation"
                className="heading-tight text-sm font-bold text-[var(--text-primary)]"
              >
                {isTpOnly ? "Add-ons & endorsements" : "Valuation, NCB & add-ons"}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {isTpOnly
                  ? "Optional third-party riders like CPA Cover, Paid Driver, or any insurer-specific endorsement."
                  : "Insured Declared Value, current IRDAI No Claim Bonus slab, and company-specific add-ons."}
              </p>
            </div>

            {!isTpOnly ? (
              <>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor="pol-idv"
                        className="text-xs font-semibold text-[var(--text-primary)]"
                      >
                        Insured Declared Value (IDV)
                      </label>
                      {idvNum > 0 ? (
                        <span className="tabular-figures text-[11px] font-semibold text-[#047857]">
                          {formatINR(idvNum)}
                        </span>
                      ) : null}
                    </div>
                    <div className="relative mt-1">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                      >
                        ₹
                      </span>
                      <input
                        id="pol-idv"
                        name="idv"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        value={idvInput}
                        onWheel={blurOnWheel}
                        onChange={(e) => setIdvInput(e.target.value)}
                        placeholder="650000"
                        className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[var(--text-primary)]">
                      Current NCB slab
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Current NCB percentage"
                      className="mt-1 grid grid-cols-6 gap-1"
                    >
                      {NCB_SLABS.map((slab) => {
                        const active = ncbPercent === slab;
                        return (
                          <button
                            key={slab}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setNcbPercent(slab)}
                            className={`pressable tabular-figures min-h-11 rounded-xl border text-xs font-semibold ${
                              active
                                ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                                : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:border-zinc-300"
                            }`}
                          >
                            {slab}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    name="claimTaken"
                    checked={claimTaken}
                    onChange={(e) => setClaimTaken(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300 accent-[#059669]"
                  />
                  <span>
                    Claim taken last year
                    {claimTaken ? (
                      <span className="ml-1.5 font-semibold text-amber-700">
                        (resets next-year NCB to 0%)
                      </span>
                    ) : null}
                  </span>
                </label>
              </>
            ) : null}

            <PolicyAddonPicker
              selectedAddons={selectedAddons}
              onChange={setSelectedAddons}
              policyType={policyType}
              vehicleCategory={selectedVehicle?.vehicleCategory}
              fuelType={selectedVehicle?.fuelType}
              insurerName={insurerName}
              insurerAddons={insurerAddons}
              agencyAddons={agencyAddons}
            />
          </section>

          {/* Section 4: Premium & Notes */}
          <section aria-labelledby="sec-premium" className="space-y-3.5 p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2
                  id="sec-premium"
                  className="heading-tight text-sm font-bold text-[var(--text-primary)]"
                >
                  Premium &amp; notes
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  GST calculates automatically at 18% unless overridden (e.g. 12% GCV third-party).
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {isCustomGst ? (
                  <button
                    type="button"
                    onClick={() => setGstOverride("")}
                    className="pressable rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Reset 18% GST
                  </button>
                ) : null}
                {!isSaod && (tpNum > 0 || isGcvVehicle) ? (
                  <button
                    type="button"
                    onClick={applyGcvGst12}
                    className={`pressable rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      isGcvVehicle
                        ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    12% GCV TP
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {!isTpOnly ? (
                <div>
                  <div className="flex items-baseline justify-between gap-1">
                    <label
                      htmlFor="pol-od"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Own damage (OD) <span className="text-red-600" aria-hidden="true">*</span>
                    </label>
                    {odNum > 0 ? (
                      <span className="tabular-figures text-[11px] font-medium text-zinc-500">
                        {formatINR(odNum)}
                      </span>
                    ) : null}
                  </div>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                    >
                      ₹
                    </span>
                    <input
                      ref={odInputRef}
                      id="pol-od"
                      type="number"
                      inputMode="decimal"
                      required
                      min="0.01"
                      step="0.01"
                      value={odPremium}
                      onWheel={blurOnWheel}
                      onChange={(e) => setOdPremium(e.target.value)}
                      placeholder="e.g. 4500"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              ) : null}

              {!isSaod && !isSplitMode ? (
                <div>
                  <div className="flex items-baseline justify-between gap-1">
                    <label
                      htmlFor="pol-tp"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Third-party (TP) <span className="text-red-600" aria-hidden="true">*</span>
                    </label>
                    {tpNum > 0 ? (
                      <span className="tabular-figures text-[11px] font-medium text-zinc-500">
                        {formatINR(tpNum)}
                      </span>
                    ) : null}
                  </div>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                    >
                      ₹
                    </span>
                    <input
                      ref={tpInputRef}
                      id="pol-tp"
                      type="number"
                      inputMode="decimal"
                      required
                      min="0.01"
                      step="0.01"
                      value={tpPremium}
                      onWheel={blurOnWheel}
                      onChange={(e) => setTpPremium(e.target.value)}
                      placeholder="e.g. 3416"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="pol-gst"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {isSplitMode ? "OD GST override (optional)" : "GST override (optional)"}
                </label>
                <div className="relative mt-1">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                  >
                    ₹
                  </span>
                  <input
                    ref={gstInputRef}
                    id="pol-gst"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={gstOverride}
                    onWheel={blurOnWheel}
                    onChange={(e) => setGstOverride(e.target.value)}
                    placeholder={String(autoGst18)}
                    className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>

            {!premiumCheck.valid && (odPremium !== "" || tpPremium !== "" || gstOverride !== "") ? (
              <p role="alert" className="text-xs font-medium text-[#dc2626]">
                {premiumCheck.error}
              </p>
            ) : premiumCheck.warning ? (
              <p role="status" className="text-xs font-medium text-amber-800">
                {premiumCheck.warning}
              </p>
            ) : null}

            {!isSplitMode ? (
              <div>
                <label
                  htmlFor="pol-notes"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Follow-up notes (optional)
                </label>
                <textarea
                  id="pol-notes"
                  name="followupNotes"
                  rows={2}
                  maxLength={1000}
                  placeholder="Prefers evening WhatsApp reminder before renewal"
                  className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            ) : null}
          </section>

          {/* Policy 2 — Third-Party (TP) Section when entering 2 Companies · Split OD + TP */}
          {isSplitMode ? (
            <section
              aria-labelledby="sec-split-tp"
              className="space-y-3.5 bg-amber-50/25 p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                    Policy 2 · Third-Party (TP)
                  </span>
                  <h2
                    id="sec-split-tp"
                    className="heading-tight text-sm font-bold text-[var(--text-primary)]"
                  >
                    Mandatory legal liability insurer
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {splitTpCalc.isCustomGst ? (
                    <button
                      type="button"
                      onClick={() => setSplitTpGstOverride("")}
                      className="pressable rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Reset 18% GST
                    </button>
                  ) : null}
                  {splitTpCalc.tp > 0 || isGcvVehicle ? (
                    <button
                      type="button"
                      onClick={() => setSplitTpGstOverride(String(splitTpCalc.gcvRecommendedGst))}
                      className={`pressable rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        isGcvVehicle
                          ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                          : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      12% GCV TP
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="field-group">
                  <label
                    htmlFor="split-tp-insurer"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Third-Party (TP) insurer <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <div className="mt-1">
                    <ComboboxInput
                      inputRef={tpInsurerInputRef}
                      id="split-tp-insurer"
                      name="splitTpInsurerName"
                      required
                      maxLength={100}
                      value={splitTpInsurerName}
                      onChange={setSplitTpInsurerName}
                      options={INDIAN_MOTOR_INSURERS}
                      dataError="split-tp-insurer-error"
                      placeholder="ICICI Lombard"
                      className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                    />
                  </div>
                  <p id="split-tp-insurer-error" className="field-error-msg">
                    Enter the Third-Party insurance company name.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="split-tp-number"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    TP policy number (optional)
                  </label>
                  <input
                    id="split-tp-number"
                    type="text"
                    maxLength={64}
                    value={splitTpPolicyNumber}
                    onChange={(e) => setSplitTpPolicyNumber(e.target.value)}
                    placeholder="3005/29104810/00/000"
                    className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono uppercase text-[var(--text-primary)] placeholder:font-sans placeholder:normal-case"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="split-tp-start"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    TP start date <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="split-tp-start"
                    type="date"
                    required
                    value={splitTpStartDate}
                    onChange={(e) => {
                      setSplitTpStartDate(e.target.value);
                      setSplitTpExpiryDate(calculateYearsExpiryISO(e.target.value, 1));
                    }}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="split-tp-expiry"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      TP expiry date <span className="text-red-600" aria-hidden="true">*</span>
                    </label>
                    <div className="flex items-center gap-1">
                      {([1, 3, 5] as const).map((yr) => (
                        <button
                          key={yr}
                          type="button"
                          onClick={() =>
                            setSplitTpExpiryDate(calculateYearsExpiryISO(splitTpStartDate, yr))
                          }
                          className={`pressable rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                            (yr === 5 && isTwoWheeler) || (yr === 3 && !isTwoWheeler)
                              ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                              : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {yr} yr
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    id="split-tp-expiry"
                    type="date"
                    required
                    min={splitTpStartDate}
                    value={splitTpExpiryDate}
                    onChange={(e) => setSplitTpExpiryDate(e.target.value)}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-baseline justify-between gap-1">
                    <label
                      htmlFor="split-tp-prem"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Third-party (TP) premium <span className="text-red-600" aria-hidden="true">*</span>
                    </label>
                    {splitTpCalc.tp > 0 ? (
                      <span className="tabular-figures text-[11px] font-medium text-zinc-500">
                        {formatINR(splitTpCalc.tp)}
                      </span>
                    ) : null}
                  </div>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                    >
                      ₹
                    </span>
                    <input
                      ref={splitTpPremiumRef}
                      id="split-tp-prem"
                      type="number"
                      inputMode="decimal"
                      required
                      min="0.01"
                      step="0.01"
                      value={splitTpPremium}
                      onWheel={blurOnWheel}
                      onChange={(e) => setSplitTpPremium(e.target.value)}
                      placeholder="e.g. 3416"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="split-tp-gst"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    TP GST override (optional)
                  </label>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-400"
                    >
                      ₹
                    </span>
                    <input
                      ref={splitTpGstRef}
                      id="split-tp-gst"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={splitTpGstOverride}
                      onWheel={blurOnWheel}
                      onChange={(e) => setSplitTpGstOverride(e.target.value)}
                      placeholder={String(splitTpCalc.autoGst18)}
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              </div>

              {!splitTpCheck.valid && (splitTpPremium !== "" || splitTpGstOverride !== "") ? (
                <p role="alert" className="text-xs font-medium text-[#dc2626]">
                  {splitTpCheck.error}
                </p>
              ) : splitTpCheck.warning ? (
                <p role="status" className="text-xs font-medium text-amber-800">
                  {splitTpCheck.warning}
                </p>
              ) : null}

              <PolicyAddonPicker
                compact
                selectedAddons={splitTpAddons}
                onChange={setSplitTpAddons}
                policyType="TP_ONLY"
                vehicleCategory={selectedVehicle?.vehicleCategory}
                fuelType={selectedVehicle?.fuelType}
                insurerName={splitTpInsurerName}
                insurerAddons={splitTpInsurerAddons}
                agencyAddons={agencyAddons}
              />

              <div>
                <label
                  htmlFor="pol-notes"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Follow-up notes (optional)
                </label>
                <textarea
                  id="pol-notes"
                  name="followupNotes"
                  rows={2}
                  maxLength={1000}
                  placeholder="Prefers evening WhatsApp reminder before renewal"
                  className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </section>
          ) : null}
        </form>

        {/* Right Sticky Summary Rail (Desktop) & Bottom Summary + Save Card (Mobile) */}
        <PolicySummaryRail
          formId={FORM_ID}
          clientName={selectedClient?.fullName ?? ""}
          vehicle={selectedVehicle}
          insurerName={insurerName}
          policyType={policyType}
          startDate={startDate}
          expiryDate={expiryDate}
          idvNum={idvNum}
          ncbPercent={ncbPercent}
          claimTaken={claimTaken}
          addons={selectedAddons}
          odNum={odNum}
          tpNum={tpNum}
          netNum={netNum}
          gstNum={gstNum}
          isCustomGst={isCustomGst}
          effectiveGstPercent={effectiveGstPercent}
          grossNum={grossNum}
          premiumValid={premiumCheck.valid}
          premiumMissingHint={
            isSaod || isSplitMode
              ? "Enter OD premium"
              : isTpOnly
                ? "Enter TP premium"
                : "Enter OD & TP premium"
          }
          premiumWarning={premiumCheck.warning}
          splitSummary={
            isSplitMode
              ? {
                  tpInsurerName: splitTpInsurerName,
                  tpStartDate: splitTpStartDate,
                  tpExpiryDate: splitTpExpiryDate,
                  tpNetNum: splitTpCalc.net,
                  tpGstNum: splitTpCalc.gst,
                  tpGrossNum: splitTpCalc.gross,
                  tpIsCustomGst: splitTpCalc.isCustomGst,
                  tpEffectiveGstPercent: splitTpCalc.effectiveGstPercent,
                  tpPremiumValid: splitTpCheck.valid,
                  tpPremiumWarning: splitTpCheck.warning,
                  tpAddons: splitTpAddons,
                }
              : null
          }
          isSaving={isSaving}
        />
      </div>

      {/* Sibling Quick-Add Modals (outside <form> + portaled to document.body — zero nested <form>) */}
      <QuickAddClientModal
        isOpen={quickClientOpen}
        initialQuery={quickClientInitialQuery}
        onClose={() => setQuickClientOpen(false)}
        onCreated={(created) => {
          setSelectedClient({
            id: created.id,
            fullName: created.fullName,
            mobileNumber: created.mobileNumber,
            city: created.city,
            subAgentName: created.subAgentName,
          });
          setSelectedClientId(created.id);
          setQuickClientInitialQuery("");
        }}
      />

      {selectedClientId ? (
        <QuickAddVehicleModal
          clientId={selectedClientId}
          isOpen={quickVehicleOpen}
          onClose={() => setQuickVehicleOpen(false)}
          onCreated={(newVehicleId) => {
            void loadClientVehicles(selectedClientId, newVehicleId);
          }}
        />
      ) : null}
    </div>
  );
}
