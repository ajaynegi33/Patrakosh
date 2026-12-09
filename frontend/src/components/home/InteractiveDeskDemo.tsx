"use client";

import { useMemo, useRef, useState } from "react";
import {
  Check,
  FileText,
  FolderLock,
  MessageCircle,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HumanAvatar } from "@/components/HumanAvatar";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { VehicleIcon } from "@/components/VehicleIcon";
import {
  buildWhatsAppReminderText,
  formatIndianDate,
  formatINR,
  formatINRCompact,
  formatPolicyTypeLabel,
  pluralize,
  type WhatsAppLanguage,
} from "@/lib/indianFormat";
import { DEMO_POLICIES, DEMO_SUMMARY, type DemoRenewalItem } from "./demoData";

type DemoFilterKey = "all" | "7d" | "30d" | "break_in" | "active";
type DetailTabKey = "remind" | "docs";

const FILTER_TABS: ReadonlyArray<{ key: DemoFilterKey; label: string }> = [
  { key: "all", label: "All Due" },
  { key: "7d", label: "≤7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "break_in", label: "Break-in" },
  { key: "active", label: "Active" },
];

const WHATSAPP_LANGS: ReadonlyArray<{ key: WhatsAppLanguage; label: string }> = [
  { key: "hinglish", label: "Hinglish" },
  { key: "english", label: "English" },
  { key: "hindi", label: "Hindi" },
];

function getUrgencyBadge(item: DemoRenewalItem): { label: string; className: string } {
  if (item.urgencyBucket === "LAPSED_BREAK_IN") {
    return {
      label: `Break-in ${Math.abs(item.daysRemaining)}d`,
      className: "bg-[#fef2f2] text-[#dc2626] ring-1 ring-inset ring-red-200",
    };
  }
  if (item.urgencyBucket === "URGENT_7D") {
    return {
      label: `${pluralize(item.daysRemaining, "day", "days")} left`,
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

function matchesFilter(item: DemoRenewalItem, filter: DemoFilterKey): boolean {
  if (filter === "all") return true;
  if (filter === "break_in") return item.urgencyBucket === "LAPSED_BREAK_IN";
  if (filter === "7d") return item.urgencyBucket === "URGENT_7D";
  if (filter === "30d") return item.urgencyBucket === "UPCOMING_30D";
  return item.urgencyBucket === "ACTIVE";
}

export function InteractiveDeskDemo() {
  const [activeFilter, setActiveFilter] = useState<DemoFilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(DEMO_POLICIES[0].id);
  const [detailTab, setDetailTab] = useState<DetailTabKey>("remind");
  const [waLang, setWaLang] = useState<WhatsAppLanguage>("hinglish");
  const [notesById, setNotesById] = useState<Record<string, string>>(() =>
    Object.fromEntries(DEMO_POLICIES.map((p) => [p.id, p.defaultNote])),
  );
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);

  const filteredPolicies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return DEMO_POLICIES.filter((item) => {
      if (!matchesFilter(item, activeFilter)) return false;
      if (!q) return true;
      return (
        item.clientName.toLowerCase().includes(q) ||
        item.registrationNumber.toLowerCase().includes(q) ||
        item.makeAndModel.toLowerCase().includes(q) ||
        item.insurerName.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q)
      );
    });
  }, [activeFilter, searchQuery]);

  const selectedItem =
    filteredPolicies.find((p) => p.id === selectedId) ??
    filteredPolicies[0] ??
    DEMO_POLICIES[0];

  const reminderText = useMemo(
    () =>
      buildWhatsAppReminderText({
        mobileNumber: selectedItem.mobileNumber,
        clientFullName: selectedItem.clientName,
        registrationNumber: selectedItem.registrationNumber,
        makeAndModel: selectedItem.makeAndModel,
        policyExpiryDate: selectedItem.policyExpiryDate,
        insurerName: selectedItem.insurerName,
        policyType: selectedItem.policyType,
        language: waLang,
      }),
    [selectedItem, waLang],
  );

  const previewDoc =
    selectedItem.documents.find((d) => d.id === previewDocId) ?? null;

  const handleSelectPolicy = (item: DemoRenewalItem) => {
    setSelectedId(item.id);
    setPreviewDocId(null);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      detailPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleQuickPrompt = (prompt: "break_in" | "hindi" | "docs") => {
    if (prompt === "break_in") {
      setSearchQuery("");
      setActiveFilter("break_in");
      setSelectedId("demo-creta");
      setDetailTab("remind");
      setPreviewDocId(null);
    } else if (prompt === "hindi") {
      setSearchQuery("");
      setActiveFilter("all");
      setWaLang("hindi");
      setDetailTab("remind");
    } else {
      setSearchQuery("");
      setActiveFilter("all");
      setSelectedId("demo-nexon-ev");
      setDetailTab("docs");
      setPreviewDocId("doc-ev-aadhaar");
    }
  };

  const handleDemoWhatsApp = () => {
    toast.success("Opens WhatsApp pre-typed at ₹0 cost", {
      description: `In your live Patrakosh desk, tapping this opens WhatsApp directly for ${selectedItem.clientName} with the ${waLang} reminder ready to send.`,
    });
  };

  const handleSaveDemoNote = () => {
    toast.success("Follow-up note saved", {
      description: `Updated call note for ${selectedItem.clientName} (${selectedItem.makeAndModel}).`,
    });
  };

  return (
    <div className="space-y-4">
      {/* Guided quick-try chips above the preview */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--brand-warm)]" aria-hidden="true" />
          Try clicking:
        </span>
        <button
          type="button"
          onClick={() => handleQuickPrompt("break_in")}
          className="pressable btn-secondary-hover min-h-9 rounded-full border border-[var(--border-subtle)] bg-white px-3.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
        >
          Filter &ldquo;Break-in&rdquo;
        </button>
        <button
          type="button"
          onClick={() => handleQuickPrompt("hindi")}
          className="pressable btn-secondary-hover min-h-9 rounded-full border border-[var(--border-subtle)] bg-white px-3.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
        >
          Switch WhatsApp to Hindi
        </button>
        <button
          type="button"
          onClick={() => handleQuickPrompt("docs")}
          className="pressable btn-secondary-hover min-h-9 rounded-full border border-[var(--border-subtle)] bg-white px-3.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
        >
          Check RC &amp; Masked Aadhaar
        </button>
      </div>

      {/* Concentric browser-framed live desk preview */}
      <div className="rounded-[22px] border border-[var(--border-subtle)] bg-white/90 p-2 shadow-[0_12px_36px_rgba(15,23,42,0.06)] sm:p-2.5">
        <div className="overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          {/* Browser chrome header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-white px-3.5 py-2.5 sm:px-4">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
            </div>

            <div className="order-3 w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-1 text-center font-mono text-[11px] text-[var(--text-secondary)] sm:order-2 sm:w-auto sm:min-w-[260px]">
              patrakosh.in/renewals
            </div>

            <div className="order-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] sm:order-3">
              <span className="h-2 w-2 rounded-full bg-[var(--brand-primary)]" aria-hidden="true" />
              <span>Interactive preview · Sample data</span>
            </div>
          </div>

          {/* Desk Content */}
          <div className="space-y-4 p-3 sm:p-5">
            {/* Desk Header */}
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                  Renewals Desk
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  6 sample motor policies · Track expiries, send ₹0 WhatsApp reminders, and check RC &amp; KYC docs.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-1 text-xs font-semibold text-[#047857]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Sharma Motor Agency (Sample)
              </span>
            </div>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="surface-card rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  <span className="h-2 w-2 rounded-full bg-[#dc2626]" aria-hidden="true" />
                  Urgent ≤7d
                </div>
                <p className="tabular-figures mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
                  {DEMO_SUMMARY.urgentCount}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">Needs call this week</p>
              </div>

              <div className="surface-card rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  <span className="h-2 w-2 rounded-full bg-[#d97706]" aria-hidden="true" />
                  Break-in
                </div>
                <p className="tabular-figures mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
                  {DEMO_SUMMARY.breakInCount}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">Needs inspection</p>
              </div>

              <div className="surface-card rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
                  Month Pipeline
                </div>
                <p className="tabular-figures mt-1.5 text-2xl font-bold text-[#059669]">
                  {formatINRCompact(DEMO_SUMMARY.monthPipelineInr)}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">Gross renewal value</p>
              </div>

              <div className="surface-card rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  <span className="h-2 w-2 rounded-full bg-[#111827]" aria-hidden="true" />
                  Active Book
                </div>
                <p className="tabular-figures mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
                  {DEMO_SUMMARY.activeBookCount}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">6 clients · 6 vehicles</p>
              </div>
            </div>

            {/* Filter Tabs + Live Search */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter sample renewals"
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
              >
                {FILTER_TABS.map((tab) => {
                  const isActive = activeFilter === tab.key;
                  const count = DEMO_POLICIES.filter((p) => matchesFilter(p, tab.key)).length;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setActiveFilter(tab.key);
                        setPreviewDocId(null);
                      }}
                      className={`pressable inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)] ${
                        isActive
                          ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]"
                          : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-figures text-[11px] opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search sample policies by plate, client, or vehicle"
                  placeholder="Search plate, client, vehicle…"
                  className="min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-white py-1.5 pr-8 pl-9 text-base text-[var(--text-primary)] sm:text-sm"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear sample search"
                    className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Master-Detail Split */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.22fr)_minmax(0,1fr)]">
              {/* Left: Policy Queue */}
              <div className="surface-card overflow-hidden rounded-xl">
                {filteredPolicies.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      No sample policies match &ldquo;{searchQuery}&rdquo;
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Try searching &ldquo;Creta&rdquo;, &ldquo;DL8C&rdquo;, or clear filters to see all 6 policies.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setActiveFilter("all");
                      }}
                      className="pressable btn-secondary-hover mt-4 min-h-9 rounded-lg border border-[var(--border-subtle)] bg-white px-3.5 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <ul role="list" className="divide-y divide-[var(--border-subtle)]">
                    {filteredPolicies.map((item) => {
                      const isSelected = item.id === selectedItem.id;
                      const badge = getUrgencyBadge(item);
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectPolicy(item)}
                            aria-current={isSelected ? "true" : undefined}
                            className={`flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--brand-primary)] ${
                              isSelected
                                ? "bg-[#ecfdf5]/80"
                                : "hover-card bg-white"
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <IndianNumberPlate
                                  registrationNumber={item.registrationNumber}
                                  category={item.vehicleCategory}
                                  fuelType={item.fuelType}
                                  size="sm"
                                />
                                <span
                                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                <span className="inline-flex items-center rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 whitespace-nowrap">
                                  {formatPolicyTypeLabel(item.policyType)}
                                </span>
                                <span className="tabular-figures text-[11px] text-[var(--text-secondary)]">
                                  {formatIndianDate(item.policyExpiryDate)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <VehicleIcon
                                  category={item.vehicleCategory}
                                  makeAndModel={item.makeAndModel}
                                  fuelType={item.fuelType}
                                  subtype={item.vehicleSubtype}
                                  size={28}
                                  framed={false}
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                    {item.clientName}
                                  </p>
                                  <p className="truncate text-xs text-[var(--text-secondary)]">
                                    {item.makeAndModel} · {item.insurerName}
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 text-right">
                              <p className="tabular-figures text-sm font-bold text-[var(--text-primary)]">
                                {formatINR(item.grossPremiumInr)}
                              </p>
                              <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-[var(--brand-primary)] uppercase">
                                {item.documents.length} docs
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Right: Live Detail & Action Panel */}
              <div
                ref={detailPanelRef}
                className="surface-card flex flex-col justify-between gap-4 rounded-xl p-4"
              >
                <div className="space-y-4">
                  {/* Selected Vehicle & Client Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <VehicleIcon
                        category={selectedItem.vehicleCategory}
                        makeAndModel={selectedItem.makeAndModel}
                        fuelType={selectedItem.fuelType}
                        subtype={selectedItem.vehicleSubtype}
                        size={44}
                      />
                      <div className="min-w-0 space-y-1">
                        <IndianNumberPlate
                          registrationNumber={selectedItem.registrationNumber}
                          category={selectedItem.vehicleCategory}
                          fuelType={selectedItem.fuelType}
                          size="sm"
                        />
                        <p className="truncate text-xs font-medium text-[var(--text-secondary)]">
                          {selectedItem.makeAndModel} · {selectedItem.insurerName}
                        </p>
                      </div>
                    </div>
                    <span className="tabular-figures shrink-0 text-sm font-bold text-[var(--text-primary)]">
                      {formatINR(selectedItem.grossPremiumInr)}
                    </span>
                  </div>

                  {/* Client Strip */}
                  <div className="flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
                    <HumanAvatar name={selectedItem.clientName} seed={selectedItem.id} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {selectedItem.clientName}
                      </p>
                      <p className="tabular-figures truncate text-xs text-[var(--text-secondary)]">
                        {selectedItem.mobileNumber} · {selectedItem.city}
                      </p>
                    </div>
                  </div>

                  {/* Expiry & NCB Metrics */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                        Expiry Date
                      </p>
                      <p className="tabular-figures mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                        {formatIndianDate(selectedItem.policyExpiryDate)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                        NCB Progression
                      </p>
                      <p className="tabular-figures mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                        {selectedItem.currentNcbPercent}% → {selectedItem.nextNcbPercent}%
                      </p>
                      {selectedItem.ncbNote ? (
                        <p className="text-[10px] font-medium text-[#dc2626]">
                          {selectedItem.ncbNote}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Sub-tabs: Remind & Notes vs Client Docs */}
                  <div
                    role="tablist"
                    aria-label="Policy actions"
                    className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailTab === "remind"}
                      onClick={() => setDetailTab("remind")}
                      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                        detailTab === "remind"
                          ? "bg-white text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Remind &amp; Notes
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={detailTab === "docs"}
                      onClick={() => setDetailTab("docs")}
                      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                        detailTab === "docs"
                          ? "bg-white text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <FolderLock className="h-3.5 w-3.5" aria-hidden="true" />
                      Client Docs ({selectedItem.documents.length})
                    </button>
                  </div>

                  {detailTab === "remind" ? (
                    <div className="space-y-3">
                      {/* WhatsApp Composer */}
                      <div className="rounded-xl border border-[#bbf7d0] bg-[#ecfdf5]/75 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#065f46]">
                            WhatsApp (₹0)
                          </span>
                          <div
                            role="tablist"
                            aria-label="WhatsApp reminder language"
                            className="inline-flex rounded-lg border border-[#a7f3d0] bg-white p-0.5"
                          >
                            {WHATSAPP_LANGS.map((lang) => (
                              <button
                                key={lang.key}
                                type="button"
                                role="tab"
                                aria-selected={waLang === lang.key}
                                onClick={() => setWaLang(lang.key)}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  waLang === lang.key
                                    ? "bg-[#059669] text-white"
                                    : "text-zinc-600"
                                }`}
                              >
                                {lang.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs leading-relaxed text-[#064e3b]">
                          {reminderText}
                        </p>

                        <button
                          type="button"
                          onClick={handleDemoWhatsApp}
                          className="pressable btn-whatsapp-hover mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--action-whatsapp)] px-3.5 text-xs font-semibold text-white"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          Send WhatsApp Reminder
                        </button>
                      </div>

                      {/* Follow-up Note */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="demo-followup-note"
                          className="block text-xs font-semibold text-[var(--text-primary)]"
                        >
                          Call / Follow-up Note
                        </label>
                        <textarea
                          id="demo-followup-note"
                          rows={2}
                          value={notesById[selectedItem.id] ?? ""}
                          onChange={(e) =>
                            setNotesById((prev) => ({
                              ...prev,
                              [selectedItem.id]: e.target.value,
                            }))
                          }
                          placeholder="Add call summary or quote commitment…"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-base text-[var(--text-primary)] sm:text-xs"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleSaveDemoNote}
                            className="pressable btn-secondary-hover inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-[var(--text-primary)]"
                          >
                            <Check className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden="true" />
                            Save Note
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <ul role="list" className="space-y-2">
                        {selectedItem.documents.map((doc) => {
                          const isPreviewing = previewDoc?.id === doc.id;
                          return (
                            <li
                              key={doc.id}
                              className={`rounded-lg border p-2.5 transition-colors ${
                                isPreviewing
                                  ? "border-[#a7f3d0] bg-[#ecfdf5]/70"
                                  : "border-[var(--border-subtle)] bg-white"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <FileText
                                    className="h-4 w-4 shrink-0 text-[var(--brand-primary)]"
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                      {doc.label}
                                    </p>
                                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                                      {doc.scopeLabel} · {doc.fileSize} · {doc.uploadedOn}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewDocId(isPreviewing ? null : doc.id)
                                  }
                                  className="pressable btn-secondary-hover shrink-0 rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                                >
                                  {isPreviewing ? "Close" : "Preview"}
                                </button>
                              </div>

                              {doc.note ? (
                                <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#fff7e6] px-2 py-0.5 text-[11px] font-medium text-[#9a3412]">
                                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                  {doc.note}
                                </p>
                              ) : null}

                              {isPreviewing ? (
                                <div className="mt-2 rounded-md border border-[#a7f3d0] bg-white p-2.5 text-[11px] text-[var(--text-secondary)]">
                                  <p className="font-mono font-semibold text-[var(--text-primary)]">
                                    {doc.fileName}
                                  </p>
                                  <p className="mt-0.5">
                                    Private agency file linked to{" "}
                                    <span className="font-semibold text-[var(--text-primary)]">
                                      {selectedItem.clientName}
                                    </span>
                                    . Opens securely inside your account — never shared via public links.
                                  </p>
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
