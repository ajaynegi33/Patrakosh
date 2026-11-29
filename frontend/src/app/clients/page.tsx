"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { CarFront, ChevronRight, Loader2, Phone, Plus, Search, Users, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { pluralize } from "@/lib/indianFormat";
import { createClient, listClients, type ClientListItem } from "@/lib/patrakoshApi";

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
          className="pressable inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4 text-amber-300" />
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
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white py-14 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading clients…
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-12 text-center">
          <Users className="h-9 w-9 text-slate-300" strokeWidth={1.5} />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">No clients found</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Add your first motor client to start tracking vehicles, renewals, and R2 KYC documents.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white">
            {items.map((client) => (
              <Link
                key={client.id}
                href={`/clients/view?id=${encodeURIComponent(client.id)}`}
                className="hover-card flex items-center justify-between gap-3 p-3 transition-colors duration-150 sm:px-4"
              >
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

                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right text-xs">
                    <span className="tabular-figures inline-flex items-center gap-1 font-semibold text-[var(--brand-primary)]">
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
              {isLoadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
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
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener("close", handleClose);

    const needsFallback = !("closedBy" in HTMLDialogElement.prototype);
    const handleBackdrop = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) {
        dialog.close();
      }
    };
    if (needsFallback) dialog.addEventListener("click", handleBackdrop);

    return () => {
      dialog.removeEventListener("close", handleClose);
      if (needsFallback) dialog.removeEventListener("click", handleBackdrop);
    };
  }, [onClose]);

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
      dialogRef.current?.close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add client");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="patrakosh-dialog"
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <h2 id={titleId} className="heading-tight text-base font-bold text-[var(--text-primary)]">
            Add Motor Client
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
            className="pressable flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="cli-name" className="block text-xs font-semibold text-[var(--text-primary)]">
              Full Name *
            </label>
            <input
              id="cli-name"
              name="fullName"
              type="text"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              placeholder="e.g. Suresh Kulkarni"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p className="field-error-msg">Enter a name (2–120 characters).</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cli-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
                Mobile (+91) *
              </label>
              <input
                id="cli-mobile"
                name="mobileNumber"
                type="tel"
                inputMode="numeric"
                required
                placeholder="9876543210"
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="cli-wa" className="block text-xs font-semibold text-[var(--text-primary)]">
                WhatsApp (if different)
              </label>
              <input
                id="cli-wa"
                name="whatsappNumber"
                type="tel"
                inputMode="numeric"
                placeholder="Optional"
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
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
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Client
          </button>
        </form>
      </div>
    </dialog>
  );
}
