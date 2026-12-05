"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronRight,
  FilePlus2,
  FileText,
  MessageCircle,
  Phone,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { SelectField } from "@/components/Dropdown";
import { HumanAvatar } from "@/components/HumanAvatar";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { ClientsListSkeleton, PremiumSpinner } from "@/components/LoadingPrimitives";
import { ModalDialog } from "@/components/ModalDialog";
import { PaginationBar } from "@/components/PaginationBar";
import { VehicleIcon } from "@/components/VehicleIcon";
import {
  formatCompactCount,
  formatIndianDate,
  formatINR,
  INDIAN_MOBILE_INPUT_PROPS,
  pluralize,
} from "@/lib/indianFormat";
import {
  createClient,
  listClients,
  type ClientDirectorySegment,
  type ClientDirectorySort,
  type ClientDirectorySummary,
  type ClientListItem,
} from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";

const SEGMENT_TABS: ReadonlyArray<{
  key: ClientDirectorySegment;
  label: string;
  countKey: keyof ClientDirectorySummary;
}> = [
  { key: "all", label: "All", countKey: "totalClients" },
  { key: "action_needed", label: "Renewal Due", countKey: "actionNeededCount" },
  { key: "fleet", label: "Multi-Vehicle", countKey: "fleetCount" },
  { key: "needs_setup", label: "Needs Setup", countKey: "needsSetupCount" },
];

const SORT_OPTIONS: ReadonlyArray<{ value: ClientDirectorySort; label: string }> = [
  { value: "recent", label: "Recently Added" },
  { value: "expiry_asc", label: "Nearest Expiry" },
  { value: "premium_desc", label: "Highest Book Value" },
  { value: "name_asc", label: "Name A–Z" },
];

function buildDirectWhatsAppURL(client: ClientListItem): string {
  const rawPhone = (client.whatsappNumber?.trim() || client.mobileNumber).replace(/[^0-9]/g, "");
  const phone10 = rawPhone.length === 12 && rawPhone.startsWith("91") ? rawPhone.slice(2) : rawPhone;
  const greeting = `Namaste ${client.fullName.trim() || "Sir/Madam"} ji, `;
  return `https://wa.me/91${phone10}?text=${encodeURIComponent(greeting)}`;
}

function getClientHealthBadge(client: ClientListItem): {
  label: string;
  className: string;
} {
  const lapsed = client.lapsedPolicyCount ?? 0;
  const expiring = client.expiringSoonCount ?? 0;
  const days = client.daysToNearestExpiry;

  if (lapsed > 0) {
    if (client.nearestUrgencyBucket === "LAPSED_NCB_LOST") {
      return {
        label: lapsed > 1 ? `Lapsed (${lapsed}) · NCB Lost` : "Lapsed · NCB Lost",
        className: "bg-rose-100 text-rose-900",
      };
    }
    const overdueDays = typeof days === "number" ? Math.abs(days) : null;
    return {
      label:
        lapsed > 1
          ? `Break-in · ${lapsed} overdue`
          : overdueDays != null
            ? `Break-in ${overdueDays}d`
            : "Break-in",
      className: "bg-[#fef2f2] text-[#dc2626] ring-1 ring-inset ring-red-200",
    };
  }

  if (expiring > 0) {
    if (typeof days === "number" && days <= 7) {
      return {
        label: days === 0 ? "Expires today" : `Due in ${pluralize(days, "day", "days")}`,
        className: "bg-[#fef2f2] text-[#dc2626]",
      };
    }
    return {
      label: typeof days === "number" ? `Due in ${pluralize(days, "day", "days")}` : "Due ≤30d",
      className: "bg-[#fffbeb] text-[#b45309]",
    };
  }

  if (client.activePolicyCount > 0) {
    return {
      label: client.nearestExpiryDate
        ? `Active · Next ${formatIndianDate(client.nearestExpiryDate)}`
        : `Active (${client.activePolicyCount})`,
      className: "bg-[#ecfdf5] text-[#047857]",
    };
  }

  if (client.vehicleCount > 0) {
    return {
      label: "No policy yet",
      className: "bg-amber-50 text-amber-800",
    };
  }

  return {
    label: "No vehicle yet",
    className: "bg-slate-100 text-slate-600",
  };
}

const CLIENTS_PAGE_SIZE = 25;

function parseSegmentParam(raw: string | null): ClientDirectorySegment {
  if (raw === "action_needed" || raw === "fleet" || raw === "needs_setup") return raw;
  return "all";
}

