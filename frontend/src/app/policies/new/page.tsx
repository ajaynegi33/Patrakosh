"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { formatINR, getTodayISTISO } from "@/lib/indianFormat";
import {
  createPolicy,
  getClientDetail,
  type ClientDetail,
  type PolicyType,
  type VehicleWithLatestPolicy,
} from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";
import { ClientVehiclePicker } from "./ClientVehiclePicker";
import { PolicySummaryRail } from "./PolicySummaryRail";

const FORM_ID = "new-policy-form";

const INDIAN_MOTOR_INSURERS = [
  "HDFC ERGO",
  "ICICI Lombard",
  "Bajaj Allianz",
  "Tata AIG",
  "Go Digit",
  "New India Assurance",
  "SBI General",
  "Reliance General",
  "Cholamandalam MS",
  "Shriram General",
  "National Insurance",
  "Oriental Insurance",
  "United India Insurance",
  "Kotak General",
] as const;

const TOP_INSURER_CHIPS = INDIAN_MOTOR_INSURERS.slice(0, 6);

const POLICY_TYPES: ReadonlyArray<{ value: PolicyType; label: string; hint: string }> = [
  { value: "COMPREHENSIVE", label: "Comprehensive", hint: "OD + TP" },
  { value: "SAOD", label: "Standalone OD", hint: "OD only" },
  { value: "TP_ONLY", label: "Third-Party", hint: "Liability only" },
];

const NCB_SLABS = [0, 20, 25, 35, 45, 50] as const;

