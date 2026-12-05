"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CarFront, ChevronRight, Phone, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { HumanAvatar } from "@/components/HumanAvatar";
import { ClientsListSkeleton, PremiumSpinner } from "@/components/LoadingPrimitives";
import { ModalDialog } from "@/components/ModalDialog";
import { INDIAN_MOBILE_INPUT_PROPS, pluralize } from "@/lib/indianFormat";
import { createClient, listClients, type ClientListItem } from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";

export default function ClientsPage() {
  return (
    <AppShell>
      <ClientsDirectoryContent />
    </AppShell>
  );
}

function ClientsDirectoryContent() {
  const [items, setItems] = useState<ClientListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);

  const loadClients = useCallback(async (search: string) => {
    setIsLoading(true);
    try {
      const res = await listClients({ search: search.trim() || undefined, limit: 25, offset: 0 });
      setItems(res.items);
      setTotalCount(res.totalCount);
      setHasMore(res.hasMore);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load clients");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadClients(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadClients, searchQuery]);

  const handleLoadMore = async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const res = await listClients({
        search: searchQuery.trim() || undefined,
        limit: 25,
        offset: items.length,
      });
      setItems((prev) => [...prev, ...res.items]);
      setTotalCount(res.totalCount);
      setHasMore(res.hasMore);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load more clients");
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="heading-tight text-lg font-bold text-[var(--text-primary)]">
            Clients &amp; Vehicle Owners
          </h1>
          <p className="tabular-figures text-xs text-[var(--text-secondary)]">
            {pluralize(totalCount, "client", "clients")} in agency ledger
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

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          enterKeyHint="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search client name, mobile number, or city…"
          aria-label="Search clients"
          className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-white py-2 pl-9 pr-3 text-[var(--text-primary)] placeholder:text-slate-400"
        />
      </div>

      {isLoading ? (
        <ClientsListSkeleton />
      ) : items.length === 0 ? (
        <div className="surface-card flex flex-col items-center justify-center rounded-2xl px-4 py-12 text-center">
          <CrayonIllustration name="empty-clients" size={96} />
          <p className="heading-tight mt-3 text-base font-semibold text-[var(--text-primary)]">
            {searchQuery.trim() ? "No matching clients" : "No clients in your ledger yet"}
          </p>
          <p className="prose-cap mt-1 text-xs text-[var(--text-secondary)]">
            {searchQuery.trim()
              ? `No clients matched "${searchQuery.trim()}". Try a different name, phone number, or city.`
              : "Add your first motor client to start tracking vehicles, renewals, and R2 KYC documents."}
          </p>
          <div className="mt-4">
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="pressable inline-flex min-h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-white px-4 text-xs font-semibold text-[var(--text-primary)]"
              >
                Clear search
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddOpen(true)}
                className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
              >
                <Plus className="h-4 w-4" strokeWidth={2.2} />
                Add First Client
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl">
            {items.map((client) => (
              <Link
                key={client.id}
                href={`/clients/view?id=${encodeURIComponent(client.id)}`}
                className="hover-card flex items-center justify-between gap-3 p-3 sm:px-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <HumanAvatar seed={client.id} name={client.fullName} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-[var(--text-primary)]">
                      {client.fullName}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                      <span className="tabular-figures inline-flex items-center gap-1">
                        <Phone className="h-3 w-3 text-slate-400" />
                        +91 {client.mobileNumber}
                      </span>
                      {client.city ? <span>{client.city}</span> : null}
                      {client.subAgentName ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {client.subAgentName}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right text-xs">
                    <span className="tabular-figures inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                      <CarFront className="h-3.5 w-3.5 text-slate-400" />
                      {pluralize(client.vehicleCount, "vehicle", "vehicles")}
                    </span>
                    <p className="tabular-figures text-[11px] text-[#059669]">
                      {pluralize(client.activePolicyCount, "active", "active")}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>

          {hasMore ? (
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadMore()}
              className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white text-xs font-semibold text-[var(--brand-primary)]"
            >
              {isLoadingMore ? <PremiumSpinner className="h-4 w-4" /> : null}
              Load more clients
            </button>
          ) : null}
        </div>
      )}

      <AddClientDialog
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onCreated={(created) => {
          setItems((prev) => [{ ...created, vehicleCount: 0, activePolicyCount: 0 }, ...prev]);
          setTotalCount((c) => c + 1);
        }}
      />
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
      toast.success(`Added client ${res.client.fullName}`);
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
          className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save Client
        </button>
      </form>
    </ModalDialog>
  );
}
