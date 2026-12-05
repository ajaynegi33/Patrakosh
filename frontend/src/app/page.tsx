"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Check, ChevronRight, ExternalLink, MessageCircle, Phone, Plus, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SelectField } from "@/components/Dropdown";
import { EmptyRenewalsState } from "@/components/EmptyRenewalsState";
import { HumanAvatar } from "@/components/HumanAvatar";
import { RenewalsDeskSkeleton, ShimmerBox } from "@/components/LoadingPrimitives";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { PaginationBar } from "@/components/PaginationBar";
import { QuickRenewDialog } from "@/components/QuickRenewDialog";
import { VehicleIcon } from "@/components/VehicleIcon";
import { buildWhatsAppReminderText, buildWhatsAppRenewalURL, formatCategoryLabel, formatIndianDate, formatINR, formatINRCompact, formatPolicyTypeLabel, INDIAN_MOTOR_INSURERS, pluralize, type WhatsAppLanguage } from "@/lib/indianFormat";
import { getDashboardSummary, listRenewals, updatePolicyFollowup, type DashboardSummary, type PolicyRecord, type RenewalQueueItem, type RenewalStatus, type VehicleCategory } from "@/lib/patrakoshApi";

function getUrgencyBadge(item: RenewalQueueItem): { label: string; className: string } {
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
      label:
        item.daysRemaining === 0
          ? "Expires today"
          : `${pluralize(item.daysRemaining, "day", "days")} left`,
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

const EXPIRY_TABS = [
  { key: "all", label: "All Due" },
  { key: "7d", label: "≤7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "break_in", label: "Break-in" },
  { key: "followup_today", label: "Due Today" },
] as const;

const CATEGORY_FILTERS: ReadonlyArray<{ key: "" | VehicleCategory; label: string }> = [
  { key: "", label: "All Vehicles" },
  { key: "2W", label: "2W" },
  { key: "4W_PRIVATE", label: "Private Car" },
  { key: "GCV", label: "GCV" },
  { key: "PCV", label: "PCV" },
  { key: "MISC_D", label: "Misc-D" },
];

const RENEWALS_PAGE_SIZE = 25;

const INSURER_FILTER_OPTIONS = [
  { value: "", label: "All Insurers" },
  ...INDIAN_MOTOR_INSURERS.map((ins) => ({ value: ins, label: ins })),
];

function parseWindowParam(raw: string | null): string {
  if (raw === "7d" || raw === "30d" || raw === "break_in" || raw === "followup_today") return raw;
  return "all";
}

function parseCategoryParam(raw: string | null): "" | VehicleCategory {
  if (raw === "2W" || raw === "4W_PRIVATE" || raw === "GCV" || raw === "PCV" || raw === "MISC_D") {
    return raw;
  }
  return "";
}

function parseRenewalPageParam(raw: string | null): number {
  const n = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export default function RenewalsDashboardPage() {
  return (
    <AppShell>
      <Suspense fallback={<RenewalsDeskSkeleton />}>
        <SplitDeskRenewalsWorkspace />
      </Suspense>
    </AppShell>
  );
}

function SplitDeskRenewalsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [items, setItems] = useState<RenewalQueueItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [activeWindow, setActiveWindow] = useState<string>(() =>
    parseWindowParam(searchParams.get("window")),
  );
  const [activeCategory, setActiveCategory] = useState<"" | VehicleCategory>(() =>
    parseCategoryParam(searchParams.get("category")),
  );
  const [activeInsurer, setActiveInsurer] = useState<string>(
    () => searchParams.get("insurer") ?? "",
  );
  const [subAgentInput, setSubAgentInput] = useState<string>(
    () => searchParams.get("subAgent") ?? "",
  );
  const [debouncedSubAgent, setDebouncedSubAgent] = useState<string>(
    () => searchParams.get("subAgent") ?? "",
  );
  const [fromDate, setFromDate] = useState<string>(() => searchParams.get("fromDate") ?? "");
  const [toDate, setToDate] = useState<string>(() => searchParams.get("toDate") ?? "");
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(
    () =>
      Boolean(
        searchParams.get("insurer") ||
          searchParams.get("subAgent") ||
          searchParams.get("fromDate") ||
          searchParams.get("toDate"),
      ),
  );
  const [searchInput, setSearchInput] = useState(() => searchParams.get("q") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get("q") ?? "");
  const [page, setPage] = useState<number>(() => parseRenewalPageParam(searchParams.get("page")));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [waLanguage, setWaLanguage] = useState<WhatsAppLanguage>("hinglish");
  const [noteDraftById, setNoteDraftById] = useState<Record<string, string>>({});
  const [dialogPolicy, setDialogPolicy] = useState<RenewalQueueItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSubAgent(subAgentInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [subAgentInput]);

  const syncUrl = useCallback(
    (next: {
      window: string;
      category: "" | VehicleCategory;
      insurer: string;
      subAgent: string;
      fromDate: string;
      toDate: string;
      q: string;
      page: number;
    }) => {
      const qs = new URLSearchParams();
      if (next.window !== "all") qs.set("window", next.window);
      if (next.category) qs.set("category", next.category);
      if (next.insurer) qs.set("insurer", next.insurer);
      if (next.subAgent) qs.set("subAgent", next.subAgent);
      if (next.fromDate) qs.set("fromDate", next.fromDate);
      if (next.toDate) qs.set("toDate", next.toDate);
      if (next.q) qs.set("q", next.q);
      if (next.page > 1) qs.set("page", String(next.page));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      router.replace(`/${suffix}`, { scroll: false });
    },
    [router],
  );

  const loadWorkspace = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      try {
        const [dash, queue] = await Promise.all([
          getDashboardSummary(),
          listRenewals(
            {
              window: activeWindow,
              category: activeCategory || undefined,
              insurer: activeInsurer || undefined,
              subAgent: debouncedSubAgent || undefined,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              search: debouncedSearch || undefined,
              limit: RENEWALS_PAGE_SIZE,
              offset: (page - 1) * RENEWALS_PAGE_SIZE,
            },
            signal,
          ),
        ]);
        if (signal?.aborted) return;
        setSummary(dash);
        setItems(queue.items);
        setTotalCount(queue.totalCount);
        setSelectedId((prev) =>
          prev && queue.items.some((i) => i.id === prev) ? prev : (queue.items[0]?.id ?? null),
        );
      } catch (err) {
        if (signal?.aborted) return;
        toast.error(err instanceof Error ? err.message : "Failed to load renewals dashboard");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [
      activeCategory,
      activeInsurer,
      activeWindow,
      debouncedSearch,
      debouncedSubAgent,
      fromDate,
      page,
      toDate,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    syncUrl({
      window: activeWindow,
      category: activeCategory,
      insurer: activeInsurer,
      subAgent: debouncedSubAgent,
      fromDate,
      toDate,
      q: debouncedSearch,
      page,
    });
    void loadWorkspace(controller.signal);
    return () => controller.abort();
  }, [
    loadWorkspace,
    syncUrl,
    activeWindow,
    activeCategory,
    activeInsurer,
    debouncedSubAgent,
    fromDate,
    toDate,
    debouncedSearch,
    page,
  ]);

  const activeExtraFilterCount =
    (activeInsurer ? 1 : 0) + (debouncedSubAgent ? 1 : 0) + (fromDate || toDate ? 1 : 0);

  const resetAllFilters = () => {
    setActiveWindow("all");
    setActiveCategory("");
    setActiveInsurer("");
    setSubAgentInput("");
    setDebouncedSubAgent("");
    setFromDate("");
    setToDate("");
    setSearchInput("");
    setDebouncedSearch("");
    setPage(1);
  };

  const applyPolicyPatch = (updated: PolicyRecord) => {
    setItems((prev) =>
      prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)),
    );
  };

  const handleQuickStatusChange = async (policyId: string, nextStatus: RenewalStatus) => {
    try {
      const res = await updatePolicyFollowup(policyId, { renewalStatus: nextStatus });
      applyPolicyPatch(res.policy);
      toast.success(`Updated status to ${nextStatus.replace("_", " ")}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleWhatsAppSent = (policy: RenewalQueueItem) => {
    void updatePolicyFollowup(policy.id, { markWhatsappReminded: true })
      .then((res) => {
        applyPolicyPatch(res.policy);
        toast.success(`WhatsApp opened for ${policy.clientFullName}`, {
          description: "Stamped reminder sent today",
        });
      })
      .catch(() => {});
  };

  const handleSaveNote = async (policyId: string, note: string) => {
    try {
      const res = await updatePolicyFollowup(policyId, { followupNotes: note });
      applyPolicyPatch(res.policy);
      toast.success("Follow-up note saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save note");
    }
  };

  const handleRenewed = (oldPolicyId: string) => {
    setItems((prev) => prev.filter((row) => row.id !== oldPolicyId));
    setTotalCount((c) => Math.max(0, c - 1));
    void getDashboardSummary().then(setSummary).catch(() => {});
  };

  const selectedItem = items.find((item) => item.id === selectedId) ?? items[0] ?? null;
  const activeNoteValue = selectedItem
    ? (noteDraftById[selectedItem.id] ?? selectedItem.followupNotes)
    : "";

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="heading-tight text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
            Renewals Desk
          </h1>
          <p className="tabular-figures mt-0.5 text-xs text-[var(--text-secondary)]">
            {pluralize(totalCount, "policy", "policies")} in current queue · Track expiries, send ₹0
            WhatsApp reminders, and close 1-click renewals.
          </p>
        </div>

        <Link
          href="/policies/new"
          className="pressable btn-primary-hover inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
          Add Policy
        </Link>
      </div>

      {/* Crafted 2x2 Mobile / 4-Column Desktop KPI Cards */}
      <section
        aria-label="Morning KPI summary"
        className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
      >
        <div className="surface-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#dc2626]" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Urgent ≤7d
            </span>
          </div>
          {summary ? (
            <p className="tabular-figures mt-2 text-2xl font-bold text-[var(--text-primary)]">
              {new Intl.NumberFormat("en-IN").format(summary.expiringIn7DaysCount)}
            </p>
          ) : (
            <ShimmerBox className="mt-2.5 h-7 w-14" />
          )}
          <p className="mt-0.5 text-[11px] text-stone-500">Immediate action</p>
        </div>

        <div className="surface-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ea580c]" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Break-in
            </span>
          </div>
          {summary ? (
            <p className="tabular-figures mt-2 text-2xl font-bold text-[var(--text-primary)]">
              {new Intl.NumberFormat("en-IN").format(summary.lapsedBreakInCount)}
            </p>
          ) : (
            <ShimmerBox className="mt-2.5 h-7 w-14" />
          )}
          <p className="mt-0.5 text-[11px] text-stone-500">Needs inspection</p>
        </div>

        <div className="surface-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#059669]" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Month Pipeline
            </span>
          </div>
          {summary ? (
            <p
              title={formatINR(summary.currentMonthRenewalPipelineInr)}
              className="tabular-figures mt-2 text-xl font-bold text-[#047857] sm:text-2xl"
            >
              {formatINRCompact(summary.currentMonthRenewalPipelineInr)}
            </p>
          ) : (
            <ShimmerBox className="mt-2.5 h-7 w-24" />
          )}
          <p className="mt-0.5 text-[11px] text-stone-500">Gross renewal value</p>
        </div>

        <div className="surface-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#18181b]" aria-hidden="true" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Active Book
            </span>
          </div>
          {summary ? (
            <>
              <p className="tabular-figures mt-2 text-2xl font-bold text-[var(--text-primary)]">
                {new Intl.NumberFormat("en-IN").format(summary.activePolicies)}
              </p>
              <p className="tabular-figures mt-0.5 truncate text-[11px] text-stone-500">
                {pluralize(summary.totalClients, "client", "clients")}
              </p>
            </>
          ) : (
            <>
              <ShimmerBox className="mt-2.5 h-7 w-14" />
              <ShimmerBox className="mt-1.5 h-3.5 w-16" />
            </>
          )}
        </div>
      </section>

      {/* Mobile-Native Filter Rails (Single-row swipeable tabs + clean search, category & staff-splitting filters) */}
      <div className="space-y-2.5">
        <div className="space-y-2.5 xl:flex xl:items-center xl:justify-between xl:gap-3 xl:space-y-0">
          <div className="relative min-w-0">
            <div
              className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6 sm:pr-0"
              role="tablist"
              aria-label="Expiry windows"
            >
              {EXPIRY_TABS.map((tab) => {
                const active = activeWindow === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveWindow(tab.key);
                      setPage(1);
                    }}
                    className={`pressable min-h-10 shrink-0 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold ${
                      active
                        ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                        : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--surface-canvas)] to-transparent sm:hidden"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:justify-end">
            <div className="relative w-full sm:w-64 lg:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                enterKeyHint="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Search plate, client, mobile…"
                aria-label="Filter renewals queue"
                className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-white py-2 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-zinc-400"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setPage(1);
                  }}
                  aria-label="Clear queue filter"
                  className="btn-ghost-hover absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <SelectField
                ariaLabel="Filter by vehicle category"
                value={activeCategory}
                onChange={(val) => {
                  setActiveCategory(val as "" | VehicleCategory);
                  setPage(1);
                }}
                options={CATEGORY_FILTERS.map((cat) => ({ value: cat.key, label: cat.label }))}
                menuMinWidth={168}
                className="min-h-11 flex-1 rounded-xl border border-[var(--border-subtle)] bg-white px-3 font-medium text-[var(--text-primary)] sm:w-36 sm:flex-none"
              />

              <button
                type="button"
                aria-expanded={showMoreFilters}
                onClick={() => setShowMoreFilters((open) => !open)}
                className={`pressable inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                  showMoreFilters || activeExtraFilterCount > 0
                    ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                    : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-primary)]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Filters</span>
                {activeExtraFilterCount > 0 ? (
                  <span className="tabular-figures rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-[#047857]">
                    {activeExtraFilterCount}
                  </span>
                ) : null}
              </button>
            </div>
          </div>
        </div>

        {/* Staff-Splitting Secondary Filter Rail (Insurer, POSP/Sub-Agent, Expiry Date Range) */}
        {showMoreFilters ? (
          <div className="surface-card grid grid-cols-1 gap-2.5 rounded-2xl p-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Insurer
              </label>
              <SelectField
                ariaLabel="Filter by insurer"
                value={activeInsurer}
                onChange={(val) => {
                  setActiveInsurer(val);
                  setPage(1);
                }}
                options={INSURER_FILTER_OPTIONS}
                menuMinWidth={190}
                className="mt-1 min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-medium text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="ren-subagent"
                className="block text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Sub-Agent / POSP
              </label>
              <input
                id="ren-subagent"
                type="text"
                value={subAgentInput}
                onChange={(e) => {
                  setSubAgentInput(e.target.value);
                  setPage(1);
                }}
                placeholder="Exact POSP name…"
                className="mt-1 min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-zinc-400"
              />
            </div>

            <div>
              <label
                htmlFor="ren-from"
                className="block text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Expiry From
              </label>
              <input
                id="ren-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="tabular-figures mt-1 min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="ren-to"
                  className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  Expiry To
                </label>
                <input
                  id="ren-to"
                  type="date"
                  min={fromDate || undefined}
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="tabular-figures mt-1 min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1 text-xs text-[var(--text-primary)]"
                />
              </div>
              {activeExtraFilterCount > 0 || activeWindow !== "all" || activeCategory || searchInput ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="pressable btn-secondary-hover min-h-10 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Reset
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Main Split Desk Area */}
      {isLoading ? (
        <RenewalsDeskSkeleton />
      ) : items.length === 0 ? (
        <EmptyRenewalsState
          action={
            <Link
              href="/policies/new"
              className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              Add First Motor Policy
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,430px)] lg:items-start">
          {/* Left Queue Rail */}
          <div className="space-y-2.5">
            <div
              role="list"
              aria-label="Renewal queue"
              className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl"
            >
              {items.map((item) => {
                const urgency = getUrgencyBadge(item);
                const isSelected = selectedItem?.id === item.id;

                return (
                  <div
                    key={item.id}
                    role="listitem"
                    className={`flex items-start justify-between gap-2.5 p-3.5 transition-colors first:rounded-t-[15px] last:rounded-b-[15px] ${
                      isSelected
                        ? "bg-[#ecfdf5]/75 ring-1 ring-inset ring-emerald-200"
                        : "hover-card bg-white"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        if (typeof window !== "undefined" && window.innerWidth < 1024) {
                          setDialogPolicy(item);
                        }
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <IndianNumberPlate
                          registrationNumber={item.vehicleRegistrationNumber}
                          isUnregisteredNew={item.isUnregisteredNew}
                          category={item.vehicleCategory}
                          fuelType={item.fuelType}
                          size="sm"
                        />
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${urgency.className}`}
                        >
                          {urgency.label}
                        </span>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            item.policyType === "SAOD"
                              ? "bg-sky-100 text-sky-800"
                              : item.policyType === "TP_ONLY"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.policyType === "SAOD"
                            ? "OD Only"
                            : item.policyType === "TP_ONLY"
                              ? "TP Only"
                              : "Comprehensive"}
                        </span>
                        <span className="tabular-figures shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-500">
                          {formatIndianDate(item.policyExpiryDate)}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-sm font-semibold text-[var(--text-primary)]">
                        {item.clientFullName}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                        {item.makeAndModel} · {item.insurerName}
                      </p>
                    </button>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="tabular-figures whitespace-nowrap text-sm font-bold text-[var(--text-primary)]">
                        {formatINR(item.grossPremiumInr)}
                      </span>
                      <div className="flex items-center gap-1 lg:hidden">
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
                            policyType: item.policyType,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleWhatsAppSent(item)}
                          aria-label={`WhatsApp ${item.clientFullName}`}
                          className="pressable flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-[#16a34a] text-white"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setDialogPolicy(item)}
                          aria-label={`Open ${item.vehicleRegistrationNumber}`}
                          className="pressable flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white text-slate-600"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                      <span className="hidden text-[11px] font-medium text-slate-500 lg:inline">
                        {item.renewalStatus.replace("_", " ")}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={page}
              pageSize={RENEWALS_PAGE_SIZE}
              totalCount={totalCount}
              isLoading={isLoading}
              itemLabel={["policy", "policies"]}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                if (typeof window !== "undefined") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
            />
          </div>

          {/* Right Sticky Inspector Pane (Desktop >=1024px) */}
          {selectedItem ? (
            <aside
              aria-label="Selected policy inspector"
              className="surface-card hidden rounded-2xl p-4 lg:sticky lg:top-6 lg:block"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <VehicleIcon
                      category={selectedItem.vehicleCategory}
                      subtype={selectedItem.vehicleSubtype}
                      fuelType={selectedItem.fuelType}
                      makeAndModel={selectedItem.makeAndModel}
                      size={48}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <IndianNumberPlate
                          registrationNumber={selectedItem.vehicleRegistrationNumber}
                          isUnregisteredNew={selectedItem.isUnregisteredNew}
                          category={selectedItem.vehicleCategory}
                          fuelType={selectedItem.fuelType}
                          size="md"
                        />
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {formatCategoryLabel(selectedItem.vehicleCategory)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-[var(--text-secondary)]">
                        {selectedItem.makeAndModel}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <HumanAvatar
                      seed={selectedItem.clientId}
                      name={selectedItem.clientFullName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <h2 className="heading-tight break-words text-base font-bold text-[var(--text-primary)]">
                        {selectedItem.clientFullName}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <span className="tabular-figures inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          +91 {selectedItem.clientMobileNumber}
                        </span>
                        <Link
                          href={`/clients/view?id=${encodeURIComponent(selectedItem.clientId)}`}
                          className="inline-flex items-center gap-0.5 font-semibold text-[var(--brand-interactive)] underline"
                        >
                          Client 360 &amp; Docs
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
                <SelectField
                  ariaLabel="Renewal status"
                  value={selectedItem.renewalStatus}
                  onChange={(val) =>
                    void handleQuickStatusChange(selectedItem.id, val as RenewalStatus)
                  }
                  options={[
                    { value: "ACTIVE", label: "Active" },
                    { value: "PENDING", label: "Pending" },
                    { value: "CONTACTED", label: "Contacted" },
                    { value: "QUOTE_SENT", label: "Quote Sent" },
                    { value: "LOST", label: "Lost" },
                  ]}
                  menuMinWidth={148}
                  className="min-h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                />
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">Expiry Date</dt>
                  <dd className="tabular-figures mt-0.5 font-semibold text-[var(--text-primary)]">
                    {formatIndianDate(selectedItem.policyExpiryDate)}
                  </dd>
                  {selectedItem.thirdPartyExpiryDate ? (
                    <dd className="tabular-figures text-[11px] text-slate-500">
                      TP: {formatIndianDate(selectedItem.thirdPartyExpiryDate)}
                    </dd>
                  ) : null}
                </div>
                <div className="rounded-lg bg-[var(--surface-canvas)] p-2.5">
                  <dt className="text-[11px] text-[var(--text-secondary)]">NCB Progression</dt>
                  <dd className="tabular-figures mt-0.5 flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                    {selectedItem.noClaimBonusPercent}%
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="text-[#059669]">{selectedItem.suggestedNextNcbPercent}%</span>
                  </dd>
                  <dd className="text-[11px] text-slate-500">
                    {formatPolicyTypeLabel(selectedItem.policyType)}
                  </dd>
                </div>
              </dl>

              {selectedItem.policyNumber ? (
                <p className="mt-2.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 font-mono text-[11px] text-slate-600 [overflow-wrap:anywhere]">
                  Policy: {selectedItem.policyNumber}
                </p>
              ) : null}

              {/* Free ₹0 WhatsApp Reminder Switcher */}
              <div className="mt-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900">WhatsApp (₹0)</span>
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
                    mobileNumber: selectedItem.clientMobileNumber,
                    whatsappNumber: selectedItem.clientWhatsappNumber,
                    clientFullName: selectedItem.clientFullName,
                    registrationNumber: selectedItem.vehicleRegistrationNumber,
                    isUnregisteredNew: selectedItem.isUnregisteredNew,
                    makeAndModel: selectedItem.makeAndModel,
                    policyExpiryDate: selectedItem.policyExpiryDate,
                    insurerName: selectedItem.insurerName,
                    policyType: selectedItem.policyType,
                    language: waLanguage,
                  })}
                </p>
                <a
                  href={buildWhatsAppRenewalURL({
                    mobileNumber: selectedItem.clientMobileNumber,
                    whatsappNumber: selectedItem.clientWhatsappNumber,
                    clientFullName: selectedItem.clientFullName,
                    registrationNumber: selectedItem.vehicleRegistrationNumber,
                    isUnregisteredNew: selectedItem.isUnregisteredNew,
                    makeAndModel: selectedItem.makeAndModel,
                    policyExpiryDate: selectedItem.policyExpiryDate,
                    insurerName: selectedItem.insurerName,
                    policyType: selectedItem.policyType,
                    language: waLanguage,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleWhatsAppSent(selectedItem)}
                  className="pressable btn-whatsapp-hover mt-2.5 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  Send WhatsApp Reminder
                </a>
              </div>

              {/* Inline Follow-up Notes */}
              <div className="mt-3">
                <label
                  htmlFor="desk-followup-note"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Call / Follow-up Note
                </label>
                <textarea
                  id="desk-followup-note"
                  rows={2}
                  maxLength={1000}
                  value={activeNoteValue}
                  onChange={(e) =>
                    setNoteDraftById((prev) => ({ ...prev, [selectedItem.id]: e.target.value }))
                  }
                  placeholder="Add call summary or quote commitment…"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[var(--text-primary)]"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveNote(selectedItem.id, activeNoteValue)}
                    className="pressable btn-secondary-hover inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save Note
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDialogPolicy(selectedItem)}
                className="pressable btn-primary-hover mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
              >
                <RefreshCw className="h-4 w-4" />
                {selectedItem.policyType === "SAOD"
                  ? `Renew Own Damage (${formatINR(selectedItem.grossPremiumInr)})`
                  : selectedItem.policyType === "TP_ONLY"
                    ? `Renew Third-Party (${formatINR(selectedItem.grossPremiumInr)})`
                    : `1-Click Renew (${formatINR(selectedItem.grossPremiumInr)})`}
              </button>
            </aside>
          ) : null}
        </div>
      )}

      <QuickRenewDialog
        policy={dialogPolicy}
        onClose={() => setDialogPolicy(null)}
        onRenewed={handleRenewed}
        onFollowupUpdated={applyPolicyPatch}
      />
    </div>
  );
}