const COMMON_MOTOR_ADDONS = [
  "Zero Dep",
  "Engine Protect",
  "RSA",
  "RTI",
  "Consumables",
  "Key Cover",
  "CPA Cover",
  "IMT-23",
] as const;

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

  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);

  const [selectedClientId, setSelectedClientId] = useState(preselectedClientId);
  const [selectedClient, setSelectedClient] = useState<Pick<
    ClientDetail,
    "id" | "fullName" | "mobileNumber" | "city" | "subAgentName"
  > | null>(null);
  const [isLoadingClient, setIsLoadingClient] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleWithLatestPolicy[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(preselectedVehicleId);

  const [policyType, setPolicyType] = useState<PolicyType>("COMPREHENSIVE");
  const [insurerName, setInsurerName] = useState("");
  const [initialTodayISO] = useState(() => getTodayISTISO());
  const [startDate, setStartDate] = useState(initialTodayISO);
  const [expiryDate, setExpiryDate] = useState(() => calculateYearsExpiryISO(initialTodayISO, 1));
  const [tpExpiryDate, setTpExpiryDate] = useState("");

  const [idvInput, setIdvInput] = useState("");
  const [ncbPercent, setNcbPercent] = useState<number>(0);
  const [claimTaken, setClaimTaken] = useState(false);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);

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

  const isTpOnly = policyType === "TP_ONLY";
  const isSaod = policyType === "SAOD";

  const idvNum = isTpOnly ? 0 : Math.max(0, Number.parseFloat(idvInput) || 0);
  const odNum = isTpOnly ? 0 : Math.max(0, Number.parseFloat(odPremium) || 0);
  const tpNum = isSaod ? 0 : Math.max(0, Number.parseFloat(tpPremium) || 0);
  const netNum = Math.round((odNum + tpNum) * 100) / 100;
  const isCustomGst = gstOverride.trim() !== "";
  const autoGst18 = Math.round(netNum * 0.18 * 100) / 100;
  const gstNum = isCustomGst
    ? Math.max(0, Number.parseFloat(gstOverride) || 0)
    : autoGst18;
  const grossNum = Math.round((netNum + gstNum) * 100) / 100;

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;

  const toggleAddon = (tag: string) => {
    setSelectedAddons((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const applyGcvGst12 = () => {
    // Indian GCV third-party attracts 12% GST while OD attracts 18% GST.
    const gcvGst = Math.round((odNum * 0.18 + tpNum * 0.12) * 100) / 100;
    setGstOverride(String(gcvGst));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    if (!selectedClientId || !selectedVehicleId) {
      toast.error("Choose a client and vehicle before saving.");
      return;
    }

    const fd = new FormData(event.currentTarget);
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
        addons: isTpOnly ? [] : selectedAddons,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
        gstAmountInr: isCustomGst ? gstNum : undefined,
        followupNotes: String(fd.get("followupNotes") ?? "").trim(),
      });
      toast.success("Policy saved");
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
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Page Header */}
      <div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.85} />
          {backLabel}
        </Link>
        <h1 className="heading-tight mt-2 text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
          New motor policy
        </h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Record coverage, Indian NCB slab, and premium breakdown.
        </p>
      </div>

      {/* Asymmetric 2-Column Workspace (Form + Sticky Live Policy Summary Rail) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_348px] lg:items-start">
        <form
          id={FORM_ID}
          ref={formRef}
          onSubmit={handleSubmit}
          className="surface-card divide-y divide-[var(--border-subtle)] rounded-2xl"
        >
          {/* Section 1: Client & Vehicle */}
          <section aria-labelledby="sec-client-vehicle" className="p-4 sm:p-6">
            <h2
              id="sec-client-vehicle"
              className="heading-tight text-sm font-bold text-[var(--text-primary)]"
            >
              Client &amp; vehicle
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Search an existing owner or add a walk-in client without leaving this page.
            </p>
            <div className="mt-4">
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
                onVehicleCreated={(newVehicleId) => {
                  void loadClientVehicles(selectedClientId, newVehicleId);
                }}
              />
            </div>
          </section>

          {/* Section 2: Policy & Coverage Dates */}
          <section aria-labelledby="sec-policy-dates" className="space-y-4 p-4 sm:p-6">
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

            {/* 3-Way Segmented Policy Type */}
            <div>
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Policy type *
              </span>
              <div
                role="radiogroup"
                aria-label="Policy type"
                className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1"
              >
                {POLICY_TYPES.map((option) => {
                  const active = policyType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setPolicyType(option.value)}
                      className={`pressable min-h-11 rounded-lg px-2 py-1.5 text-center ${
                        active
                          ? "bg-white text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="block text-xs font-semibold">{option.label}</span>
                      <span className="block text-[10px] text-zinc-500">{option.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Insurer + Policy Number */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="field-group">
                <label
                  htmlFor="pol-insurer"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Insurer *
                </label>
                <input
                  id="pol-insurer"
                  name="insurerName"
                  type="text"
                  list="indian-insurers-list"
                  required
                  maxLength={100}
                  value={insurerName}
                  onChange={(e) => setInsurerName(e.target.value)}
                  data-error="pol-insurer-error"
                  placeholder="HDFC ERGO"
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)] placeholder:text-zinc-500"
                />
                <p id="pol-insurer-error" className="field-error-msg">
                  Enter the insurance company name.
                </p>
                <datalist id="indian-insurers-list">
                  {INDIAN_MOTOR_INSURERS.map((ins) => (
                    <option key={ins} value={ins} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="pol-number"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Policy number (optional)
                </label>
                <input
                  id="pol-number"
                  name="policyNumber"
                  type="text"
                  maxLength={64}
                  placeholder="2311204958120300"
                  className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono uppercase text-[var(--text-primary)] placeholder:font-sans placeholder:normal-case placeholder:text-zinc-500"
                />
                <span className="mt-1 block text-[11px] text-[var(--text-secondary)]">
                  Leave blank if the PDF hasn&apos;t arrived yet.
                </span>
              </div>
            </div>

            {/* Quick 1-Tap Popular Insurer Chips */}
            <div className="flex flex-wrap gap-1.5">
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
                    {ins}
                  </button>
                );
              })}
            </div>

            {/* Dates + Quick Term Presets */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="field-group">
                <label
                  htmlFor="pol-start"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Start date *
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
                    Expiry date *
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
              <div className="rounded-xl bg-[var(--surface-canvas)] p-3.5">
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
                      className="pressable rounded-md border border-[var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      +3 yr car
                    </button>
                    <button
                      type="button"
                      onClick={() => setTpExpiryDate(calculateYearsExpiryISO(startDate, 5))}
                      className="pressable rounded-md border border-[var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      +5 yr 2W
                    </button>
                  </div>
                </div>
                <input
                  id="pol-tp-expiry"
                  name="thirdPartyExpiryDate"
                  type="date"
                  value={tpExpiryDate}
                  onChange={(e) => setTpExpiryDate(e.target.value)}
                  className="tabular-figures mt-2 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 sm:w-64"
                />
              </div>
            ) : null}
          </section>

          {/* Section 3: Valuation, NCB & Add-ons (Hidden for TP_ONLY) */}
          {!isTpOnly ? (
            <section aria-labelledby="sec-valuation" className="space-y-4 p-4 sm:p-6">
              <div>
                <h2
                  id="sec-valuation"
                  className="heading-tight text-sm font-bold text-[var(--text-primary)]"
                >
                  Valuation, NCB &amp; add-ons
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Insured Declared Value, current IRDAI No Claim Bonus slab, and riders.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500"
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
                      onChange={(e) => setIdvInput(e.target.value)}
                      placeholder="650000"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)] placeholder:text-zinc-500"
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

              {/* Add-on Toggle Chips */}
              <div>
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  Add-ons
                </span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {COMMON_MOTOR_ADDONS.map((tag) => {
                    const active = selectedAddons.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleAddon(tag)}
                        className={`pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
                          active
                            ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                            : "border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:border-zinc-300"
                        }`}
                      >
                        {active ? <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> : null}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : null}

          {/* Section 4: Premium & Notes */}
          <section aria-labelledby="sec-premium" className="space-y-4 p-4 sm:p-6">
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
                {!isSaod && tpNum > 0 ? (
                  <button
                    type="button"
                    onClick={applyGcvGst12}
                    className="pressable rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    12% GCV TP
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              {!isTpOnly ? (
                <div>
                  <label
                    htmlFor="pol-od"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Own damage (OD)
                  </label>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500"
                    >
                      ₹
                    </span>
                    <input
                      id="pol-od"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={odPremium}
                      onChange={(e) => setOdPremium(e.target.value)}
                      placeholder="0"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)] placeholder:text-zinc-500"
                    />
                  </div>
                </div>
              ) : null}

              {!isSaod ? (
                <div>
                  <label
                    htmlFor="pol-tp"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Third-party (TP)
                  </label>
                  <div className="relative mt-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500"
                    >
                      ₹
                    </span>
                    <input
                      id="pol-tp"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={tpPremium}
                      onChange={(e) => setTpPremium(e.target.value)}
                      placeholder="0"
                      className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)] placeholder:text-zinc-500"
                    />
                  </div>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="pol-gst"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  GST override (optional)
                </label>
                <div className="relative mt-1">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500"
                  >
                    ₹
                  </span>
                  <input
                    id="pol-gst"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={gstOverride}
                    onChange={(e) => setGstOverride(e.target.value)}
                    placeholder={String(autoGst18)}
                    className="tabular-figures min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-7 pr-3 text-[var(--text-primary)] placeholder:text-zinc-500"
                  />
                </div>
              </div>
            </div>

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
                className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)] placeholder:text-zinc-500"
              />
            </div>
          </section>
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
          addonsCount={selectedAddons.length}
          odNum={odNum}
          tpNum={tpNum}
          netNum={netNum}
          gstNum={gstNum}
          isCustomGst={isCustomGst}
          grossNum={grossNum}
          isSaving={isSaving}
        />
      </div>
    </div>
  );
}
