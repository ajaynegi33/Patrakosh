"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  FileClock,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { CopyChipButton } from "@/components/CopyChipButton";
import { CrayonIllustration } from "@/components/CrayonIllustration";
import { DocumentVaultPanel } from "@/components/DocumentVaultPanel";
import { ComboboxInput, SelectField } from "@/components/Dropdown";
import { HumanAvatar } from "@/components/HumanAvatar";
import {
  ClientDetailSkeleton,
  PolicyHistorySkeleton,
  PremiumSpinner,
} from "@/components/LoadingPrimitives";
import { ConfirmDialog, ModalDialog } from "@/components/ModalDialog";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { PaginationBar } from "@/components/PaginationBar";
import { PolicyAddonPicker } from "@/components/PolicyAddonPicker";
import { VehicleIcon } from "@/components/VehicleIcon";
import { VehicleSubtypePreview } from "@/components/VehicleSubtypePreview";
import { inferVehicleSubtype } from "@/lib/vehicleIconResolver";
import { useAuth } from "@/lib/authSession";
import {
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
  INDIAN_MOBILE_INPUT_PROPS,
  INDIAN_MOTOR_INSURERS,
} from "@/lib/indianFormat";
import {
  createVehicle,
  deleteClient,
  deletePolicy,
  deleteVehicle,
  getClientDetail,
  getVehicleDetail,
  listPolicyAddonSuggestions,
  updateClient,
  updatePolicy,
  updateVehicle,
  type ClientDetail,
  type FuelType,
  type PolicyRecord,
  type PolicyType,
  type RenewalStatus,
  type VehicleCategory,
  type VehicleSubtype,
  type VehicleWithLatestPolicy,
} from "@/lib/patrakoshApi";
import { stripOdOnlyAddons } from "@/lib/motorAddons";
import {
  calculatePolicyPremium,
  validatePolicyPremiumForm,
} from "@/lib/policyPremium";
import { useFormAriaSync } from "@/lib/useFormAriaSync";

const VEHICLE_CATEGORY_OPTIONS = [
  { value: "2W", label: "2-Wheeler (Bike/Scooter)" },
  { value: "4W_PRIVATE", label: "Private Car" },
  { value: "GCV", label: "Commercial GCV (Truck/Tempo)" },
  { value: "PCV", label: "Passenger PCV (Taxi/Auto/Bus)" },
  { value: "MISC_D", label: "Misc-D (Tractor/JCB)" },
] as const;

const FUEL_TYPE_OPTIONS = [
  { value: "PETROL", label: "Petrol" },
  { value: "DIESEL", label: "Diesel" },
  { value: "CNG", label: "CNG" },
  { value: "EV", label: "Electric (EV)" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "LPG", label: "LPG" },
] as const;

const POLICY_TYPE_OPTIONS = [
  { value: "COMPREHENSIVE", label: "Comprehensive" },
  { value: "SAOD", label: "Standalone OD" },
  { value: "TP_ONLY", label: "Third-Party" },
] as const;

const NCB_PERCENT_OPTIONS = [
  { value: "0", label: "0%" },
  { value: "20", label: "20%" },
  { value: "25", label: "25%" },
  { value: "35", label: "35%" },
  { value: "45", label: "45%" },
  { value: "50", label: "50%" },
] as const;

const RENEWAL_STATUS_OPTIONS: ReadonlyArray<{ value: RenewalStatus; label: string }> = [
  { value: "ACTIVE", label: "Active" },
  { value: "PENDING", label: "Pending" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "QUOTE_SENT", label: "Quote Sent" },
  { value: "RENEWED", label: "Renewed" },
  { value: "LOST", label: "Lost" },
];

function getPolicyStatusBadge(pol: PolicyRecord): { label: string; className: string } {
  if (pol.renewalStatus === "RENEWED") {
    return { label: "Renewed", className: "bg-zinc-100 text-zinc-600" };
  }
  if (pol.renewalStatus === "LOST") {
    return { label: "Lost", className: "bg-rose-100 text-rose-800" };
  }
  if (pol.daysRemaining < -90) {
    return {
      label: `Lapsed ${Math.abs(pol.daysRemaining)}d · NCB Lost`,
      className: "bg-rose-100 text-rose-900",
    };
  }
  if (pol.daysRemaining < 0) {
    return {
      label: `Expired ${Math.abs(pol.daysRemaining)}d`,
      className: "bg-[#fef2f2] text-[#dc2626] ring-1 ring-inset ring-red-200",
    };
  }
  if (pol.daysRemaining <= 7) {
    return {
      label: pol.daysRemaining === 0 ? "Expires today" : `Due in ${pol.daysRemaining}d`,
      className: "bg-[#fef2f2] text-[#dc2626]",
    };
  }
  if (pol.renewalStatus === "PENDING" || pol.renewalStatus === "QUOTE_SENT") {
    return {
      label: pol.renewalStatus === "QUOTE_SENT" ? "Quote Sent" : "Pending",
      className: "bg-[#fffbeb] text-[#b45309]",
    };
  }
  if (pol.renewalStatus === "CONTACTED") {
    return { label: "Contacted", className: "bg-sky-50 text-sky-700" };
  }
  return { label: "Active", className: "bg-[#ecfdf5] text-[#047857]" };
}

const MAX_MFG_YEAR = new Date().getFullYear() + 1;

function blurOnWheel(event: React.WheelEvent<HTMLInputElement>) {
  event.currentTarget.blur();
}

export default function ClientDetailViewPage() {
  return (
    <AppShell>
      <Suspense fallback={<ClientDetailSkeleton />}>
        <ClientDetailViewContent />
      </Suspense>
    </AppShell>
  );
}

function ClientDetailViewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const clientId = searchParams.get("id") ?? "";

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [addVehicleOpen, setAddVehicleOpen] = useState(false);
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [historyVehicleId, setHistoryVehicleId] = useState<string | null>(null);

  const [confirmDeleteClientOpen, setConfirmDeleteClientOpen] = useState(false);
  const [isDeletingClient, setIsDeletingClient] = useState(false);
  const [vehiclePendingDelete, setVehiclePendingDelete] = useState<VehicleWithLatestPolicy | null>(
    null,
  );
  const [isDeletingVehicle, setIsDeletingVehicle] = useState(false);
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [vehiclePage, setVehiclePage] = useState(1);

  const loadDetail = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!clientId) {
        setClient(null);
        setLoadError(null);
        setIsLoading(false);
        return;
      }
      if (!options?.silent) {
        setIsLoading(true);
      }
      setLoadError(null);
      try {
        const res = await getClientDetail(clientId);
        setClient(res.client);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to load client";
        if (!options?.silent) {
          setLoadError(message);
        }
        toast.error(message);
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [clientId],
  );

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleConfirmDeleteClient = async () => {
    if (!client || isDeletingClient) return;
    setIsDeletingClient(true);
    try {
      await deleteClient(client.id);
      toast.success("Client deleted");
      setConfirmDeleteClientOpen(false);
      router.replace("/clients");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete client");
    } finally {
      setIsDeletingClient(false);
    }
  };

  const handleConfirmDeleteVehicle = async () => {
    if (!vehiclePendingDelete || isDeletingVehicle) return;
    setIsDeletingVehicle(true);
    try {
      const deletedId = vehiclePendingDelete.id;
      await deleteVehicle(deletedId);
      toast.success(
        `Deleted ${formatVehiclePlate(vehiclePendingDelete.registrationNumber, vehiclePendingDelete.isUnregisteredNew)}`,
      );
      setVehiclePendingDelete(null);
      if (editingVehicleId === deletedId) setEditingVehicleId(null);
      if (historyVehicleId === deletedId) setHistoryVehicleId(null);
      void loadDetail({ silent: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete vehicle");
    } finally {
      setIsDeletingVehicle(false);
    }
  };

  if (isLoading && !client) {
    return <ClientDetailSkeleton />;
  }

  if (!client) {
    return (
      <div className="surface-card rounded-2xl p-6 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          {loadError ? "Could not load client profile" : "Client not found"}
        </p>
        {loadError ? (
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{loadError}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {loadError ? (
            <button
              type="button"
              onClick={() => void loadDetail()}
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          ) : null}
          <Link
            href="/clients"
            className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-[var(--brand-interactive)] underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Clients
          </Link>
        </div>
      </div>
    );
  }

  const editingVehicle = editingVehicleId
    ? (client.vehicles.find((v) => v.id === editingVehicleId) ?? null)
    : null;
  const historyVehicle = historyVehicleId
    ? (client.vehicles.find((v) => v.id === historyVehicleId) ?? null)
    : null;

  const waDigits = (client.whatsappNumber || client.mobileNumber).replace(/[^0-9]/g, "");

  return (
    <div className="space-y-4">
      <Link
        href="/clients"
        className="link-hover inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All Clients
      </Link>

      {/* Client 360° Header Card */}
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <HumanAvatar seed={client.id} name={client.fullName} size="lg" className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <h1 className="heading-tight break-words text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                {client.fullName}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                <span className="tabular-figures shrink-0 font-medium">+91 {client.mobileNumber}</span>
                {client.city ? <span className="min-w-0 break-words">{client.city}</span> : null}
                {client.subAgentName ? (
                  <span
                    title={`POSP: ${client.subAgentName}`}
                    className="max-w-full truncate rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700"
                  >
                    POSP: {client.subAgentName}
                  </span>
                ) : null}
              </div>
              {client.address ? (
                <p className="prose-cap mt-1 text-xs text-slate-500 [overflow-wrap:anywhere]">
                  {client.address}
                </p>
              ) : null}
              {client.notes ? (
                <p className="prose-cap mt-2 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                  {client.notes}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditClientOpen(true)}
              className="pressable btn-secondary-hover inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <a
              href={`tel:+91${client.mobileNumber}`}
              className="pressable btn-secondary-hover inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Phone className="h-3.5 w-3.5" />
              Call
            </a>
            <a
              href={`https://wa.me/91${waDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pressable btn-whatsapp-hover inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            {user?.role === "OWNER" ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteClientOpen(true)}
                aria-label="Delete client"
                className="pressable btn-danger-hover inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Vehicles Owned by Client */}
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
            Vehicles ({client.vehicles.length})
          </h2>
          <button
            type="button"
            onClick={() => setAddVehicleOpen(true)}
            className="pressable btn-primary-hover inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            Add Vehicle
          </button>
        </div>

        {client.vehicles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <CrayonIllustration name="empty-vehicles" size={96} />
            <p className="heading-tight mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
              No vehicles yet
            </p>
            <p className="prose-cap mt-1 text-xs text-[var(--text-secondary)]">
              Add a 2W, Private Car, or Commercial vehicle above to start issuing policies.
            </p>
          </div>
        ) : (() => {
          const VEHICLES_PAGE_SIZE = 12;
          const q = vehicleFilter.trim().toLowerCase();
          const filteredVehicles = q
            ? client.vehicles.filter(
                (v) =>
                  v.registrationNumber.toLowerCase().includes(q.replace(/\s+/g, "")) ||
                  v.makeAndModel.toLowerCase().includes(q) ||
                  v.vehicleCategory.toLowerCase().includes(q),
              )
            : client.vehicles;
          const totalVehiclePages = Math.max(1, Math.ceil(filteredVehicles.length / VEHICLES_PAGE_SIZE));
          const safeVehiclePage = Math.min(vehiclePage, totalVehiclePages);
          const visibleVehicles = filteredVehicles.slice(
            (safeVehiclePage - 1) * VEHICLES_PAGE_SIZE,
            safeVehiclePage * VEHICLES_PAGE_SIZE,
          );

          return (
            <div className="mt-3 space-y-3">
              {client.vehicles.length > VEHICLES_PAGE_SIZE ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="search"
                    value={vehicleFilter}
                    onChange={(e) => {
                      setVehicleFilter(e.target.value);
                      setVehiclePage(1);
                    }}
                    placeholder={`Filter ${client.vehicles.length} vehicles by RC plate or model…`}
                    aria-label="Filter client vehicles"
                    className="min-h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-slate-400 sm:max-w-xs"
                  />
                  {vehicleFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVehicleFilter("");
                        setVehiclePage(1);
                      }}
                      className="pressable btn-ghost-hover min-h-9 rounded-lg px-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Clear filter
                    </button>
                  ) : null}
                </div>
              ) : null}

              {visibleVehicles.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                  No vehicles match &ldquo;{vehicleFilter.trim()}&rdquo;.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {visibleVehicles.map((vehicle) => {
                    const activeList = vehicle.activePolicies ?? [];
                    const cardPolicies =
                      activeList.length > 0
                        ? activeList
                        : vehicle.latestPolicy
                          ? [vehicle.latestPolicy]
                          : [];
                    const hasComprehensiveActive = activeList.some(
                      (p) => p.policyType === "COMPREHENSIVE",
                    );
                    const activeSaod = activeList.find((p) => p.policyType === "SAOD") ?? null;
                    const activeTp = activeList.find((p) => p.policyType === "TP_ONLY") ?? null;
                    const isSplitOrPartial =
                      !hasComprehensiveActive && (Boolean(activeSaod) || Boolean(activeTp));
                    const distinctInsurers = new Set(
                      activeList.map((p) => p.insurerName.trim().toLowerCase()).filter(Boolean),
                    ).size;
                    const primaryAddHref =
                      activeSaod && !activeTp
                        ? `/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}&policyType=TP_ONLY`
                        : activeTp && !activeSaod
                          ? `/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}&policyType=SAOD`
                          : `/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}`;
                    const primaryAddLabel =
                      activeSaod && !activeTp
                        ? "Add Third-Party"
                        : activeTp && !activeSaod
                          ? "Add Own Damage"
                          : "Add Policy";

                    return (
                <article
                  key={vehicle.id}
                  className="flex min-w-0 flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-start gap-3">
                      <VehicleIcon
                        category={vehicle.vehicleCategory}
                        subtype={vehicle.vehicleSubtype}
                        fuelType={vehicle.fuelType}
                        makeAndModel={vehicle.makeAndModel}
                        size={58}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <IndianNumberPlate
                            registrationNumber={vehicle.registrationNumber}
                            isUnregisteredNew={vehicle.isUnregisteredNew}
                            category={vehicle.vehicleCategory}
                            fuelType={vehicle.fuelType}
                            size="md"
                          />
                          <span className="shrink-0 whitespace-nowrap rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                            {formatCategoryLabel(vehicle.vehicleCategory)} · {vehicle.fuelType}
                          </span>
                        </div>

                        <h3 className="mt-1.5 break-words text-sm font-bold text-[var(--text-primary)]">
                          {vehicle.makeAndModel}
                          {vehicle.manufacturingYear ? ` (${vehicle.manufacturingYear})` : ""}
                        </h3>

                        {vehicle.hypothecationFinancer ? (
                          <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere]">
                            Hypothecation: {vehicle.hypothecationFinancer}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {vehicle.engineNumber || vehicle.chassisNumber ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {vehicle.engineNumber ? (
                          <CopyChipButton
                            label="Engine"
                            copyLabel="Engine No."
                            value={vehicle.engineNumber}
                          />
                        ) : null}
                        {vehicle.chassisNumber ? (
                          <CopyChipButton
                            label="Chassis"
                            copyLabel="Chassis No."
                            value={vehicle.chassisNumber}
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {isSplitOrPartial ? (
                      <div className="mt-2.5 space-y-1.5">
                        {activeSaod && activeTp ? (
                          <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">
                            <span>
                              Split Cover ·{" "}
                              {distinctInsurers > 1
                                ? `${distinctInsurers} Companies`
                                : "2 Active Policies"}
                            </span>
                            <span className="tabular-figures text-[var(--text-secondary)]">
                              Total{" "}
                              {formatINR(
                                activeList.reduce((sum, p) => sum + p.grossPremiumInr, 0),
                              )}
                            </span>
                          </div>
                        ) : null}

                        {/* Track 1: Own Damage (OD) */}
                        {activeSaod ? (
                          (() => {
                            const odBadge = getPolicyStatusBadge(activeSaod);
                            return (
                              <div className="rounded-lg border border-sky-200/80 bg-white p-2.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                    <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                                      OD
                                    </span>
                                    <span
                                      title={activeSaod.insurerName}
                                      className="min-w-0 truncate font-semibold text-[var(--text-primary)]"
                                    >
                                      {activeSaod.insurerName}
                                    </span>
                                    <span
                                      className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${odBadge.className}`}
                                    >
                                      {odBadge.label}
                                    </span>
                                  </div>
                                  <span className="tabular-figures shrink-0 whitespace-nowrap font-bold text-[var(--text-primary)]">
                                    {formatINR(activeSaod.grossPremiumInr)}
                                  </span>
                                </div>
                                <p className="tabular-figures mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                  Own Damage · Expires {formatIndianDate(activeSaod.policyExpiryDate)} · NCB{" "}
                                  {activeSaod.noClaimBonusPercent}%
                                </p>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-white/70 px-2.5 py-2 text-xs">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                OD
                              </span>
                              <span className="truncate text-[11px] text-[var(--text-secondary)]">
                                Own Damage not added (TP only)
                              </span>
                            </div>
                            <Link
                              href={`/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}&policyType=SAOD`}
                              className="shrink-0 text-[11px] font-semibold text-[var(--brand-interactive)] hover:underline"
                            >
                              + Add OD
                            </Link>
                          </div>
                        )}

                        {/* Track 2: Third-Party (TP) */}
                        {activeTp ? (
                          (() => {
                            const tpBadge = getPolicyStatusBadge(activeTp);
                            return (
                              <div className="rounded-lg border border-amber-200/80 bg-white p-2.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                    <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                      TP
                                    </span>
                                    <span
                                      title={activeTp.insurerName}
                                      className="min-w-0 truncate font-semibold text-[var(--text-primary)]"
                                    >
                                      {activeTp.insurerName}
                                    </span>
                                    <span
                                      className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${tpBadge.className}`}
                                    >
                                      {tpBadge.label}
                                    </span>
                                  </div>
                                  <span className="tabular-figures shrink-0 whitespace-nowrap font-bold text-[var(--text-primary)]">
                                    {formatINR(activeTp.grossPremiumInr)}
                                  </span>
                                </div>
                                <p className="tabular-figures mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                  Third-Party · Expires {formatIndianDate(activeTp.policyExpiryDate)}
                                </p>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-2 text-xs">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                TP
                              </span>
                              <span className="truncate text-[11px] font-medium text-amber-900">
                                Third-Party missing · Required by law
                              </span>
                            </div>
                            <Link
                              href={`/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}&policyType=TP_ONLY`}
                              className="shrink-0 text-[11px] font-semibold text-amber-900 underline"
                            >
                              + Add TP
                            </Link>
                          </div>
                        )}
                      </div>
                    ) : cardPolicies.length > 0 ? (
                      <div className="mt-2.5 space-y-1.5">
                        {cardPolicies.map((pol) => {
                          const polBadge = getPolicyStatusBadge(pol);
                          return (
                            <div
                              key={pol.id}
                              className="rounded-lg border border-[var(--border-subtle)] bg-white p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                  <span
                                    title={pol.insurerName}
                                    className="min-w-0 truncate font-semibold text-[var(--text-primary)]"
                                  >
                                    {pol.insurerName}
                                  </span>
                                  <span
                                    className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${polBadge.className}`}
                                  >
                                    {polBadge.label}
                                  </span>
                                </div>
                                <span className="tabular-figures shrink-0 whitespace-nowrap font-bold text-[var(--text-primary)]">
                                  {formatINR(pol.grossPremiumInr)}
                                </span>
                              </div>
                              <p className="tabular-figures mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                {formatPolicyTypeLabel(pol.policyType)} · Expires{" "}
                                {formatIndianDate(pol.policyExpiryDate)}
                                {pol.policyType !== "TP_ONLY"
                                  ? ` · NCB ${pol.noClaimBonusPercent}%`
                                  : ""}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-amber-800">No policy recorded yet.</p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Link
                      href={primaryAddHref}
                      className="pressable btn-primary-hover inline-flex min-h-10 min-w-[110px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                      {primaryAddLabel}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setHistoryVehicleId(vehicle.id)}
                      className="pressable btn-secondary-hover inline-flex min-h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
                    >
                      <FileClock className="h-3.5 w-3.5 shrink-0" />
                      Policies
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingVehicleId(vehicle.id)}
                      className={
                        vehicle.isUnregisteredNew
                          ? "pressable btn-amber-hover inline-flex min-h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-amber-300 bg-[#fffbeb] px-2.5 text-xs font-semibold text-amber-900"
                          : "pressable btn-secondary-hover inline-flex min-h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
                      }
                    >
                      {vehicle.isUnregisteredNew ? (
                        "Set RC No."
                      ) : (
                        <>
                          <Pencil className="h-3.5 w-3.5 shrink-0" />
                          Edit
                        </>
                      )}
                    </button>
                    {user?.role === "OWNER" ? (
                      <button
                        type="button"
                        onClick={() => setVehiclePendingDelete(vehicle)}
                        aria-label={`Delete ${vehicle.registrationNumber}`}
                        className="pressable btn-danger-hover flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
                </div>
              )}

              {filteredVehicles.length > VEHICLES_PAGE_SIZE ? (
                <PaginationBar
                  page={safeVehiclePage}
                  pageSize={VEHICLES_PAGE_SIZE}
                  totalCount={filteredVehicles.length}
                  itemLabel={["vehicle", "vehicles"]}
                  onPageChange={setVehiclePage}
                />
              ) : null}
            </div>
          );
        })()}
      </section>

      {/* Private Cloudflare R2 Document Vault */}
      <DocumentVaultPanel
        clientId={client.id}
        vehicles={client.vehicles}
        title={`Client KYC & Vehicle Vault (${client.fullName})`}
      />

      <AddVehicleDialog
        clientId={client.id}
        isOpen={addVehicleOpen}
        onClose={() => setAddVehicleOpen(false)}
        onCreated={() => void loadDetail({ silent: true })}
      />

      <EditClientDialog
        client={client}
        isOpen={editClientOpen}
        onClose={() => setEditClientOpen(false)}
        onUpdated={() => void loadDetail({ silent: true })}
      />

      <EditVehicleDialog
        vehicle={editingVehicle}
        onClose={() => setEditingVehicleId(null)}
        onUpdated={() => void loadDetail({ silent: true })}
      />

      <VehiclePoliciesDialog
        clientId={client.id}
        vehicle={historyVehicle}
        isOwner={user?.role === "OWNER"}
        onClose={() => setHistoryVehicleId(null)}
        onChanged={() => void loadDetail({ silent: true })}
      />

      <ConfirmDialog
        isOpen={confirmDeleteClientOpen}
        onClose={() => setConfirmDeleteClientOpen(false)}
        onConfirm={handleConfirmDeleteClient}
        title="Delete Client"
        message={`Permanently delete ${client.fullName} and all linked vehicles/policies? This cannot be undone.`}
        confirmLabel="Delete Client"
        isDestructive
        isLoading={isDeletingClient}
      />

      <ConfirmDialog
        isOpen={Boolean(vehiclePendingDelete)}
        onClose={() => setVehiclePendingDelete(null)}
        onConfirm={handleConfirmDeleteVehicle}
        title="Delete Vehicle"
        message={
          vehiclePendingDelete
            ? `Permanently delete vehicle ${formatVehiclePlate(vehiclePendingDelete.registrationNumber, vehiclePendingDelete.isUnregisteredNew)} (${vehiclePendingDelete.makeAndModel}) and its policy history?`
            : ""
        }
        confirmLabel="Delete Vehicle"
        isDestructive
        isLoading={isDeletingVehicle}
      />
    </div>
  );
}

