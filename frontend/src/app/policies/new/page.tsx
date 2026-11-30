"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { formatINR, formatVehiclePlate, getTodayISTISO } from "@/lib/indianFormat";
import {
  createPolicy,
  getClientDetail,
  listClients,
  type ClientListItem,
  type PolicyType,
  type VehicleWithLatestPolicy,
} from "@/lib/patrakoshApi";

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

function calculateOneYearExpiryISO(startISO: string): string {
  const parts = startISO.split("-");
  if (parts.length !== 3) return "";
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return "";
  const dt = new Date(Date.UTC(y + 1, m - 1, d - 1));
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

  const [clientResults, setClientResults] = useState<ClientListItem[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const [isSearchingClients, setIsSearchingClients] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState(preselectedClientId);
  const [selectedClientLabel, setSelectedClientLabel] = useState("");
  const [vehicles, setVehicles] = useState<VehicleWithLatestPolicy[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(preselectedVehicleId);
  const [policyType, setPolicyType] = useState<PolicyType>("COMPREHENSIVE");

  const [initialTodayISO] = useState(() => getTodayISTISO());
  const [startDate, setStartDate] = useState(initialTodayISO);
  const [expiryDate, setExpiryDate] = useState(() => calculateOneYearExpiryISO(initialTodayISO));
  const [odPremium, setOdPremium] = useState("0");
  const [tpPremium, setTpPremium] = useState("0");
  const [gstOverride, setGstOverride] = useState("");
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (selectedClientId) return;
    let active = true;
    setIsSearchingClients(true);
    const timer = window.setTimeout(() => {
      void listClients({
        search: clientSearch.trim() || undefined,
        limit: 25,
        offset: 0,
      })
        .then((res) => {
          if (active) setClientResults(res.items);
        })
        .catch(() => {
          if (active) setClientResults([]);
        })
        .finally(() => {
          if (active) setIsSearchingClients(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [clientSearch, selectedClientId]);

  useEffect(() => {
    if (!selectedClientId) {
      setSelectedClientLabel("");
      setVehicles([]);
      setSelectedVehicleId("");
      return;
    }
    void getClientDetail(selectedClientId)
      .then((res) => {
        setSelectedClientLabel(`${res.client.fullName} (+91 ${res.client.mobileNumber})`);
        setVehicles(res.client.vehicles);
        if (
          preselectedVehicleId &&
          res.client.vehicles.some((v) => v.id === preselectedVehicleId)
        ) {
          setSelectedVehicleId(preselectedVehicleId);
        } else {
          setSelectedVehicleId(res.client.vehicles[0]?.id ?? "");
        }
      })
      .catch(() => setVehicles([]));
  }, [preselectedVehicleId, selectedClientId]);

  const odNum = Number.parseFloat(odPremium) || 0;
  const tpNum = Number.parseFloat(tpPremium) || 0;
  const netNum = Math.round((odNum + tpNum) * 100) / 100;
  const gstNum =
    gstOverride.trim() !== ""
      ? Math.max(0, Number.parseFloat(gstOverride) || 0)
      : Math.round(netNum * 0.18 * 100) / 100;
  const grossNum = Math.round((netNum + gstNum) * 100) / 100;

  const toggleAddon = (tag: string) => {
    setSelectedAddons((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    if (!selectedVehicleId) {
      toast.error("Please select a client and vehicle first.");
      return;
    }

    const fd = new FormData(event.currentTarget);
    setIsSaving(true);
    try {
      await createPolicy({
        vehicleId: selectedVehicleId,
        insurerName: String(fd.get("insurerName") ?? "").trim(),
        policyNumber: String(fd.get("policyNumber") ?? "").trim(),
        policyType,
        policyStartDate: startDate,
        policyExpiryDate: expiryDate || undefined,
        thirdPartyExpiryDate: String(fd.get("thirdPartyExpiryDate") ?? "").trim() || undefined,
        insuredDeclaredValueInr: Number.parseFloat(String(fd.get("idv") ?? "0")) || 0,
        noClaimBonusPercent: Number.parseInt(String(fd.get("ncb") ?? "0"), 10) || 0,
        claimTakenPreviousYear: fd.get("claimTaken") === "on",
        addons: selectedAddons,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
        gstAmountInr: gstOverride.trim() !== "" ? gstNum : undefined,
        followupNotes: String(fd.get("followupNotes") ?? "").trim(),
      });
      toast.success("Motor policy saved to Patrakosh");
      router.push(selectedClientId ? `/clients/view?id=${encodeURIComponent(selectedClientId)}` : "/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save policy");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="heading-tight text-lg font-bold text-[var(--text-primary)]">
            Add Motor Insurance Policy
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Auto-computes Indian 1-year expiry (+1 yr − 1 day), Net &amp; 18% GST.
          </p>
        </div>
        <Link
          href="/clients"
          className="text-xs font-semibold text-[var(--brand-interactive)] underline"
        >
          Need to add a new client/vehicle?
        </Link>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-white p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pol-client-search" className="block text-xs font-semibold text-[var(--text-primary)]">
              Client *
            </label>
            {selectedClientId ? (
              <div className="mt-1 flex min-h-11 items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs">
                <span className="min-w-0 truncate font-semibold text-[var(--brand-primary)]">
                  {selectedClientLabel || "Loading client…"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClientId("");
                    setClientSearch("");
                  }}
                  aria-label="Change selected client"
                  className="pressable inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
                >
                  <X className="h-3 w-3" />
                  Change
                </button>
              </div>
            ) : (
              <div className="mt-1 space-y-1.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="pol-client-search"
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Search client by name or mobile…"
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-[var(--text-primary)]"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] divide-y divide-slate-200">
                  {isSearchingClients ? (
                    <p className="px-3 py-2 text-xs text-slate-500">Searching clients…</p>
                  ) : clientResults.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-slate-500">
                      No clients matched.{" "}
                      <Link href="/clients" className="font-semibold text-[var(--brand-interactive)] underline">
                        Add client
                      </Link>
                    </p>
                  ) : (
                    clientResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(c.id);
                          setSelectedClientLabel(`${c.fullName} (+91 ${c.mobileNumber})`);
                        }}
                        className="flex w-full items-center justify-between gap-2 bg-white px-3 py-2 text-left text-xs hover:bg-blue-50/70"
                      >
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {c.fullName}
                        </span>
                        <span className="tabular-figures shrink-0 text-[11px] text-slate-500">
                          +91 {c.mobileNumber}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="pol-vehicle" className="block text-xs font-semibold text-[var(--text-primary)]">
              Vehicle *
            </label>
            <select
              id="pol-vehicle"
              required
              disabled={!selectedClientId}
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-50"
            >
              <option value="">
                {selectedClientId ? "Select vehicle…" : "Pick a client first"}
              </option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {formatVehiclePlate(v.registrationNumber, v.isUnregisteredNew)} · {v.makeAndModel}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pol-insurer" className="block text-xs font-semibold text-[var(--text-primary)]">
              Insurer Name *
            </label>
            <input
              id="pol-insurer"
              name="insurerName"
              type="text"
              list="indian-insurers-list"
              required
              maxLength={100}
              placeholder="e.g. HDFC ERGO"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <datalist id="indian-insurers-list">
              {INDIAN_MOTOR_INSURERS.map((ins) => (
                <option key={ins} value={ins} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="pol-number" className="block text-xs font-semibold text-[var(--text-primary)]">
              Policy Number (optional)
            </label>
            <input
              id="pol-number"
              name="policyNumber"
              type="text"
              maxLength={64}
              placeholder="Can fill once PDF arrives"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="pol-type" className="block text-xs font-semibold text-[var(--text-primary)]">
              Policy Type *
            </label>
            <select
              id="pol-type"
              value={policyType}
              onChange={(e) => setPolicyType(e.target.value as PolicyType)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="COMPREHENSIVE">Comprehensive</option>
              <option value="SAOD">Standalone OD (SAOD)</option>
              <option value="TP_ONLY">Third-Party Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="pol-start" className="block text-xs font-semibold text-[var(--text-primary)]">
              Start Date *
            </label>
            <input
              id="pol-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setExpiryDate(calculateOneYearExpiryISO(e.target.value));
              }}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="pol-expiry" className="block text-xs font-semibold text-[var(--text-primary)]">
              Expiry Date *
            </label>
            <input
              id="pol-expiry"
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        {policyType === "SAOD" ? (
          <div>
            <label htmlFor="pol-tp-expiry" className="block text-xs font-semibold text-[var(--text-primary)]">
              Long-Term Third-Party (TP) Expiry Date (3-yr Car / 5-yr 2W)
            </label>
            <input
              id="pol-tp-expiry"
              name="thirdPartyExpiryDate"
              type="date"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 sm:w-64"
            />
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="pol-idv" className="block text-xs font-semibold text-[var(--text-primary)]">
              IDV (₹)
            </label>
            <input
              id="pol-idv"
              name="idv"
              type="number"
              inputMode="decimal"
              min="0"
              defaultValue="0"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="pol-ncb" className="block text-xs font-semibold text-[var(--text-primary)]">
              Current NCB %
            </label>
            <select
              id="pol-ncb"
              name="ncb"
              defaultValue="0"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="0">0%</option>
              <option value="20">20%</option>
              <option value="25">25%</option>
              <option value="35">35%</option>
              <option value="45">45%</option>
              <option value="50">50%</option>
            </select>
          </div>
          <label className="col-span-2 flex cursor-pointer items-center gap-2 pt-2 text-xs font-medium text-[var(--text-secondary)] sm:col-span-1 sm:pt-6">
            <input type="checkbox" name="claimTaken" className="h-4 w-4 rounded border-slate-300" />
            Claim taken last yr
          </label>
        </div>

        {/* Add-on chips */}
        <div>
          <span className="block text-xs font-semibold text-[var(--text-primary)]">Add-ons</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {COMMON_MOTOR_ADDONS.map((tag) => {
              const active = selectedAddons.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleAddon(tag)}
                  className={`pressable min-h-9 rounded-full border px-3 text-xs font-semibold ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                      : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-slate-700"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Premium breakdown */}
        <div className="rounded-xl bg-[var(--surface-canvas)] p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label htmlFor="pol-od" className="block text-xs font-semibold text-[var(--text-primary)]">
                OD Premium (₹)
              </label>
              <input
                id="pol-od"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={odPremium}
                onChange={(e) => setOdPremium(e.target.value)}
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="pol-tp" className="block text-xs font-semibold text-[var(--text-primary)]">
                TP Premium (₹)
              </label>
              <input
                id="pol-tp"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={tpPremium}
                onChange={(e) => setTpPremium(e.target.value)}
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="pol-gst" className="block text-xs font-semibold text-[var(--text-primary)]">
                GST Override (blank = 18%)
              </label>
              <input
                id="pol-gst"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={gstOverride}
                onChange={(e) => setGstOverride(e.target.value)}
                placeholder={String(Math.round(netNum * 0.18 * 100) / 100)}
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
            <span className="tabular-figures text-[var(--text-secondary)]">
              Net {formatINR(netNum, true)} + GST {formatINR(gstNum, true)}
            </span>
            <span className="tabular-figures text-sm font-bold text-[var(--brand-primary)]">
              Gross {formatINR(grossNum, true)}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="pol-notes" className="block text-xs font-semibold text-[var(--text-primary)]">
            Follow-up Notes
          </label>
          <textarea
            id="pol-notes"
            name="followupNotes"
            rows={2}
            maxLength={1000}
            placeholder="Any special endorsements or renewal instructions…"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-amber-300" />
          )}
          Save Motor Policy
        </button>
      </form>
    </div>
  );
}
