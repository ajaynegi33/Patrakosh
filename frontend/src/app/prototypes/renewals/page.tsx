"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { formatINR, formatVehiclePlate, type WhatsAppLanguage } from "@/lib/indianFormat";
import { FieldCardsVariant } from "./FieldCardsVariant";
import {
  PROTOTYPE_DATASETS,
  type PrototypeDatasetKey,
  type PrototypeRenewalItem,
} from "./fixtures";
import { LedgerVariant } from "./LedgerVariant";
import { PrototypePicker } from "./PrototypePicker";
import { QuickRenewDialog } from "./QuickRenewDialog";
import { SplitDeskVariant } from "./SplitDeskVariant";

const VARIANT_NAMES = ["Ledger", "Field Cards", "Split Desk"] as const;

function RenewalsPrototypeStage() {
  const searchParams = useSearchParams();

  const initialVariantIndex = (() => {
    const parsed = Number.parseInt(searchParams.get("v") ?? "1", 10);
    return parsed >= 1 && parsed <= VARIANT_NAMES.length ? parsed - 1 : 0;
  })();

  const initialDataset: PrototypeDatasetKey = (() => {
    const raw = searchParams.get("data");
    return raw === "worst" || raw === "empty" ? raw : "demo";
  })();

  const [variantIndex, setVariantIndex] = useState<number>(initialVariantIndex);
  const [replayNonce, setReplayNonce] = useState<number>(0);
  const [datasetKey, setDatasetKey] = useState<PrototypeDatasetKey>(initialDataset);
  const [activeWindow, setActiveWindow] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [overridesByDataset, setOverridesByDataset] = useState<
    Partial<Record<PrototypeDatasetKey, PrototypeRenewalItem[]>>
  >({});
  const [dialogPolicy, setDialogPolicy] = useState<PrototypeRenewalItem | null>(null);

  const activeDataset = PROTOTYPE_DATASETS[datasetKey];
  const currentItems = overridesByDataset[datasetKey] ?? activeDataset.items;

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return currentItems.filter((item) => {
      if (activeWindow === "7d" && item.urgencyBucket !== "URGENT_7D") return false;
      if (
        activeWindow === "30d" &&
        item.urgencyBucket !== "URGENT_7D" &&
        item.urgencyBucket !== "UPCOMING_30D"
      ) {
        return false;
      }
      if (
        activeWindow === "lapsed" &&
        item.urgencyBucket !== "LAPSED_BREAK_IN" &&
        item.urgencyBucket !== "LAPSED_NCB_LOST"
      ) {
        return false;
      }
      if (!query) return true;
      return (
        item.vehicleRegistrationNumber.toLowerCase().includes(query) ||
        item.clientFullName.toLowerCase().includes(query) ||
        item.clientMobileNumber.includes(query) ||
        item.insurerName.toLowerCase().includes(query) ||
        item.policyNumber.toLowerCase().includes(query)
      );
    });
  }, [activeWindow, currentItems, searchQuery]);

  const updateUrlParam = (key: string, value: string) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    window.history.replaceState(null, "", url.toString());
  };

  const handleSelectVariant = useCallback((nextIndex: number) => {
    setVariantIndex(nextIndex);
    setReplayNonce((n) => n + 1);
    updateUrlParam("v", String(nextIndex + 1));
  }, []);

  const handleReplay = useCallback(() => {
    setReplayNonce((n) => n + 1);
  }, []);

  const handleSwitchDataset = (nextDataset: PrototypeDatasetKey) => {
    setDatasetKey(nextDataset);
    setActiveWindow("all");
    setSearchQuery("");
    updateUrlParam("data", nextDataset);
  };

  const mutateItems = (updater: (list: PrototypeRenewalItem[]) => PrototypeRenewalItem[]) => {
    setOverridesByDataset((prev) => ({
      ...prev,
      [datasetKey]: updater(prev[datasetKey] ?? activeDataset.items),
    }));
  };

  const handleQuickWhatsApp = (policy: PrototypeRenewalItem) => {
    mutateItems((list) =>
      list.map((item) =>
        item.id === policy.id
          ? {
              ...item,
              renewalStatus:
                item.renewalStatus === "ACTIVE" || item.renewalStatus === "PENDING"
                  ? "CONTACTED"
                  : item.renewalStatus,
              lastWhatsappRemindedAt: new Date().toISOString(),
            }
          : item,
      ),
    );
    toast.success(`WhatsApp opened for ${policy.clientFullName}`, {
      description: `${formatVehiclePlate(policy.vehicleRegistrationNumber, policy.isUnregisteredNew)} marked as Contacted`,
    });
  };

  const handleMarkWhatsAppFromDialog = (policyId: string, language: WhatsAppLanguage) => {
    const target = currentItems.find((item) => item.id === policyId);
    if (!target) return;
    handleQuickWhatsApp(target);
    toast.info(`Template language: ${language.toUpperCase()}`);
  };

  const handleQuickStatusChange = (
    policyId: string,
    nextStatus: PrototypeRenewalItem["renewalStatus"],
  ) => {
    mutateItems((list) =>
      list.map((item) => (item.id === policyId ? { ...item, renewalStatus: nextStatus } : item)),
    );
    toast.success(`Status updated to ${nextStatus.replace("_", " ")}`);
  };

  const handleSaveFollowupNote = (policyId: string, note: string) => {
    mutateItems((list) =>
      list.map((item) => (item.id === policyId ? { ...item, followupNotes: note } : item)),
    );
    toast.success("Follow-up note saved");
  };

  const handleConfirmRenew = (policyId: string, nextNcb: number, grossPremiumInr: number) => {
    const previousSnapshot = currentItems;
    mutateItems((list) =>
      list.map((item) =>
        item.id === policyId
          ? {
              ...item,
              renewalStatus: "RENEWED",
              noClaimBonusPercent: nextNcb,
              grossPremiumInr,
            }
          : item,
      ),
    );

    toast.success(`Policy renewed at ${formatINR(grossPremiumInr)} (${nextNcb}% NCB)`, {
      action: {
        label: "Undo",
        onClick: () => {
          setOverridesByDataset((prev) => ({ ...prev, [datasetKey]: previousSnapshot }));
          toast("Renewal reverted");
        },
      },
    });
  };

  const sharedProps = {
    summary: activeDataset.summary,
    items: filteredItems,
    activeWindow,
    onChangeWindow: setActiveWindow,
    onOpenPolicy: setDialogPolicy,
    onQuickWhatsApp: handleQuickWhatsApp,
    onQuickStatusChange: handleQuickStatusChange,
    onSaveFollowupNote: handleSaveFollowupNote,
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--surface-canvas)] pb-24">
      {/* Realistic Patrakosh top bar (translucent Apple-style chrome) */}
      <header
        className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-white/85 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="patrakosh-container flex h-14 items-center justify-between gap-2">
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white"
              aria-hidden="true"
            >
              <ShieldCheck className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
            </span>
            <span className="heading-tight text-sm font-bold text-[var(--brand-primary)] sm:text-base">
              Patrakosh
            </span>
          </div>

          <div className="relative min-w-0 flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search RC, mobile, client, policy…"
              aria-label="Search renewals"
              className="min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] py-1.5 pl-9 pr-3 text-[var(--text-primary)] placeholder:text-slate-400"
            />
          </div>

          {/* Dev-only /break-ui data switcher */}
          <div
            className="hidden shrink-0 items-center rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium sm:inline-flex"
            role="group"
            aria-label="Prototype dataset"
          >
            {(
              [
                { key: "demo", label: "Demo" },
                { key: "worst", label: "Worst case" },
                { key: "empty", label: "Empty" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSwitchDataset(opt.key)}
                className={`rounded-md px-2 py-1 ${
                  datasetKey === opt.key ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile dataset toggle row (<640px) */}
        <div className="patrakosh-container flex items-center justify-between border-t border-slate-100 py-1.5 sm:hidden">
          <span className="text-[11px] font-medium text-slate-500">Test data:</span>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
            {(
              [
                { key: "demo", label: "Demo" },
                { key: "worst", label: "Worst case" },
                { key: "empty", label: "Empty" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSwitchDataset(opt.key)}
                className={`rounded-md px-2 py-0.5 ${
                  datasetKey === opt.key ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="patrakosh-container pt-3 sm:pt-5">
        <div key={`${variantIndex}-${replayNonce}`}>
          {variantIndex === 0 ? <LedgerVariant {...sharedProps} /> : null}
          {variantIndex === 1 ? <FieldCardsVariant {...sharedProps} /> : null}
          {variantIndex === 2 ? <SplitDeskVariant {...sharedProps} /> : null}
        </div>
      </main>

      <QuickRenewDialog
        policy={dialogPolicy}
        onClose={() => setDialogPolicy(null)}
        onConfirmRenew={handleConfirmRenew}
        onMarkWhatsApp={handleMarkWhatsAppFromDialog}
      />

      <PrototypePicker
        variantNames={VARIANT_NAMES}
        activeIndex={variantIndex}
        onSelect={handleSelectVariant}
        onReplay={handleReplay}
      />
    </div>
  );
}

export default function RenewalsPrototypePage() {
  return (
    <Suspense fallback={null}>
      <RenewalsPrototypeStage />
    </Suspense>
  );
}