function parseSortParam(raw: string | null): ClientDirectorySort {
  if (raw === "expiry_asc" || raw === "premium_desc" || raw === "name_asc") return raw;
  return "recent";
}

function parsePageParam(raw: string | null): number {
  const n = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export default function ClientsPage() {
  return (
    <AppShell>
      <Suspense fallback={<ClientsListSkeleton />}>
        <ClientsDirectoryContent />
      </Suspense>
    </AppShell>
  );
}

function ClientsDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<ClientListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<ClientDirectorySummary | null>(null);

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") ?? "");
  const [activeSegment, setActiveSegment] = useState<ClientDirectorySegment>(() =>
    parseSegmentParam(searchParams.get("segment")),
  );
  const [activeSort, setActiveSort] = useState<ClientDirectorySort>(() =>
    parseSortParam(searchParams.get("sort")),
  );
  const [page, setPage] = useState<number>(() => parsePageParam(searchParams.get("page")));

  const [isLoading, setIsLoading] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);

  const syncUrl = useCallback(
    (next: {
      q: string;
      segment: ClientDirectorySegment;
      sort: ClientDirectorySort;
      page: number;
    }) => {
      const qs = new URLSearchParams();
      if (next.q.trim()) qs.set("q", next.q.trim());
      if (next.segment !== "all") qs.set("segment", next.segment);
      if (next.sort !== "recent") qs.set("sort", next.sort);
      if (next.page > 1) qs.set("page", String(next.page));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      router.replace(`/clients${suffix}`, { scroll: false });
    },
    [router],
  );

  const loadClients = useCallback(
    async (
      search: string,
      segment: ClientDirectorySegment,
      sort: ClientDirectorySort,
      pageNum: number,
      signal?: AbortSignal,
    ) => {
      setIsLoading(true);
      try {
        const res = await listClients(
          {
            search: search.trim() || undefined,
            segment,
            sort,
            limit: CLIENTS_PAGE_SIZE,
            offset: (pageNum - 1) * CLIENTS_PAGE_SIZE,
          },
          signal,
        );
        if (signal?.aborted) return;
        setItems(res.items);
        setTotalCount(res.totalCount);
        if (res.summary) {
          setSummary(res.summary);
        }
      } catch (err) {
        if (signal?.aborted) return;
        toast.error(err instanceof Error ? err.message : "Failed to load clients");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      syncUrl({ q: searchQuery, segment: activeSegment, sort: activeSort, page });
      void loadClients(searchQuery, activeSegment, activeSort, page, controller.signal);
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadClients, syncUrl, searchQuery, activeSegment, activeSort, page]);

  const handleSegmentChange = (next: ClientDirectorySegment) => {
    setActiveSegment(next);
    setPage(1);
  };

  const handleSortChange = (next: ClientDirectorySort) => {
    setActiveSort(next);
    setPage(1);
  };

  const handleSearchChange = (next: string) => {
    setSearchQuery(next);
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const actionNeededCount = summary?.actionNeededCount ?? 0;

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="heading-tight text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
            Clients &amp; Vehicle Owners
          </h1>
          <p className="tabular-figures mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
            <span>{pluralize(summary?.totalClients ?? totalCount, "client", "clients")} in agency ledger</span>
            {actionNeededCount > 0 ? (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => handleSegmentChange("action_needed")}
                  className="font-semibold text-[#dc2626] underline-offset-2 hover:underline"
                >
                  {pluralize(actionNeededCount, "client needs", "clients need")} renewal action
                </button>
              </>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="pressable btn-primary-hover inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
        >
          <Plus className="h-4 w-4" strokeWidth={2.2} />
          Add Client
        </button>
      </div>

      {/* Unified Filter Tabs + Search & Sort Rail */}
      <div className="space-y-2.5 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:space-y-0">
        <div className="relative min-w-0">
          <div
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6 sm:pr-0"
            role="tablist"
            aria-label="Client directory filters"
          >
            {SEGMENT_TABS.map((tab) => {
              const active = activeSegment === tab.key;
              const count = summary ? summary[tab.countKey] : null;
              const showUrgentDot = tab.key === "action_needed" && (count ?? 0) > 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSegmentChange(tab.key)}
                  className={`pressable inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold ${
                    active
                      ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                      : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
                  }`}
                >
                  {showUrgentDot ? (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#dc2626]"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{tab.label}</span>
                  {count !== null ? (
                    <span
                      title={new Intl.NumberFormat("en-IN").format(count)}
                      className={`tabular-figures rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                        active
                          ? "bg-emerald-100/80 text-[#047857]"
                          : showUrgentDot
                            ? "bg-[#fef2f2] text-[#dc2626]"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <span className="sm:hidden">{formatCompactCount(count)}</span>
                      <span className="hidden sm:inline">
                        {new Intl.NumberFormat("en-IN").format(count)}
                      </span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--surface-canvas)] to-transparent sm:hidden"
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:justify-end">
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchQuery) {
                  handleSearchChange("");
                }
              }}
              placeholder="Search name, mobile, RC plate, vehicle…"
              aria-label="Search clients, vehicles, and RC plates"
              className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-white py-2 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-slate-400"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                aria-label="Clear client search"
                className="btn-ghost-hover absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <SelectField
            ariaLabel="Sort clients"
            value={activeSort}
            onChange={(val) => handleSortChange(val as ClientDirectorySort)}
            options={SORT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
            menuMinWidth={184}
            className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 font-medium text-[var(--text-primary)] sm:w-44"
          />
        </div>
      </div>

      {/* Directory List */}
      {isLoading ? (
        <ClientsListSkeleton />
      ) : items.length === 0 ? (
        <EmptyClientsPanel
          searchQuery={searchQuery}
          activeSegment={activeSegment}
          onClearSearch={() => handleSearchChange("")}
          onResetSegment={() => handleSegmentChange("all")}
          onOpenAdd={() => setIsAddOpen(true)}
        />
      ) : (
        <div className="space-y-3">
          <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl">
            {items.map((client) => {
              const health = getClientHealthBadge(client);
              const previews = client.vehiclePreviews ?? [];
              const extraVehicles = Math.max(0, client.vehicleCount - previews.length);
              const bookPremium = client.totalBookPremiumInr ?? 0;
              const docCount = client.documentCount ?? 0;
              const lapsedCount = client.lapsedPolicyCount ?? 0;
              const profileHref = `/clients/view?id=${encodeURIComponent(client.id)}`;

              return (
                <div
                  key={client.id}
                  className="hover-card group flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
                >
                  {/* Primary clickable client summary (never nests interactive buttons inside) */}
                  <Link
                    href={profileHref}
                    className="flex min-w-0 flex-1 items-start gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
                  >
                    <div className="mt-0.5 shrink-0">
                      <HumanAvatar seed={client.id} name={client.fullName} size="md" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="break-words text-sm font-semibold text-[var(--text-primary)] transition-colors group-hover:text-[var(--brand-primary)]">
                          {client.fullName}
                        </p>
                        <span
                          className={`tabular-figures inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${health.className}`}
                        >
                          {health.label}
                        </span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                        <span className="tabular-figures inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                          +91 {client.mobileNumber}
                        </span>
                        {client.city ? (
                          <span className="max-w-[160px] truncate" title={client.city}>
                            {client.city}
                          </span>
                        ) : null}
                        {client.subAgentName ? (
                          <span
                            className="max-w-[140px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600"
                            title={`Sub-Agent / POSP: ${client.subAgentName}`}
                          >
                            {client.subAgentName}
                          </span>
                        ) : null}
                        {docCount > 0 ? (
                          <span className="tabular-figures inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <FileText className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            {pluralize(docCount, "doc", "docs")}
                          </span>
                        ) : null}
                      </div>

                      {/* Fleet Preview Strip */}
                      {previews.length > 0 ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {previews.map((v) => (
                            <span
                              key={v.id}
                              title={`${v.makeAndModel} · ${v.registrationNumber}`}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[#fafafa] px-1.5 py-1"
                            >
                              <VehicleIcon
                                category={v.vehicleCategory}
                                subtype={v.vehicleSubtype}
                                fuelType={v.fuelType}
                                makeAndModel={v.makeAndModel}
                                size={22}
                                framed={false}
                              />
                              <IndianNumberPlate
                                registrationNumber={v.registrationNumber}
                                isUnregisteredNew={v.isUnregisteredNew}
                                category={v.vehicleCategory}
                                fuelType={v.fuelType}
                                size="sm"
                              />
                              {v.makeAndModel ? (
                                <span className="hidden max-w-[110px] truncate text-[11px] font-medium text-[var(--text-secondary)] md:inline">
                                  {v.makeAndModel}
                                </span>
                              ) : null}
                            </span>
                          ))}
                          {extraVehicles > 0 ? (
                            <span className="tabular-figures inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600">
                              +{extraVehicles} more
                            </span>
                          ) : null}
                        </div>
                      ) : client.vehicleCount === 0 ? (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          No vehicle added yet — open profile to add RC details
                        </p>
                      ) : null}
                    </div>
                  </Link>

                  {/* Book Value + 1-Tap Agency Quick Actions (Sibling rail) */}
                  <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5 sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                    <div className="text-left sm:text-right">
                      {bookPremium > 0 ? (
                        <>
                          <p className="tabular-figures text-sm font-bold text-[var(--text-primary)]">
                            {formatINR(bookPremium)}
                          </p>
                          <p className="tabular-figures text-[11px] text-[var(--text-secondary)]">
                            {pluralize(client.vehicleCount, "vehicle", "vehicles")}
                            {lapsedCount > 0 ? (
                              <span className="font-semibold text-[#dc2626]">
                                {" "}
                                · {lapsedCount} overdue
                              </span>
                            ) : client.activePolicyCount > 0 ? (
                              <span> · {client.activePolicyCount} active</span>
                            ) : null}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="tabular-figures text-xs font-semibold text-[var(--text-primary)]">
                            {pluralize(client.vehicleCount, "vehicle", "vehicles")}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {client.vehicleCount === 0 ? "Needs vehicle" : "No policy recorded"}
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <a
                        href={`tel:+91${client.mobileNumber}`}
                        aria-label={`Call ${client.fullName}`}
                        title={`Call +91 ${client.mobileNumber}`}
                        className="pressable btn-secondary-hover inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white text-slate-600"
                      >
                        <Phone className="h-4 w-4" />
                      </a>

                      <a
                        href={buildDirectWhatsAppURL(client)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${client.fullName}`}
                        title={`Message ${client.fullName} on WhatsApp`}
                        className="pressable btn-whatsapp-hover inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-[#ecfdf5] text-[#15803d]"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>

                      {client.vehicleCount > 0 ? (
                        <Link
                          href={`/policies/new?clientId=${encodeURIComponent(client.id)}`}
                          title={`Add policy for ${client.fullName}`}
                          className="pressable btn-secondary-hover inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                        >
                          <FilePlus2 className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                          <span className="hidden xl:inline">Policy</span>
                        </Link>
                      ) : (
                        <Link
                          href={profileHref}
                          title={`Add vehicle for ${client.fullName}`}
                          className="pressable btn-secondary-hover inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                        >
                          <Plus className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                          <span className="hidden xl:inline">Vehicle</span>
                        </Link>
                      )}

                      <Link
                        href={profileHref}
                        aria-label={`Open ${client.fullName} profile`}
                        className="pressable btn-ghost-hover inline-flex h-10 w-8 items-center justify-center rounded-xl text-slate-400"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <PaginationBar
            page={page}
            pageSize={CLIENTS_PAGE_SIZE}
            totalCount={totalCount}
            isLoading={isLoading}
            itemLabel={["client", "clients"]}
            onPageChange={handlePageChange}
          />
        </div>
      )}

      <AddClientDialog
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onCreated={(created) => {
          toast.success(`Added client ${created.fullName}`, {
            action: {
              label: "Add Vehicle →",
              onClick: () => router.push(`/clients/view?id=${encodeURIComponent(created.id)}`),
            },
          });
          setPage(1);
          void loadClients(searchQuery, activeSegment, activeSort, 1);
        }}
      />
    </div>
  );
}

function EmptyClientsPanel({
  searchQuery,
  activeSegment,
  onClearSearch,
  onResetSegment,
  onOpenAdd,
}: {
  searchQuery: string;
  activeSegment: ClientDirectorySegment;
  onClearSearch: () => void;
  onResetSegment: () => void;
  onOpenAdd: () => void;
}) {
  const hasSearch = searchQuery.trim().length > 0;

  let title = "No clients in your ledger yet";
  let description =
    "Add your first motor client to start tracking vehicles, renewals, and KYC documents.";

  if (hasSearch) {
    title = "No matching clients";
    description = `No clients matched "${searchQuery.trim()}". Try a name, 10-digit mobile, RC plate, vehicle model, or city.`;
  } else if (activeSegment === "action_needed") {
    title = "All caught up on renewals";
    description = "No clients currently have lapsed policies or renewals due within the next 30 days.";
  } else if (activeSegment === "fleet") {
    title = "No multi-vehicle clients yet";
    description = "Clients with 2 or more registered vehicles appear here automatically.";
  } else if (activeSegment === "needs_setup") {
    title = "Every client is set up";
    description = "All clients in your ledger already have at least one vehicle and policy recorded.";
  }

  return (
    <div className="surface-card flex flex-col items-center justify-center rounded-2xl px-4 py-12 text-center">
      <CrayonIllustration name="empty-clients" size={96} />
      <p className="heading-tight mt-3 text-base font-semibold text-[var(--text-primary)]">
        {title}
      </p>
      <p className="prose-cap mt-1 text-xs text-[var(--text-secondary)]">{description}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {hasSearch ? (
          <button
            type="button"
            onClick={onClearSearch}
            className="pressable btn-secondary-hover inline-flex min-h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-white px-4 text-xs font-semibold text-[var(--text-primary)]"
          >
            Clear search
          </button>
        ) : null}
        {activeSegment !== "all" ? (
          <button
            type="button"
            onClick={onResetSegment}
            className="pressable btn-secondary-hover inline-flex min-h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-white px-4 text-xs font-semibold text-[var(--text-primary)]"
          >
            Show all clients
          </button>
        ) : null}
        {!hasSearch && activeSegment === "all" ? (
          <button
            type="button"
            onClick={onOpenAdd}
            className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            Add First Client
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AddClientDialog({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (client: Awaited<ReturnType<typeof createClient>>["client"]) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    const form = event.currentTarget;
    const fd = new FormData(form);
    setIsSaving(true);
    try {
      const res = await createClient({
        fullName: String(fd.get("fullName") ?? "").trim(),
        mobileNumber: String(fd.get("mobileNumber") ?? "").trim(),
        whatsappNumber: String(fd.get("whatsappNumber") ?? "").trim() || undefined,
        city: String(fd.get("city") ?? "").trim(),
        address: String(fd.get("address") ?? "").trim(),
        subAgentName: String(fd.get("subAgentName") ?? "").trim(),
        notes: String(fd.get("notes") ?? "").trim(),
      });
      onCreated(res.client);
      form.reset();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add client");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Add Motor Client">
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-3 p-4 sm:p-5">
        <div className="field-group">
          <label htmlFor="cli-name" className="block text-xs font-semibold text-[var(--text-primary)]">
            Full Name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="cli-name"
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            data-error="cli-name-error"
            placeholder="e.g. Suresh Kulkarni"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
          <p id="cli-name-error" className="field-error-msg">
            Enter a name (2–120 characters).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="cli-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mobile (+91) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="cli-mobile"
              name="mobileNumber"
              required
              minLength={10}
              {...INDIAN_MOBILE_INPUT_PROPS}
              data-error="cli-mobile-error"
              placeholder="9876543210"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p id="cli-mobile-error" className="field-error-msg">
              Enter a valid 10-digit Indian mobile number (starts with 6–9).
            </p>
          </div>
          <div className="field-group">
            <label htmlFor="cli-wa" className="block text-xs font-semibold text-[var(--text-primary)]">
              WhatsApp (if different)
            </label>
            <input
              id="cli-wa"
              name="whatsappNumber"
              {...INDIAN_MOBILE_INPUT_PROPS}
              data-error="cli-wa-error"
              placeholder="Optional 10 digits"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p id="cli-wa-error" className="field-error-msg">
              Enter a valid 10-digit Indian mobile number (or leave blank).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cli-city" className="block text-xs font-semibold text-[var(--text-primary)]">
              City
            </label>
            <input
              id="cli-city"
              name="city"
              type="text"
              maxLength={80}
              placeholder="e.g. Pune"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="cli-subagent" className="block text-xs font-semibold text-[var(--text-primary)]">
              Sub-Agent / POSP
            </label>
            <input
              id="cli-subagent"
              name="subAgentName"
              type="text"
              maxLength={100}
              placeholder="Direct or POSP name"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cli-address" className="block text-xs font-semibold text-[var(--text-primary)]">
            Address
          </label>
          <input
            id="cli-address"
            name="address"
            type="text"
            maxLength={300}
            placeholder="Street, area, PIN code (optional)"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="cli-notes" className="block text-xs font-semibold text-[var(--text-primary)]">
            Notes
          </label>
          <textarea
            id="cli-notes"
            name="notes"
            rows={2}
            maxLength={1000}
            placeholder="Preferred call time, fleet details…"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save Client
        </button>
      </form>
    </ModalDialog>
  );
}
