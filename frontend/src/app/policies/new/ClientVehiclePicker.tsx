"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CarFront, Check, Plus, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { SelectField } from "@/components/Dropdown";
import { HumanAvatar } from "@/components/HumanAvatar";
import { PremiumSpinner, ShimmerBox } from "@/components/LoadingPrimitives";
import { ModalDialog } from "@/components/ModalDialog";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { VehicleIcon } from "@/components/VehicleIcon";
import { VehicleSubtypePreview } from "@/components/VehicleSubtypePreview";
import { inferVehicleSubtype } from "@/lib/vehicleIconResolver";
import {
  formatCategoryLabel,
  formatIndianDate,
  formatVehiclePlate,
  INDIAN_MOBILE_INPUT_PROPS,
} from "@/lib/indianFormat";
import {
  createClient,
  createVehicle,
  searchClientsQuick,
  type ClientDetail,
  type ClientQuickMatch,
  type FuelType,
  type VehicleCategory,
  type VehicleSubtype,
  type VehicleWithLatestPolicy,
} from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";

interface ClientVehiclePickerProps {
  selectedClientId: string;
  selectedClient: Pick<
    ClientDetail,
    "id" | "fullName" | "mobileNumber" | "city" | "subAgentName"
  > | null;
  isLoadingClient: boolean;
  vehicles: VehicleWithLatestPolicy[];
  selectedVehicleId: string;
  onSelectClient: (client: {
    id: string;
    fullName: string;
    mobileNumber: string;
    city: string;
    subAgentName: string;
  }) => void;
  onClearClient: () => void;
  onSelectVehicle: (vehicleId: string) => void;
  onRequestNewClient: (initialQuery: string) => void;
  onRequestAddVehicle: () => void;
}