function EditClientDialog({
  client,
  isOpen,
  onClose,
  onUpdated,
}: {
  client: ClientDetail;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    const fd = new FormData(event.currentTarget);
    setIsSaving(true);
    try {
      await updateClient(client.id, {
        fullName: String(fd.get("fullName") ?? "").trim(),
        mobileNumber: String(fd.get("mobileNumber") ?? "").trim(),
        whatsappNumber: String(fd.get("whatsappNumber") ?? "").trim(),
        city: String(fd.get("city") ?? "").trim(),
        address: String(fd.get("address") ?? "").trim(),
        subAgentName: String(fd.get("subAgentName") ?? "").trim(),
        notes: String(fd.get("notes") ?? "").trim(),
      });
      toast.success("Client details updated");
      onUpdated();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update client");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Edit Client Details">
      <form
        key={isOpen ? `${client.id}-${client.updatedAt}` : "closed"}
        ref={formRef}
        onSubmit={handleSubmit}
        className="space-y-3 p-4 sm:p-5"
      >
        <div className="field-group">
          <label htmlFor="edit-cli-name" className="block text-xs font-semibold text-[var(--text-primary)]">
            Full Name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="edit-cli-name"
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={120}
            data-error="edit-cli-name-error"
            defaultValue={client.fullName}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
          <p id="edit-cli-name-error" className="field-error-msg">
            Enter a name (2–120 characters).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="edit-cli-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mobile (+91) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="edit-cli-mobile"
              name="mobileNumber"
              required
              minLength={10}
              {...INDIAN_MOBILE_INPUT_PROPS}
              data-error="edit-cli-mobile-error"
              defaultValue={client.mobileNumber}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p id="edit-cli-mobile-error" className="field-error-msg">
              Enter a valid 10-digit Indian mobile number (starts with 6–9).
            </p>
          </div>
          <div className="field-group">
            <label htmlFor="edit-cli-wa" className="block text-xs font-semibold text-[var(--text-primary)]">
              WhatsApp (blank = same as mobile)
            </label>
            <input
              id="edit-cli-wa"
              name="whatsappNumber"
              {...INDIAN_MOBILE_INPUT_PROPS}
              data-error="edit-cli-wa-error"
              defaultValue={client.whatsappNumber ?? ""}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p id="edit-cli-wa-error" className="field-error-msg">
              Enter a valid 10-digit Indian mobile number (or leave blank).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-cli-city" className="block text-xs font-semibold text-[var(--text-primary)]">
              City
            </label>
            <input
              id="edit-cli-city"
              name="city"
              type="text"
              maxLength={80}
              defaultValue={client.city}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="edit-cli-subagent" className="block text-xs font-semibold text-[var(--text-primary)]">
              Sub-Agent / POSP
            </label>
            <input
              id="edit-cli-subagent"
              name="subAgentName"
              type="text"
              maxLength={100}
              defaultValue={client.subAgentName}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edit-cli-address" className="block text-xs font-semibold text-[var(--text-primary)]">
            Address
          </label>
          <input
            id="edit-cli-address"
            name="address"
            type="text"
            maxLength={300}
            defaultValue={client.address}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="edit-cli-notes" className="block text-xs font-semibold text-[var(--text-primary)]">
            Notes
          </label>
          <textarea
            id="edit-cli-notes"
            name="notes"
            rows={2}
            maxLength={1000}
            defaultValue={client.notes}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save Changes
        </button>
      </form>
    </ModalDialog>
  );
}

function AddVehicleDialog({
  clientId,
  isOpen,
  onClose,
  onCreated,
}: {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);
  const [isNewVehicle, setIsNewVehicle] = useState(false);
  const [regInput, setRegInput] = useState("");
  const [category, setCategory] = useState<VehicleCategory>("4W_PRIVATE");
  const [makeAndModel, setMakeAndModel] = useState("");
  const [fuelType, setFuelType] = useState<FuelType>("PETROL");
  const [subtype, setSubtype] = useState<VehicleSubtype>("");
  const [subtypeManuallySet, setSubtypeManuallySet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const resetLocalState = () => {
    setIsNewVehicle(false);
    setRegInput("");
    setCategory("4W_PRIVATE");
    setMakeAndModel("");
    setFuelType("PETROL");
    setSubtype("");
    setSubtypeManuallySet(false);
  };

  const handleCategoryChange = (nextVal: string) => {
    const nextCat = nextVal as VehicleCategory;
    setCategory(nextCat);
    setSubtypeManuallySet(false);
    setSubtype(inferVehicleSubtype(nextCat, makeAndModel, fuelType));
  };

  const handleModelChange = (nextModel: string) => {
    setMakeAndModel(nextModel);
    if (!subtypeManuallySet) {
      setSubtype(inferVehicleSubtype(category, nextModel, fuelType));
    }
  };

  const handleFuelChange = (nextVal: string) => {
    const nextFuel = nextVal as FuelType;
    setFuelType(nextFuel);
    if (!subtypeManuallySet) {
      setSubtype(inferVehicleSubtype(category, makeAndModel, nextFuel));
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    const form = event.currentTarget;
    const fd = new FormData(form);
    const yearRaw = String(fd.get("manufacturingYear") ?? "").trim();
    const parsedYear = yearRaw ? Number.parseInt(yearRaw, 10) : null;

    setIsSaving(true);
    try {
      await createVehicle({
        clientId,
        registrationNumber: isNewVehicle ? regInput.trim() || "NEW" : regInput.trim(),
        isUnregisteredNew: isNewVehicle,
        vehicleCategory: category,
        vehicleSubtype: subtype,
        makeAndModel: makeAndModel.trim(),
        fuelType,
        manufacturingYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
        engineNumber: String(fd.get("engineNumber") ?? "").trim(),
        chassisNumber: String(fd.get("chassisNumber") ?? "").trim(),
        hypothecationFinancer: String(fd.get("hypothecationFinancer") ?? "").trim(),
      });
      toast.success("Vehicle added");
      form.reset();
      resetLocalState();
      onCreated();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add vehicle");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Add Motor Vehicle">
      <form
        key={isOpen ? "open" : "closed"}
        ref={formRef}
        onSubmit={handleSubmit}
        className="space-y-3 p-4 sm:p-5"
      >
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={isNewVehicle}
            onChange={(e) => setIsNewVehicle(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Brand-new unregistered vehicle (no permanent RC yet)
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="veh-rc" className="block text-xs font-semibold text-[var(--text-primary)]">
              Registration Number{" "}
              {isNewVehicle ? "(optional)" : <span className="text-red-600" aria-hidden="true">*</span>}
            </label>
            <input
              id="veh-rc"
              name="registrationNumber"
              type="text"
              required={!isNewVehicle}
              maxLength={15}
              value={regInput}
              onChange={(e) => setRegInput(e.target.value.toUpperCase())}
              placeholder={isNewVehicle ? "NEW" : "MH12AB1234"}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>

          <div>
            <label htmlFor="veh-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
              Vehicle Category <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <SelectField
              id="veh-cat"
              name="vehicleCategory"
              ariaLabel="Vehicle Category"
              value={category}
              onChange={handleCategoryChange}
              options={VEHICLE_CATEGORY_OPTIONS}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="veh-model" className="block text-xs font-semibold text-[var(--text-primary)]">
            Make &amp; Model <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="veh-model"
            name="makeAndModel"
            type="text"
            required
            minLength={2}
            maxLength={120}
            value={makeAndModel}
            onChange={(e) => handleModelChange(e.target.value)}
            placeholder="e.g. Toyota Fortuner / Honda Activa 6G / KTM Duke 390"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="veh-fuel" className="block text-xs font-semibold text-[var(--text-primary)]">
              Fuel Type
            </label>
            <SelectField
              id="veh-fuel"
              name="fuelType"
              ariaLabel="Fuel Type"
              value={fuelType}
              onChange={handleFuelChange}
              options={FUEL_TYPE_OPTIONS}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="veh-year" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mfg Year
            </label>
            <input
              id="veh-year"
              name="manufacturingYear"
              type="number"
              inputMode="numeric"
              min="1970"
              max={MAX_MFG_YEAR}
              onWheel={blurOnWheel}
              placeholder="2023"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        <VehicleSubtypePreview
          registrationNumber={regInput}
          isUnregisteredNew={isNewVehicle}
          category={category}
          subtype={subtype}
          onSubtypeChange={(next) => {
            setSubtype(next);
            setSubtypeManuallySet(true);
          }}
          makeAndModel={makeAndModel}
          fuelType={fuelType}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="veh-engine" className="block text-xs font-semibold text-[var(--text-primary)]">
              Engine Number
            </label>
            <input
              id="veh-engine"
              name="engineNumber"
              type="text"
              maxLength={40}
              placeholder="Optional"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
          <div>
            <label htmlFor="veh-chassis" className="block text-xs font-semibold text-[var(--text-primary)]">
              Chassis Number
            </label>
            <input
              id="veh-chassis"
              name="chassisNumber"
              type="text"
              maxLength={40}
              placeholder="Optional"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
        </div>

        <div>
          <label htmlFor="veh-financer" className="block text-xs font-semibold text-[var(--text-primary)]">
            Financer / Hypothecation
          </label>
          <input
            id="veh-financer"
            name="hypothecationFinancer"
            type="text"
            maxLength={120}
            placeholder="e.g. HDFC Bank"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save Vehicle
        </button>
      </form>
    </ModalDialog>
  );
}

function EditVehicleDialog({
  vehicle,
  onClose,
  onUpdated,
}: {
  vehicle: VehicleWithLatestPolicy | null;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);
  const [isUnregistered, setIsUnregistered] = useState(false);
  const [regInput, setRegInput] = useState("");
  const [category, setCategory] = useState<VehicleCategory>("4W_PRIVATE");
  const [makeAndModel, setMakeAndModel] = useState("");
  const [fuelType, setFuelType] = useState<FuelType>("PETROL");
  const [subtype, setSubtype] = useState<VehicleSubtype>("");
  const [subtypeManuallySet, setSubtypeManuallySet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (vehicle) {
      setIsUnregistered(vehicle.isUnregisteredNew);
      setRegInput(vehicle.isUnregisteredNew ? "" : vehicle.registrationNumber);
      setCategory(vehicle.vehicleCategory);
      setMakeAndModel(vehicle.makeAndModel);
      setFuelType(vehicle.fuelType);
      const initialSubtype =
        vehicle.vehicleSubtype ||
        inferVehicleSubtype(vehicle.vehicleCategory, vehicle.makeAndModel, vehicle.fuelType);
      setSubtype(initialSubtype);
      setSubtypeManuallySet(Boolean(vehicle.vehicleSubtype));
    }
  }, [vehicle]);

  if (!vehicle) return null;

  const handleCategoryChange = (nextVal: string) => {
    const nextCat = nextVal as VehicleCategory;
    setCategory(nextCat);
    setSubtypeManuallySet(false);
    setSubtype(inferVehicleSubtype(nextCat, makeAndModel, fuelType));
  };

  const handleModelChange = (nextModel: string) => {
    setMakeAndModel(nextModel);
    if (!subtypeManuallySet) {
      setSubtype(inferVehicleSubtype(category, nextModel, fuelType));
    }
  };

  const handleFuelChange = (nextVal: string) => {
    const nextFuel = nextVal as FuelType;
    setFuelType(nextFuel);
    if (!subtypeManuallySet) {
      setSubtype(inferVehicleSubtype(category, makeAndModel, nextFuel));
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    const fd = new FormData(event.currentTarget);
    const regRaw = regInput.trim();
    const yearRaw = String(fd.get("manufacturingYear") ?? "").trim();
    const parsedYear = yearRaw ? Number.parseInt(yearRaw, 10) : undefined;
    // Backend clears manufacturing_year to NULL when manufacturingYear === 0.
    const manufacturingYearPayload =
      yearRaw === ""
        ? vehicle.manufacturingYear != null
          ? 0
          : undefined
        : parsedYear && Number.isFinite(parsedYear)
          ? parsedYear
          : undefined;

    setIsSaving(true);
    try {
      await updateVehicle(vehicle.id, {
        registrationNumber: isUnregistered ? regRaw || "NEW" : regRaw.toUpperCase(),
        isUnregisteredNew: isUnregistered,
        vehicleCategory: category,
        vehicleSubtype: subtype,
        makeAndModel: makeAndModel.trim(),
        fuelType,
        manufacturingYear: manufacturingYearPayload,
        engineNumber: String(fd.get("engineNumber") ?? "").trim(),
        chassisNumber: String(fd.get("chassisNumber") ?? "").trim(),
        hypothecationFinancer: String(fd.get("hypothecationFinancer") ?? "").trim(),
      });
      toast.success("Vehicle details updated");
      onUpdated();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update vehicle");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog
      isOpen={true}
      onClose={onClose}
      title={vehicle.isUnregisteredNew ? "Set Permanent RC & Edit Vehicle" : "Edit Vehicle Details"}
      subtitle={vehicle.makeAndModel}
    >
      <form
        key={`${vehicle.id}-${vehicle.updatedAt}`}
        ref={formRef}
        onSubmit={handleSubmit}
        className="space-y-3 p-4 sm:p-5"
      >
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={isUnregistered}
            onChange={(e) => setIsUnregistered(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Still unregistered (no permanent RC yet)
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-veh-rc" className="block text-xs font-semibold text-[var(--text-primary)]">
              Registration Number{" "}
              {isUnregistered ? "(optional)" : <span className="text-red-600" aria-hidden="true">*</span>}
            </label>
            <input
              id="edit-veh-rc"
              name="registrationNumber"
              type="text"
              required={!isUnregistered}
              maxLength={15}
              value={regInput}
              onChange={(e) => setRegInput(e.target.value.toUpperCase())}
              placeholder="MH12AB1234"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>

          <div>
            <label htmlFor="edit-veh-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
              Vehicle Category <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <SelectField
              id="edit-veh-cat"
              name="vehicleCategory"
              ariaLabel="Vehicle Category"
              value={category}
              onChange={handleCategoryChange}
              options={VEHICLE_CATEGORY_OPTIONS}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edit-veh-model" className="block text-xs font-semibold text-[var(--text-primary)]">
            Make &amp; Model <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="edit-veh-model"
            name="makeAndModel"
            type="text"
            required
            minLength={2}
            maxLength={120}
            value={makeAndModel}
            onChange={(e) => handleModelChange(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="edit-veh-fuel" className="block text-xs font-semibold text-[var(--text-primary)]">
              Fuel Type
            </label>
            <SelectField
              id="edit-veh-fuel"
              name="fuelType"
              ariaLabel="Fuel Type"
              value={fuelType}
              onChange={handleFuelChange}
              options={FUEL_TYPE_OPTIONS}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-veh-year" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mfg Year
            </label>
            <input
              id="edit-veh-year"
              name="manufacturingYear"
              type="number"
              inputMode="numeric"
              min="1970"
              max={MAX_MFG_YEAR}
              onWheel={blurOnWheel}
              defaultValue={vehicle.manufacturingYear ?? ""}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        <VehicleSubtypePreview
          registrationNumber={regInput}
          isUnregisteredNew={isUnregistered}
          category={category}
          subtype={subtype}
          onSubtypeChange={(next) => {
            setSubtype(next);
            setSubtypeManuallySet(true);
          }}
          makeAndModel={makeAndModel}
          fuelType={fuelType}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-veh-engine" className="block text-xs font-semibold text-[var(--text-primary)]">
              Engine Number
            </label>
            <input
              id="edit-veh-engine"
              name="engineNumber"
              type="text"
              maxLength={40}
              defaultValue={vehicle.engineNumber}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
          <div>
            <label htmlFor="edit-veh-chassis" className="block text-xs font-semibold text-[var(--text-primary)]">
              Chassis Number
            </label>
            <input
              id="edit-veh-chassis"
              name="chassisNumber"
              type="text"
              maxLength={40}
              defaultValue={vehicle.chassisNumber}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edit-veh-financer" className="block text-xs font-semibold text-[var(--text-primary)]">
            Financer / Hypothecation
          </label>
          <input
            id="edit-veh-financer"
            name="hypothecationFinancer"
            type="text"
            maxLength={120}
            defaultValue={vehicle.hypothecationFinancer}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save Vehicle Changes
        </button>
      </form>
    </ModalDialog>
  );
}

function EditPolicyForm({
  policy,
  vehicle,
  onCancel,
  onSaved,
}: {
  policy: PolicyRecord;
  vehicle: VehicleWithLatestPolicy;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);

  const initialNet = Math.round((policy.ownDamagePremiumInr + policy.thirdPartyPremiumInr) * 100) / 100;
  const initialDefaultGst = Math.round(initialNet * 0.18 * 100) / 100;
  const initiallyCustomGst =
    policy.gstAmountInr > 0 && Math.abs(policy.gstAmountInr - initialDefaultGst) > 0.01;

  const [insurerName, setInsurerName] = useState(policy.insurerName);
  const [policyNumber, setPolicyNumber] = useState(policy.policyNumber);
  const [policyType, setPolicyType] = useState<PolicyType>(policy.policyType);
  const [renewalStatus, setRenewalStatus] = useState<RenewalStatus>(policy.renewalStatus);
  const [startDate, setStartDate] = useState(policy.policyStartDate);
  const [expiryDate, setExpiryDate] = useState(policy.policyExpiryDate);
  const [tpExpiryDate, setTpExpiryDate] = useState(policy.thirdPartyExpiryDate ?? "");
  const [idv, setIdv] = useState(policy.insuredDeclaredValueInr ? String(policy.insuredDeclaredValueInr) : "");
  const [ncbPercent, setNcbPercent] = useState(String(policy.noClaimBonusPercent));
  const [odPremium, setOdPremium] = useState(
    policy.ownDamagePremiumInr ? String(policy.ownDamagePremiumInr) : "",
  );
  const [tpPremium, setTpPremium] = useState(
    policy.thirdPartyPremiumInr ? String(policy.thirdPartyPremiumInr) : "",
  );
  const [isCustomGst, setIsCustomGst] = useState(initiallyCustomGst);
  const [customGstInput, setCustomGstInput] = useState(
    initiallyCustomGst ? String(policy.gstAmountInr) : "",
  );
  const [followupNotes, setFollowupNotes] = useState(policy.followupNotes);
  const [selectedAddons, setSelectedAddons] = useState<string[]>(policy.addons ?? []);
  const [insurerAddons, setInsurerAddons] = useState<string[]>([]);
  const [agencyAddons, setAgencyAddons] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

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
          // Non-fatal: presets and custom input still work.
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [insurerName]);

  const isTpOnly = policyType === "TP_ONLY";
  const isSaod = policyType === "SAOD";
  const isGcvVehicle = vehicle.vehicleCategory === "GCV";

  const premiumCalc = calculatePolicyPremium({
    policyType,
    odInput: odPremium,
    tpInput: tpPremium,
    gstOverrideInput: isCustomGst ? customGstInput : "",
  });
  const premiumCheck = validatePolicyPremiumForm(policyType, premiumCalc);
  const {
    od: odNum,
    tp: tpNum,
    net: netNum,
    autoGst18: autoGstNum,
    gst: gstNum,
    gross: grossNum,
    effectiveGstPercent,
    gcvRecommendedGst,
  } = premiumCalc;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    const trimmedInsurer = insurerName.trim();
    if (trimmedInsurer.length < 2) {
      toast.error("Enter the insurance company name.");
      return;
    }
    if (expiryDate < startDate) {
      toast.error("Expiry date cannot be earlier than start date.");
      return;
    }
    if (isSaod && tpExpiryDate && tpExpiryDate < startDate) {
      toast.error("Third-Party expiry date cannot be earlier than start date.");
      return;
    }
    if (!premiumCheck.valid) {
      toast.error(premiumCheck.error ?? "Enter valid premium details before saving.");
      return;
    }

    setIsSaving(true);
    try {
      await updatePolicy(policy.id, {
        insurerName: trimmedInsurer,
        policyNumber: policyNumber.trim(),
        policyType,
        renewalStatus,
        policyStartDate: startDate,
        policyExpiryDate: expiryDate,
        thirdPartyExpiryDate: isSaod ? tpExpiryDate.trim() : "",
        insuredDeclaredValueInr: isTpOnly ? 0 : Math.max(0, Number.parseFloat(idv) || 0),
        noClaimBonusPercent: isTpOnly ? 0 : Number.parseInt(ncbPercent, 10) || 0,
        addons: selectedAddons,
        ownDamagePremiumInr: odNum,
        thirdPartyPremiumInr: tpNum,
        gstAmountInr: isCustomGst ? gstNum : undefined,
        followupNotes: followupNotes.trim(),
      });
      toast.success("Policy updated");
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update policy");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/50 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--brand-primary)]">
          Edit Policy Record
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-semibold text-slate-600 underline"
        >
          Cancel edit
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="field-group min-w-0">
          <label htmlFor="ep-insurer" className="block text-xs font-semibold text-slate-700">
            Insurer <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <div className="mt-1">
            <ComboboxInput
              id="ep-insurer"
              name="insurerName"
              required
              maxLength={100}
              value={insurerName}
              onChange={setInsurerName}
              options={INDIAN_MOTOR_INSURERS}
              dataError="ep-insurer-error"
              placeholder="HDFC ERGO"
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
          <p id="ep-insurer-error" className="field-error-msg">
            Enter the insurance company name.
          </p>
        </div>

        <div className="min-w-0">
          <label htmlFor="ep-num" className="block text-xs font-semibold text-slate-700">
            Policy Number
          </label>
          <input
            id="ep-num"
            name="policyNumber"
            type="text"
            maxLength={64}
            value={policyNumber}
            onChange={(e) => setPolicyNumber(e.target.value)}
            placeholder="Optional"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase placeholder:font-sans placeholder:normal-case"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="ep-type" className="block text-xs font-semibold text-slate-700">
            Policy Type
          </label>
          <SelectField
            id="ep-type"
            ariaLabel="Policy Type"
            value={policyType}
            onChange={(val) => {
              const nextType = val as PolicyType;
              setPolicyType(nextType);
              if (isCustomGst) {
                setIsCustomGst(false);
                setCustomGstInput("");
              }
              if (nextType === "TP_ONLY") {
                const { next, removed } = stripOdOnlyAddons(selectedAddons);
                if (removed.length > 0) {
                  setSelectedAddons(next);
                  toast.info(`Removed ${removed.length} OD-only add-on(s) not applicable to Third-Party`);
                }
              }
            }}
            options={POLICY_TYPE_OPTIONS}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
          />
        </div>

        <div className="min-w-0">
          <label htmlFor="ep-status" className="block text-xs font-semibold text-slate-700">
            Renewal Status
          </label>
          <SelectField
            id="ep-status"
            ariaLabel="Renewal Status"
            value={renewalStatus}
            onChange={(val) => setRenewalStatus(val as RenewalStatus)}
            options={RENEWAL_STATUS_OPTIONS}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
          />
        </div>
      </div>

      <div className={`grid grid-cols-1 gap-2.5 ${isSaod ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <div className="min-w-0">
          <label htmlFor="ep-start" className="block text-xs font-semibold text-slate-700">
            Start Date <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="ep-start"
            type="date"
            required
            value={startDate}
            onChange={(e) => {
              const nextStart = e.target.value;
              setStartDate(nextStart);
              if (expiryDate && nextStart > expiryDate) {
                setExpiryDate(nextStart);
              }
            }}
            className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div className="min-w-0">
          <label htmlFor="ep-exp" className="block text-xs font-semibold text-slate-700">
            Expiry Date <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="ep-exp"
            type="date"
            required
            min={startDate || undefined}
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        {isSaod ? (
          <div className="min-w-0">
            <label htmlFor="ep-tp-exp" className="block text-xs font-semibold text-slate-700">
              TP Expiry (SAOD)
            </label>
            <input
              id="ep-tp-exp"
              type="date"
              min={startDate || undefined}
              value={tpExpiryDate}
              onChange={(e) => setTpExpiryDate(e.target.value)}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        ) : null}
      </div>

      {!isTpOnly ? (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0">
            <label htmlFor="ep-idv" className="block text-xs font-semibold text-slate-700">
              IDV (₹)
            </label>
            <input
              id="ep-idv"
              type="number"
              inputMode="decimal"
              min="0"
              step="1"
              onWheel={blurOnWheel}
              value={idv}
              onChange={(e) => setIdv(e.target.value)}
              placeholder="0"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>

          <div className="min-w-0">
            <label htmlFor="ep-ncb" className="block text-xs font-semibold text-slate-700">
              NCB %
            </label>
            <SelectField
              id="ep-ncb"
              ariaLabel="NCB percent"
              value={ncbPercent}
              onChange={setNcbPercent}
              options={NCB_PERCENT_OPTIONS}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>
      ) : null}

      <div className={`grid grid-cols-1 gap-2.5 ${!isTpOnly && !isSaod ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {!isTpOnly ? (
          <div className="min-w-0">
            <label htmlFor="ep-od" className="block text-xs font-semibold text-slate-700">
              OD Premium (₹) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="ep-od"
              type="number"
              inputMode="decimal"
              required
              min="0.01"
              step="0.01"
              onWheel={blurOnWheel}
              value={odPremium}
              onChange={(e) => setOdPremium(e.target.value)}
              placeholder="e.g. 4500"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        ) : null}

        {!isSaod ? (
          <div className="min-w-0">
            <label htmlFor="ep-tp" className="block text-xs font-semibold text-slate-700">
              TP Premium (₹) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="ep-tp"
              type="number"
              inputMode="decimal"
              required
              min="0.01"
              step="0.01"
              onWheel={blurOnWheel}
              value={tpPremium}
              onChange={(e) => setTpPremium(e.target.value)}
              placeholder="e.g. 3416"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        ) : null}

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1">
            <label htmlFor="ep-gst" className="block text-xs font-semibold text-slate-700">
              {isCustomGst ? `GST (${effectiveGstPercent}%)` : "GST (Auto 18%)"}
            </label>
            <div className="flex items-center gap-1.5">
              {!isSaod && isGcvVehicle && tpNum > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomGst(true);
                    setCustomGstInput(String(gcvRecommendedGst));
                  }}
                  className="text-[11px] font-semibold text-[var(--brand-interactive)] underline"
                >
                  12% GCV TP
                </button>
              ) : null}
              {isCustomGst ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomGst(false);
                    setCustomGstInput("");
                  }}
                  className="text-[11px] font-semibold text-[var(--brand-interactive)] underline"
                >
                  Reset 18%
                </button>
              ) : null}
            </div>
          </div>
          <input
            id="ep-gst"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            onWheel={blurOnWheel}
            value={isCustomGst ? customGstInput : ""}
            onChange={(e) => {
              const val = e.target.value;
              if (val.trim() === "") {
                setIsCustomGst(false);
                setCustomGstInput("");
              } else {
                setIsCustomGst(true);
                setCustomGstInput(val);
              }
            }}
            placeholder={String(autoGstNum)}
            className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>
      </div>

      {/* Live Net + GST = Gross Payable Preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-xs">
        <span className="tabular-figures text-[var(--text-secondary)]">
          Net {formatINR(netNum, true)} +{" "}
          {isCustomGst ? `Custom GST (${effectiveGstPercent}%)` : "18% GST"}{" "}
          {formatINR(gstNum, true)}
        </span>
        <span
          className={`tabular-figures font-bold ${
            grossNum > 0 ? "text-[var(--text-primary)]" : "text-amber-700"
          }`}
        >
          Gross {formatINR(grossNum, true)}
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

      <div className="rounded-lg border border-slate-200/80 bg-white p-2.5">
        <PolicyAddonPicker
          compact
          selectedAddons={selectedAddons}
          onChange={setSelectedAddons}
          policyType={policyType}
          vehicleCategory={vehicle.vehicleCategory}
          fuelType={vehicle.fuelType}
          insurerName={insurerName}
          insurerAddons={insurerAddons}
          agencyAddons={agencyAddons}
        />
      </div>

      <div>
        <label htmlFor="ep-notes" className="block text-xs font-semibold text-slate-700">
          Follow-up Notes
        </label>
        <textarea
          id="ep-notes"
          rows={2}
          maxLength={1000}
          value={followupNotes}
          onChange={(e) => setFollowupNotes(e.target.value)}
          placeholder="Optional renewal or quote notes…"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
      </div>

      <button
        type="submit"
        disabled={isSaving || !premiumCheck.valid}
        className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white disabled:opacity-60"
      >
        {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
        {premiumCheck.valid
          ? `Save Policy Corrections (${formatINR(grossNum, true)})`
          : "Enter Premium Details to Save"}
      </button>
    </form>
  );
}

function VehiclePoliciesDialog({
  clientId,
  vehicle,
  isOwner,
  onClose,
  onChanged,
}: {
  clientId: string;
  vehicle: VehicleWithLatestPolicy | null;
  isOwner: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<PolicyRecord | null>(null);
  const [restoringPolicyId, setRestoringPolicyId] = useState<string | null>(null);
  const [policyPendingDelete, setPolicyPendingDelete] = useState<PolicyRecord | null>(null);
  const [isDeletingPolicy, setIsDeletingPolicy] = useState(false);

  const vehicleId = vehicle?.id ?? null;

  const loadPolicies = useCallback(async (targetVehicleId: string, options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    try {
      const res = await getVehicleDetail(targetVehicleId);
      setPolicies(res.vehicle.policies);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load policy history");
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!vehicleId) {
      setPolicies([]);
      setEditingPolicy(null);
      return;
    }
    void loadPolicies(vehicleId);
  }, [loadPolicies, vehicleId]);

  if (!vehicle) return null;

  const handleRestoreActive = async (pol: PolicyRecord) => {
    if (restoringPolicyId) return;
    setRestoringPolicyId(pol.id);
    try {
      await updatePolicy(pol.id, { renewalStatus: "ACTIVE" });
      toast.success(`Restored ${pol.insurerName} (${formatPolicyTypeLabel(pol.policyType)}) to Active`);
      await loadPolicies(vehicle.id, { silent: true });
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to restore policy");
    } finally {
      setRestoringPolicyId(null);
    }
  };

  const openPolicies = policies.filter(
    (p) => p.renewalStatus !== "RENEWED" && p.renewalStatus !== "LOST",
  );
  const historyPolicies = policies.filter(
    (p) => p.renewalStatus === "RENEWED" || p.renewalStatus === "LOST",
  );

  const renderPolicyRow = (pol: PolicyRecord, isArchived: boolean) => {
    const badge = getPolicyStatusBadge(pol);
    const canRestore = pol.renewalStatus === "RENEWED" && pol.daysRemaining >= 0;
    const typePillClass =
      pol.policyType === "SAOD"
        ? "bg-sky-100 text-sky-800"
        : pol.policyType === "TP_ONLY"
          ? "bg-amber-100 text-amber-900"
          : "bg-slate-100 text-slate-700";

    return (
      <li
        key={pol.id}
        className={`rounded-xl border border-[var(--border-subtle)] p-3 text-xs ${
          isArchived ? "bg-[var(--surface-canvas)]/70" : "bg-white"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="break-words font-bold text-[var(--text-primary)]">
                {pol.insurerName}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${typePillClass}`}
              >
                {formatPolicyTypeLabel(pol.policyType)}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="tabular-figures mt-1 text-[11px] text-[var(--text-secondary)]">
              {formatIndianDate(pol.policyStartDate)} → {formatIndianDate(pol.policyExpiryDate)}
              {pol.policyType !== "TP_ONLY" ? ` · NCB ${pol.noClaimBonusPercent}%` : ""}
              {pol.insuredDeclaredValueInr > 0
                ? ` · IDV ${formatINR(pol.insuredDeclaredValueInr)}`
                : ""}
            </p>
            {pol.policyNumber ? (
              <p className="mt-0.5 font-mono text-[11px] text-slate-500 [overflow-wrap:anywhere]">
                Policy No: {pol.policyNumber}
              </p>
            ) : null}
            {pol.addons && pol.addons.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {pol.addons.map((tag) => (
                  <span
                    key={tag}
                    className="max-w-[200px] truncate rounded-md border border-emerald-200/80 bg-[#ecfdf5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857]"
                    title={tag}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <span className="tabular-figures mr-1 whitespace-nowrap text-sm font-bold text-[var(--text-primary)]">
              {formatINR(pol.grossPremiumInr)}
            </span>
            {canRestore ? (
              <button
                type="button"
                disabled={restoringPolicyId === pol.id}
                onClick={() => void handleRestoreActive(pol)}
                className="pressable inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-[#ecfdf5] px-2.5 text-xs font-semibold text-[#047857] hover:bg-emerald-100 disabled:opacity-60"
              >
                {restoringPolicyId === pol.id ? (
                  <PremiumSpinner className="h-3.5 w-3.5" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Make Active
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setEditingPolicy(pol)}
              aria-label={`Edit policy ${pol.policyNumber || pol.insurerName}`}
              className="pressable btn-secondary-hover inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            {isOwner ? (
              <button
                type="button"
                onClick={() => setPolicyPendingDelete(pol)}
                aria-label={`Delete policy ${pol.policyNumber || pol.insurerName}`}
                className="pressable btn-danger-hover flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </li>
    );
  };

  const handleConfirmDeletePolicy = async () => {
    if (!policyPendingDelete || isDeletingPolicy) return;
    setIsDeletingPolicy(true);
    try {
      await deletePolicy(policyPendingDelete.id);
      toast.success("Policy deleted");
      setPolicyPendingDelete(null);
      if (editingPolicy?.id === policyPendingDelete.id) {
        setEditingPolicy(null);
      }
      await loadPolicies(vehicle.id, { silent: true });
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete policy");
    } finally {
      setIsDeletingPolicy(false);
    }
  };

  return (
    <>
      <ModalDialog
        isOpen={true}
        onClose={onClose}
        title={`Policies · ${formatVehiclePlate(vehicle.registrationNumber, vehicle.isUnregisteredNew)}`}
        subtitle={vehicle.makeAndModel}
        maxWidth={640}
      >
        <div className="space-y-3 p-4 sm:p-5">
          {editingPolicy ? (
            <EditPolicyForm
              key={`${editingPolicy.id}-${editingPolicy.updatedAt}`}
              policy={editingPolicy}
              vehicle={vehicle}
              onCancel={() => setEditingPolicy(null)}
              onSaved={async () => {
                setEditingPolicy(null);
                await loadPolicies(vehicle.id, { silent: true });
                onChanged();
              }}
            />
          ) : null}

          {isLoading ? (
            <PolicyHistorySkeleton />
          ) : policies.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-center">
              <p className="text-xs text-slate-500">No policies recorded for this vehicle yet.</p>
              <Link
                href={`/policies/new?clientId=${encodeURIComponent(clientId)}&vehicleId=${encodeURIComponent(vehicle.id)}`}
                onClick={onClose}
                className="pressable btn-primary-hover mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                Add First Policy
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {openPolicies.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#047857]">
                    Active Coverage ({openPolicies.length})
                  </p>
                  <ul className="space-y-2.5">
                    {openPolicies.map((pol) => renderPolicyRow(pol, false))}
                  </ul>
                </div>
              ) : null}

              {historyPolicies.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Past / Renewed History ({historyPolicies.length})
                  </p>
                  <ul className="space-y-2.5">
                    {historyPolicies.map((pol) => renderPolicyRow(pol, true))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </ModalDialog>

      <ConfirmDialog
        isOpen={Boolean(policyPendingDelete)}
        onClose={() => setPolicyPendingDelete(null)}
        onConfirm={handleConfirmDeletePolicy}
        title="Delete Policy"
        message={
          policyPendingDelete
            ? `Permanently delete the ${policyPendingDelete.insurerName} policy expiring ${formatIndianDate(policyPendingDelete.policyExpiryDate)}? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete Policy"
        isDestructive
        isLoading={isDeletingPolicy}
      />
    </>
  );
}
