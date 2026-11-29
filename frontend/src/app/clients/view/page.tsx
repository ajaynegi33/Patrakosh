"use client";

import { Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CarFront,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DocumentVaultPanel } from "@/components/DocumentVaultPanel";
import { useAuth } from "@/lib/authSession";
import {
  formatCategoryLabel,
  formatIndianDate,
  formatINR,
  formatPolicyTypeLabel,
  formatVehiclePlate,
} from "@/lib/indianFormat";
import {
  createVehicle,
  deleteClient,
  deleteVehicle,
  getClientDetail,
  updateVehicle,
  type ClientDetail,
  type FuelType,
  type VehicleCategory,
} from "@/lib/patrakoshApi";

export default function ClientDetailViewPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-16 text-xs text-slate-500">
            Loading client profile…
          </div>
        }
      >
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
  const [addVehicleOpen, setAddVehicleOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!clientId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await getClientDetail(clientId);
      setClient(res.client);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load client");
    } finally {
      setIsLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleDeleteClient = async () => {
    if (!client) return;
    if (!window.confirm(`Delete ${client.fullName}? This cannot be undone.`)) return;
    try {
      await deleteClient(client.id);
      toast.success("Client deleted");
      router.replace("/clients");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete client");
    }
  };

  const handleUpdateRC = async (vehicleId: string, currentRC: string) => {
    const nextRC = window.prompt("Enter permanent RC Registration Number (e.g. MH12AB1234):", currentRC);
    if (!nextRC || !nextRC.trim()) return;
    try {
      await updateVehicle(vehicleId, {
        registrationNumber: nextRC.trim().toUpperCase(),
        isUnregisteredNew: false,
      });
      toast.success("Vehicle RC updated");
      void loadDetail();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update RC");
    }
  };

  const handleDeleteVehicle = async (vehicleId: string, regNo: string) => {
    if (!window.confirm(`Delete vehicle ${regNo}?`)) return;
    try {
      await deleteVehicle(vehicleId);
      toast.success(`Deleted ${regNo}`);
      void loadDetail();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete vehicle");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Client 360°…
      </div>
    );
  }

  if (!client) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-6 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">Client not found</p>
        <Link
          href="/clients"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-interactive)] underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Clients
        </Link>
      </div>
    );
  }

  const waDigits = (client.whatsappNumber || client.mobileNumber).replace(/[^0-9]/g, "");

  return (
    <div className="space-y-4">
      <Link
        href="/clients"
        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All Clients
      </Link>

      {/* Client 360° Header Card */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="heading-tight break-words text-lg font-bold text-[var(--text-primary)] sm:text-xl">
              {client.fullName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
              <span className="tabular-figures font-medium">+91 {client.mobileNumber}</span>
              {client.city ? <span>{client.city}</span> : null}
              {client.subAgentName ? (
                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                  POSP: {client.subAgentName}
                </span>
              ) : null}
            </div>
            {client.notes ? (
              <p className="prose-cap mt-2 text-xs text-[var(--text-secondary)]">{client.notes}</p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <a
              href={`tel:+91${client.mobileNumber}`}
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Phone className="h-3.5 w-3.5" />
              Call
            </a>
            <a
              href={`https://wa.me/91${waDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#16a34a] px-3 text-xs font-semibold text-white"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            {user?.role === "OWNER" ? (
              <button
                type="button"
                onClick={() => void handleDeleteClient()}
                aria-label="Delete client"
                className="pressable inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Vehicles Owned by Client */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
            Vehicles ({client.vehicles.length})
          </h2>
          <button
            type="button"
            onClick={() => setAddVehicleOpen(true)}
            className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4 text-amber-300" />
            Add Vehicle
          </button>
        </div>

        {client.vehicles.length === 0 ? (
          <div className="py-8 text-center">
            <CarFront className="mx-auto h-8 w-8 text-slate-300" strokeWidth={1.5} />
            <p className="mt-2 text-xs text-slate-500">
              No vehicles added yet. Add a 2W, Private Car, or Commercial vehicle above.
            </p>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {client.vehicles.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-slate-800/85 bg-white px-2 py-0.5 font-mono text-xs font-extrabold tracking-wider text-slate-900">
                      <span className="text-[9px] font-bold text-blue-700">IND</span>
                      {formatVehiclePlate(vehicle.registrationNumber, vehicle.isUnregisteredNew)}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                      {formatCategoryLabel(vehicle.vehicleCategory)} · {vehicle.fuelType}
                    </span>
                  </div>

                  <h3 className="mt-2 break-words text-sm font-bold text-[var(--text-primary)]">
                    {vehicle.makeAndModel}
                    {vehicle.manufacturingYear ? ` (${vehicle.manufacturingYear})` : ""}
                  </h3>

                  {vehicle.hypothecationFinancer ? (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Hypothecation: {vehicle.hypothecationFinancer}
                    </p>
                  ) : null}

                  {vehicle.latestPolicy ? (
                    <div className="mt-2.5 rounded-lg border border-[var(--border-subtle)] bg-white p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {vehicle.latestPolicy.insurerName}
                        </span>
                        <span className="tabular-figures font-bold text-[var(--brand-primary)]">
                          {formatINR(vehicle.latestPolicy.grossPremiumInr)}
                        </span>
                      </div>
                      <p className="tabular-figures mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        {formatPolicyTypeLabel(vehicle.latestPolicy.policyType)} · Expires{" "}
                        {formatIndianDate(vehicle.latestPolicy.policyExpiryDate)} · NCB{" "}
                        {vehicle.latestPolicy.noClaimBonusPercent}%
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-amber-800">No policy recorded yet.</p>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Link
                    href={`/policies/new?clientId=${encodeURIComponent(client.id)}&vehicleId=${encodeURIComponent(vehicle.id)}`}
                    className="pressable inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5 text-amber-300" />
                    Add Policy
                  </Link>
                  {vehicle.isUnregisteredNew ? (
                    <button
                      type="button"
                      onClick={() => void handleUpdateRC(vehicle.id, vehicle.registrationNumber)}
                      className="pressable inline-flex min-h-10 items-center justify-center rounded-lg border border-amber-300 bg-[#fffbeb] px-2.5 text-xs font-semibold text-amber-900"
                    >
                      Set RC No.
                    </button>
                  ) : null}
                  {user?.role === "OWNER" ? (
                    <button
                      type="button"
                      onClick={() => void handleDeleteVehicle(vehicle.id, vehicle.registrationNumber)}
                      aria-label={`Delete ${vehicle.registrationNumber}`}
                      className="pressable flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Private Cloudflare R2 Document Vault */}
      <DocumentVaultPanel
        clientId={client.id}
        title={`Client KYC & Vehicle Vault (${client.fullName})`}
      />

      <AddVehicleDialog
        clientId={client.id}
        isOpen={addVehicleOpen}
        onClose={() => setAddVehicleOpen(false)}
        onCreated={() => void loadDetail()}
      />
    </div>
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
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [isNewVehicle, setIsNewVehicle] = useState(false);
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
    const yearRaw = String(fd.get("manufacturingYear") ?? "").trim();
    const parsedYear = yearRaw ? Number.parseInt(yearRaw, 10) : null;

    setIsSaving(true);
    try {
      await createVehicle({
        clientId,
        registrationNumber: isNewVehicle
          ? String(fd.get("registrationNumber") ?? "NEW").trim() || "NEW"
          : String(fd.get("registrationNumber") ?? "").trim(),
        isUnregisteredNew: isNewVehicle,
        vehicleCategory: String(fd.get("vehicleCategory") ?? "4W_PRIVATE") as VehicleCategory,
        makeAndModel: String(fd.get("makeAndModel") ?? "").trim(),
        fuelType: String(fd.get("fuelType") ?? "PETROL") as FuelType,
        manufacturingYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
        engineNumber: String(fd.get("engineNumber") ?? "").trim(),
        chassisNumber: String(fd.get("chassisNumber") ?? "").trim(),
        hypothecationFinancer: String(fd.get("hypothecationFinancer") ?? "").trim(),
      });
      toast.success("Vehicle added");
      form.reset();
      setIsNewVehicle(false);
      onCreated();
      dialogRef.current?.close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add vehicle");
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
            Add Motor Vehicle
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
                Registration Number {isNewVehicle ? "(optional)" : "*"}
              </label>
              <input
                id="veh-rc"
                name="registrationNumber"
                type="text"
                required={!isNewVehicle}
                maxLength={15}
                placeholder={isNewVehicle ? "NEW" : "MH12AB1234"}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
              />
            </div>

            <div>
              <label htmlFor="veh-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
                Vehicle Category *
              </label>
              <select
                id="veh-cat"
                name="vehicleCategory"
                defaultValue="4W_PRIVATE"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="2W">2-Wheeler (Bike/Scooter)</option>
                <option value="4W_PRIVATE">Private Car</option>
                <option value="GCV">Commercial GCV (Truck/Tempo)</option>
                <option value="PCV">Passenger PCV (Taxi/Auto/Bus)</option>
                <option value="MISC_D">Misc-D (Tractor/JCB)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="veh-model" className="block text-xs font-semibold text-[var(--text-primary)]">
              Make &amp; Model *
            </label>
            <input
              id="veh-model"
              name="makeAndModel"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. Maruti Swift VXi / Honda Activa 6G"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="veh-fuel" className="block text-xs font-semibold text-[var(--text-primary)]">
                Fuel Type
              </label>
              <select
                id="veh-fuel"
                name="fuelType"
                defaultValue="PETROL"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="PETROL">Petrol</option>
                <option value="DIESEL">Diesel</option>
                <option value="CNG">CNG</option>
                <option value="EV">Electric (EV)</option>
                <option value="HYBRID">Hybrid</option>
                <option value="LPG">LPG</option>
              </select>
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
                max="2100"
                placeholder="2023"
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Vehicle
          </button>
        </form>
      </div>
    </dialog>
  );
}