export function ClientVehiclePicker({
  selectedClientId,
  selectedClient,
  isLoadingClient,
  vehicles,
  selectedVehicleId,
  onSelectClient,
  onClearClient,
  onSelectVehicle,
  onRequestNewClient,
  onRequestAddVehicle,
}: ClientVehiclePickerProps) {
  const listboxId = useId();
  const comboboxContainerRef = useRef<HTMLDivElement>(null);

  const [clientSearch, setClientSearch] = useState("");
  const [clientResults, setClientResults] = useState<ClientQuickMatch[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [isSearchingClients, setIsSearchingClients] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isChangingVehicle, setIsChangingVehicle] = useState(false);

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;

  useEffect(() => {
    setIsChangingVehicle(false);
  }, [selectedClientId, selectedVehicleId]);

  useEffect(() => {
    if (selectedClientId || !dropdownOpen) return;
    const trimmed = clientSearch.trim();
    if (trimmed.length < 2) {
      setClientResults([]);
      setTotalMatches(0);
      setIsSearchingClients(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingClients(true);
    const timer = window.setTimeout(() => {
      void searchClientsQuick(trimmed, 20, controller.signal)
        .then((res) => {
          setClientResults(res.items);
          setTotalMatches(res.totalCount);
          setActiveIndex(0);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setClientResults([]);
            setTotalMatches(0);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearchingClients(false);
          }
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [clientSearch, dropdownOpen, selectedClientId]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        comboboxContainerRef.current &&
        !comboboxContainerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [dropdownOpen]);

  const handleChooseClient = (c: ClientQuickMatch) => {
    onSelectClient({
      id: c.id,
      fullName: c.fullName,
      mobileNumber: c.mobileNumber,
      city: c.city,
      subAgentName: c.subAgentName,
    });
    setClientSearch("");
    setDropdownOpen(false);
  };

  // Compact 2-tile summary bar once BOTH client & vehicle are selected (reclaims ~180px)
  if (selectedClientId && selectedVehicle && !isChangingVehicle) {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-[#ecfdf5]/55 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <HumanAvatar
              seed={selectedClientId}
              name={selectedClient?.fullName ?? "Client"}
              size="sm"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {selectedClient ? selectedClient.fullName : "Loading client…"}
              </p>
              {selectedClient ? (
                <p className="tabular-figures truncate text-xs text-[var(--text-secondary)]">
                  +91 {selectedClient.mobileNumber}
                  {selectedClient.city ? ` · ${selectedClient.city}` : ""}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearClient();
              setDropdownOpen(true);
            }}
            aria-label="Change selected client"
            className="pressable btn-secondary-hover inline-flex min-h-9 shrink-0 items-center rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-zinc-700"
          >
            Change
          </button>
        </div>

        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-emerald-200 bg-[#ecfdf5]/55 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <VehicleIcon
              category={selectedVehicle.vehicleCategory}
              subtype={selectedVehicle.vehicleSubtype}
              fuelType={selectedVehicle.fuelType}
              makeAndModel={selectedVehicle.makeAndModel}
              size={46}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <IndianNumberPlate
                  registrationNumber={selectedVehicle.registrationNumber}
                  isUnregisteredNew={selectedVehicle.isUnregisteredNew}
                  category={selectedVehicle.vehicleCategory}
                  fuelType={selectedVehicle.fuelType}
                  size="sm"
                />
                <span className="text-[11px] font-medium text-zinc-500">
                  {formatCategoryLabel(selectedVehicle.vehicleCategory)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]">
                {selectedVehicle.makeAndModel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsChangingVehicle(true)}
            aria-label="Change selected vehicle"
            className="pressable btn-secondary-hover inline-flex min-h-9 shrink-0 items-center rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-zinc-700"
          >
            Change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Client Combobox or Selected Client Card */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="pol-client-search"
            className="text-xs font-semibold text-[var(--text-primary)]"
          >
            Client <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          {!selectedClientId ? (
            <button
              type="button"
              onClick={() => onRequestNewClient(clientSearch)}
              className="pressable inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brand-interactive)] hover:bg-[#ecfdf5]"
            >
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.85} />
              New client
            </button>
          ) : null}
        </div>

        {selectedClientId ? (
          <div className="mt-1.5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/55 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <HumanAvatar
                seed={selectedClientId}
                name={selectedClient?.fullName ?? "Client"}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {selectedClient ? selectedClient.fullName : "Loading client…"}
                </p>
                {selectedClient ? (
                  <p className="tabular-figures truncate text-xs text-[var(--text-secondary)]">
                    +91 {selectedClient.mobileNumber}
                    {selectedClient.city ? ` · ${selectedClient.city}` : ""}
                    {selectedClient.subAgentName ? ` · ${selectedClient.subAgentName}` : ""}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClearClient();
                setDropdownOpen(true);
              }}
              aria-label="Change selected client"
              className="pressable inline-flex min-h-9 shrink-0 items-center rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-zinc-700"
            >
              Change
            </button>
          </div>
        ) : (
          <div ref={comboboxContainerRef} className="relative mt-1.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                id="pol-client-search"
                type="search"
                role="combobox"
                aria-expanded={dropdownOpen}
                aria-controls={listboxId}
                aria-autocomplete="list"
                value={clientSearch}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setClientSearch(e.target.value);
                  setDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
                    setDropdownOpen(true);
                    return;
                  }
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.min(i + 1, Math.max(0, clientResults.length - 1)));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && dropdownOpen && clientResults[activeIndex]) {
                    e.preventDefault();
                    handleChooseClient(clientResults[activeIndex]);
                  } else if (e.key === "Escape") {
                    setDropdownOpen(false);
                  }
                }}
                placeholder="Type at least 2 chars: name, mobile, or RC plate…"
                className="min-h-11 w-full rounded-xl border border-zinc-300 bg-white py-2 pl-9 pr-9 text-[var(--text-primary)]"
              />
              {clientSearch ? (
                <button
                  type="button"
                  onClick={() => setClientSearch("")}
                  aria-label="Clear client search"
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            {dropdownOpen ? (
              <div
                id={listboxId}
                role="listbox"
                className="absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.09)]"
              >
                {clientSearch.trim().length < 2 ? (
                  <p className="px-3 py-3 text-xs text-zinc-500">
                    Type at least 2 characters (name, 10-digit mobile, or RC plate) to search clients.
                  </p>
                ) : isSearchingClients ? (
                  <div className="space-y-1.5 p-1.5">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 px-2 py-1.5">
                        <ShimmerBox className="h-8 w-8 rounded-full" />
                        <div className="flex-1 space-y-1.5">
                          <ShimmerBox className="h-3.5 w-32" />
                          <ShimmerBox className="h-3 w-24" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : clientResults.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-xs text-zinc-600">
                    <span>No client matches &ldquo;{clientSearch.trim()}&rdquo;.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDropdownOpen(false);
                        onRequestNewClient(clientSearch);
                      }}
                      className="font-semibold text-[var(--brand-interactive)] underline"
                    >
                      Create client
                    </button>
                  </div>
                ) : (
                  <>
                    {clientResults.map((c, idx) => {
                      const highlighted = idx === activeIndex;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="option"
                          aria-selected={highlighted}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleChooseClient(c)}
                          className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left ${
                            highlighted ? "bg-[#ecfdf5] text-[#047857]" : "text-[var(--text-primary)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <HumanAvatar seed={c.id} name={c.fullName} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">{c.fullName}</p>
                              <p className="tabular-figures truncate text-xs text-zinc-500">
                                +91 {c.mobileNumber}
                                {c.city ? ` · ${c.city}` : ""}
                              </p>
                            </div>
                          </div>
                          <span className="tabular-figures shrink-0 text-[11px] font-medium text-zinc-500">
                            {c.vehicleCount} {c.vehicleCount === 1 ? "vehicle" : "vehicles"}
                          </span>
                        </button>
                      );
                    })}
                    {totalMatches > clientResults.length ? (
                      <p className="tabular-figures border-t border-[var(--border-subtle)] px-3 py-2 text-[11px] text-zinc-500">
                        Showing {clientResults.length} of{" "}
                        {new Intl.NumberFormat("en-IN").format(totalMatches)} matches — type mobile
                        or city to narrow.
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Vehicle Selector */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Vehicle <span className="text-red-600" aria-hidden="true">*</span>
          </span>
          {selectedClientId ? (
            <div className="flex items-center gap-1.5">
              {isChangingVehicle && selectedVehicle ? (
                <button
                  type="button"
                  onClick={() => setIsChangingVehicle(false)}
                  className="pressable inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100"
                >
                  Done
                </button>
              ) : null}
              <button
                type="button"
                onClick={onRequestAddVehicle}
                className="pressable inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--brand-interactive)] hover:bg-[#ecfdf5]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Add vehicle
              </button>
            </div>
          ) : null}
        </div>

        {!selectedClientId ? (
          <p className="mt-1.5 rounded-xl border border-dashed border-zinc-300 bg-[var(--surface-canvas)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
            Select a client above to choose or add a vehicle.
          </p>
        ) : isLoadingClient ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading vehicles"
            className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <ShimmerBox className="h-16 rounded-xl" />
            <ShimmerBox className="h-16 rounded-xl" />
          </div>
        ) : vehicles.length === 0 ? (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300 bg-[var(--surface-canvas)] px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <CarFront className="h-4 w-4 shrink-0 text-zinc-400" />
              <span>This client has no vehicles yet.</span>
            </div>
            <button
              type="button"
              onClick={onRequestAddVehicle}
              className="pressable inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add first vehicle
            </button>
          </div>
        ) : vehicles.length <= 4 ? (
          <div
            role="radiogroup"
            aria-label="Select vehicle"
            className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {vehicles.map((v) => {
              const selected = v.id === selectedVehicleId;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    onSelectVehicle(v.id);
                    setIsChangingVehicle(false);
                  }}
                  className={`pressable flex min-h-16 items-start justify-between gap-2 rounded-xl border p-2.5 text-left ${
                    selected
                      ? "border-[#059669] bg-[#ecfdf5]/60 ring-1 ring-[#059669]/25"
                      : "hover-card border-[var(--border-subtle)] bg-white"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <VehicleIcon
                      category={v.vehicleCategory}
                      subtype={v.vehicleSubtype}
                      fuelType={v.fuelType}
                      makeAndModel={v.makeAndModel}
                      size={44}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <IndianNumberPlate
                          registrationNumber={v.registrationNumber}
                          isUnregisteredNew={v.isUnregisteredNew}
                          category={v.vehicleCategory}
                          fuelType={v.fuelType}
                          size="sm"
                        />
                        <span className="text-[11px] font-medium text-zinc-500">
                          {formatCategoryLabel(v.vehicleCategory)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {v.makeAndModel}
                      </p>
                      {v.activePolicies && v.activePolicies.length > 0 ? (
                        <p className="tabular-figures mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                          {v.activePolicies
                            .map((pol) => {
                              const tag =
                                pol.policyType === "SAOD"
                                  ? "OD"
                                  : pol.policyType === "TP_ONLY"
                                    ? "TP"
                                    : "Full";
                              return `${tag}: ${pol.insurerName} (${formatIndianDate(pol.policyExpiryDate)})`;
                            })
                            .join(" · ")}
                        </p>
                      ) : v.latestPolicy ? (
                        <p className="tabular-figures mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          Last expiry {formatIndianDate(v.latestPolicy.policyExpiryDate)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      selected
                        ? "border-[#059669] bg-[#059669] text-white"
                        : "border-zinc-300 bg-white"
                    }`}
                  >
                    {selected ? <Check className="h-3 w-3" strokeWidth={2.6} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <SelectField
            id="pol-vehicle"
            ariaLabel="Vehicle"
            value={selectedVehicleId}
            placeholder="Select vehicle…"
            onChange={(val) => {
              onSelectVehicle(val);
              setIsChangingVehicle(false);
            }}
            options={[
              { value: "", label: "Select vehicle…" },
              ...vehicles.map((v) => ({
                value: v.id,
                label: `${formatVehiclePlate(v.registrationNumber, v.isUnregisteredNew)} · ${v.makeAndModel}`,
              })),
            ]}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
          />
        )}
      </div>
    </div>
  );
}

export function QuickAddClientModal({
  isOpen,
  initialQuery,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  initialQuery: string;
  onClose: () => void;
  onCreated: (client: Awaited<ReturnType<typeof createClient>>["client"]) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);
  const [isSaving, setIsSaving] = useState(false);

  const trimmedQuery = initialQuery.trim();
  const isDigits = /^[6-9][0-9]{0,9}$/.test(trimmedQuery);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (isSaving) return;
    const form = event.currentTarget;
    const fd = new FormData(form);
    setIsSaving(true);
    try {
      const res = await createClient({
        fullName: String(fd.get("fullName") ?? "").trim(),
        mobileNumber: String(fd.get("mobileNumber") ?? "").trim(),
        city: String(fd.get("city") ?? "").trim(),
        subAgentName: String(fd.get("subAgentName") ?? "").trim(),
      });
      toast.success(`Client added: ${res.client.fullName}`);
      onCreated(res.client);
      form.reset();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to add client. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="New client"
      subtitle="Add the vehicle owner and continue recording the policy."
      maxWidth={460}
    >
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-3.5 p-4 sm:p-5">
        <div className="field-group">
          <label htmlFor="qc-name" className="block text-xs font-semibold text-[var(--text-primary)]">
            Full name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="qc-name"
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={120}
            defaultValue={!isDigits ? trimmedQuery : ""}
            data-error="qc-name-error"
            placeholder="Rahul Sharma"
            className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
          />
          <p id="qc-name-error" className="field-error-msg">
            Enter a full name (at least 2 characters).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="qc-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mobile (+91) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="qc-mobile"
              name="mobileNumber"
              required
              minLength={10}
              {...INDIAN_MOBILE_INPUT_PROPS}
              defaultValue={isDigits ? trimmedQuery.slice(0, 10) : ""}
              data-error="qc-mobile-error"
              placeholder="9811245678"
              className="tabular-figures mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
            />
            <p id="qc-mobile-error" className="field-error-msg">
              Enter a 10-digit Indian mobile number.
            </p>
          </div>
          <div>
            <label htmlFor="qc-city" className="block text-xs font-semibold text-[var(--text-primary)]">
              City
            </label>
            <input
              id="qc-city"
              name="city"
              type="text"
              maxLength={80}
              placeholder="Pune"
              className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="qc-posp" className="block text-xs font-semibold text-[var(--text-primary)]">
            Sub-agent / POSP (optional)
          </label>
          <input
            id="qc-posp"
            name="subAgentName"
            type="text"
            maxLength={100}
            placeholder="Direct"
            className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save client
        </button>
      </form>
    </ModalDialog>
  );
}

export function QuickAddVehicleModal({
  clientId,
  isOpen,
  onClose,
  onCreated,
}: {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onCreated: (vehicleId: string) => void;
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
    event.stopPropagation();
    if (isSaving) return;
    const form = event.currentTarget;
    setIsSaving(true);
    try {
      const res = await createVehicle({
        clientId,
        registrationNumber: isNewVehicle ? regInput.trim() || "NEW" : regInput.trim(),
        isUnregisteredNew: isNewVehicle,
        vehicleCategory: category,
        vehicleSubtype: subtype,
        makeAndModel: makeAndModel.trim(),
        fuelType,
      });
      toast.success("Vehicle added");
      form.reset();
      resetLocalState();
      onCreated(res.vehicle.id);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to add vehicle. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Add vehicle"
      subtitle="Vehicle will be selected for this policy automatically."
      maxWidth={480}
    >
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-3.5 p-4 sm:p-5">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={isNewVehicle}
            onChange={(e) => setIsNewVehicle(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 accent-[#059669]"
          />
          Brand-new unregistered vehicle (no permanent RC yet)
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="qv-rc" className="block text-xs font-semibold text-[var(--text-primary)]">
              RC number{" "}
              {isNewVehicle ? (
                "(optional)"
              ) : (
                <span className="text-red-600" aria-hidden="true">*</span>
              )}
            </label>
            <input
              id="qv-rc"
              name="registrationNumber"
              type="text"
              required={!isNewVehicle}
              maxLength={15}
              value={regInput}
              onChange={(e) => setRegInput(e.target.value.toUpperCase())}
              data-error="qv-rc-error"
              placeholder={isNewVehicle ? "NEW" : "MH12AB1234"}
              className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono uppercase"
            />
            <p id="qv-rc-error" className="field-error-msg">
              Enter the vehicle registration number.
            </p>
          </div>

          <div>
            <label htmlFor="qv-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
              Category <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <SelectField
              id="qv-cat"
              name="vehicleCategory"
              ariaLabel="Category"
              value={category}
              onChange={handleCategoryChange}
              options={[
                { value: "2W", label: "2-Wheeler" },
                { value: "4W_PRIVATE", label: "Private Car" },
                { value: "GCV", label: "Commercial GCV" },
                { value: "PCV", label: "Passenger PCV" },
                { value: "MISC_D", label: "Misc-D" },
              ]}
              className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="qv-model" className="block text-xs font-semibold text-[var(--text-primary)]">
              Make &amp; model <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="qv-model"
              name="makeAndModel"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={makeAndModel}
              onChange={(e) => handleModelChange(e.target.value)}
              data-error="qv-model-error"
              placeholder="Toyota Fortuner / Honda Activa 6G"
              className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2"
            />
            <p id="qv-model-error" className="field-error-msg">
              Enter make and model (at least 2 characters).
            </p>
          </div>

          <div>
            <label htmlFor="qv-fuel" className="block text-xs font-semibold text-[var(--text-primary)]">
              Fuel
            </label>
            <SelectField
              id="qv-fuel"
              name="fuelType"
              ariaLabel="Fuel"
              value={fuelType}
              onChange={handleFuelChange}
              options={[
                { value: "PETROL", label: "Petrol" },
                { value: "DIESEL", label: "Diesel" },
                { value: "CNG", label: "CNG" },
                { value: "EV", label: "Electric (EV)" },
                { value: "HYBRID", label: "Hybrid" },
                { value: "LPG", label: "LPG" },
              ]}
              className="mt-1 min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[var(--text-primary)]"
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

        <button
          type="submit"
          disabled={isSaving}
          className="pressable btn-primary-hover inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Save vehicle
        </button>
      </form>
    </ModalDialog>
  );
}
