"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CarFront,
  FileClock,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { DocumentVaultPanel } from "@/components/DocumentVaultPanel";
import { HumanAvatar } from "@/components/HumanAvatar";
import { ConfirmDialog, ModalDialog } from "@/components/ModalDialog";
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
  deletePolicy,
  deleteVehicle,
  getClientDetail,
  getVehicleDetail,
  updateClient,
  updatePolicy,
  updateVehicle,
  type ClientDetail,
  type FuelType,
  type PolicyRecord,
  type PolicyType,
  type VehicleCategory,
  type VehicleWithLatestPolicy,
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
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleWithLatestPolicy | null>(null);
  const [historyVehicle, setHistoryVehicle] = useState<VehicleWithLatestPolicy | null>(null);

  const [confirmDeleteClientOpen, setConfirmDeleteClientOpen] = useState(false);
  const [isDeletingClient, setIsDeletingClient] = useState(false);
  const [vehiclePendingDelete, setVehiclePendingDelete] = useState<VehicleWithLatestPolicy | null>(
    null,
  );
  const [isDeletingVehicle, setIsDeletingVehicle] = useState(false);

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
      await deleteVehicle(vehiclePendingDelete.id);
      toast.success(
        `Deleted ${formatVehiclePlate(vehiclePendingDelete.registrationNumber, vehiclePendingDelete.isUnregisteredNew)}`,
      );
      setVehiclePendingDelete(null);
      void loadDetail();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete vehicle");
    } finally {
      setIsDeletingVehicle(false);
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
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <HumanAvatar seed={client.id} name={client.fullName} size="lg" className="mt-0.5" />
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
              {client.address ? (
                <p className="prose-cap mt-1 text-xs text-slate-500">{client.address}</p>
              ) : null}
              {client.notes ? (
                <p className="prose-cap mt-2 text-xs text-[var(--text-secondary)]">{client.notes}</p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditClientOpen(true)}
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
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
                onClick={() => setConfirmDeleteClientOpen(true)}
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
                    <span className="inline-flex items-center gap-1.5 rounded-md border-2 border-zinc-800/85 bg-white px-2 py-0.5 font-mono text-xs font-extrabold tracking-wider text-zinc-900">
                      <span className="text-[9px] font-bold text-emerald-700">IND</span>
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
                        <span className="tabular-figures font-bold text-[var(--text-primary)]">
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
                    className="pressable btn-primary-hover inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                    Add Policy
                  </Link>
                  <button
                    type="button"
                    onClick={() => setHistoryVehicle(vehicle)}
                    className="pressable inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
                  >
                    <FileClock className="h-3.5 w-3.5" />
                    Policies
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingVehicle(vehicle)}
                    className={
                      vehicle.isUnregisteredNew
                        ? "pressable inline-flex min-h-10 items-center justify-center rounded-lg border border-amber-300 bg-[#fffbeb] px-2.5 text-xs font-semibold text-amber-900"
                        : "pressable inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
                    }
                  >
                    {vehicle.isUnregisteredNew ? (
                      "Set RC No."
                    ) : (
                      <>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </>
                    )}
                  </button>
                  {user?.role === "OWNER" ? (
                    <button
                      type="button"
                      onClick={() => setVehiclePendingDelete(vehicle)}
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
        vehicles={client.vehicles}
        title={`Client KYC & Vehicle Vault (${client.fullName})`}
      />

      <AddVehicleDialog
        clientId={client.id}
        isOpen={addVehicleOpen}
        onClose={() => setAddVehicleOpen(false)}
        onCreated={() => void loadDetail()}
      />

      <EditClientDialog
        client={client}
        isOpen={editClientOpen}
        onClose={() => setEditClientOpen(false)}
        onUpdated={() => void loadDetail()}
      />

      <EditVehicleDialog
        vehicle={editingVehicle}
        onClose={() => setEditingVehicle(null)}
        onUpdated={() => void loadDetail()}
      />

      <VehiclePoliciesDialog
        vehicle={historyVehicle}
        isOwner={user?.role === "OWNER"}
        onClose={() => setHistoryVehicle(null)}
        onChanged={() => void loadDetail()}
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
      <form onSubmit={handleSubmit} className="space-y-3 p-4 sm:p-5">
        <div>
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
            defaultValue={client.fullName}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-cli-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mobile (+91) <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <input
              id="edit-cli-mobile"
              name="mobileNumber"
              type="tel"
              inputMode="numeric"
              required
              defaultValue={client.mobileNumber}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="edit-cli-wa" className="block text-xs font-semibold text-[var(--text-primary)]">
              WhatsApp (blank = same as mobile)
            </label>
            <input
              id="edit-cli-wa"
              name="whatsappNumber"
              type="tel"
              inputMode="numeric"
              defaultValue={client.whatsappNumber ?? ""}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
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
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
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
  const [isNewVehicle, setIsNewVehicle] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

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
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add vehicle");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Add Motor Vehicle">
      <form onSubmit={handleSubmit} className="space-y-3 p-4 sm:p-5">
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
              placeholder={isNewVehicle ? "NEW" : "MH12AB1234"}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>

          <div>
            <label htmlFor="veh-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
              Vehicle Category <span className="text-red-600" aria-hidden="true">*</span>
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
            Make &amp; Model <span className="text-red-600" aria-hidden="true">*</span>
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
  const [isUnregistered, setIsUnregistered] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (vehicle) {
      setIsUnregistered(vehicle.isUnregisteredNew);
    }
  }, [vehicle]);

  if (!vehicle) return null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    const fd = new FormData(event.currentTarget);
    const regRaw = String(fd.get("registrationNumber") ?? "").trim();
    const yearRaw = String(fd.get("manufacturingYear") ?? "").trim();
    const parsedYear = yearRaw ? Number.parseInt(yearRaw, 10) : undefined;

    setIsSaving(true);
    try {
      await updateVehicle(vehicle.id, {
        registrationNumber: isUnregistered ? regRaw || "NEW" : regRaw.toUpperCase(),
        isUnregisteredNew: isUnregistered,
        vehicleCategory: String(fd.get("vehicleCategory") ?? vehicle.vehicleCategory) as VehicleCategory,
        makeAndModel: String(fd.get("makeAndModel") ?? "").trim(),
        fuelType: String(fd.get("fuelType") ?? vehicle.fuelType) as FuelType,
        manufacturingYear: parsedYear && Number.isFinite(parsedYear) ? parsedYear : undefined,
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
      <form key={vehicle.id} onSubmit={handleSubmit} className="space-y-3 p-4 sm:p-5">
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
              defaultValue={vehicle.isUnregisteredNew ? "" : vehicle.registrationNumber}
              placeholder="MH12AB1234"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
            />
          </div>

          <div>
            <label htmlFor="edit-veh-cat" className="block text-xs font-semibold text-[var(--text-primary)]">
              Vehicle Category <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <select
              id="edit-veh-cat"
              name="vehicleCategory"
              defaultValue={vehicle.vehicleCategory}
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
            defaultValue={vehicle.makeAndModel}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="edit-veh-fuel" className="block text-xs font-semibold text-[var(--text-primary)]">
              Fuel Type
            </label>
            <select
              id="edit-veh-fuel"
              name="fuelType"
              defaultValue={vehicle.fuelType}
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
            <label htmlFor="edit-veh-year" className="block text-xs font-semibold text-[var(--text-primary)]">
              Mfg Year
            </label>
            <input
              id="edit-veh-year"
              name="manufacturingYear"
              type="number"
              inputMode="numeric"
              min="1970"
              max="2100"
              defaultValue={vehicle.manufacturingYear ?? ""}
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
        </div>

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
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save Vehicle Changes
        </button>
      </form>
    </ModalDialog>
  );
}

function VehiclePoliciesDialog({
  vehicle,
  isOwner,
  onClose,
  onChanged,
}: {
  vehicle: VehicleWithLatestPolicy | null;
  isOwner: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<PolicyRecord | null>(null);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [policyPendingDelete, setPolicyPendingDelete] = useState<PolicyRecord | null>(null);
  const [isDeletingPolicy, setIsDeletingPolicy] = useState(false);

  const loadPolicies = useCallback(async (vehicleId: string) => {
    setIsLoading(true);
    try {
      const res = await getVehicleDetail(vehicleId);
      setPolicies(res.vehicle.policies);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load policy history");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!vehicle) {
      setPolicies([]);
      setEditingPolicy(null);
      return;
    }
    void loadPolicies(vehicle.id);
  }, [loadPolicies, vehicle]);

  if (!vehicle) return null;

  const handleSavePolicyEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingPolicy || isSavingPolicy) return;
    const fd = new FormData(event.currentTarget);
    const od = Number.parseFloat(String(fd.get("ownDamagePremiumInr") ?? "0")) || 0;
    const tp = Number.parseFloat(String(fd.get("thirdPartyPremiumInr") ?? "0")) || 0;
    const gstRaw = String(fd.get("gstAmountInr") ?? "").trim();
    const gst = gstRaw !== "" ? Math.max(0, Number.parseFloat(gstRaw) || 0) : undefined;

    setIsSavingPolicy(true);
    try {
      await updatePolicy(editingPolicy.id, {
        insurerName: String(fd.get("insurerName") ?? "").trim(),
        policyNumber: String(fd.get("policyNumber") ?? "").trim(),
        policyType: String(fd.get("policyType") ?? editingPolicy.policyType) as PolicyType,
        policyStartDate: String(fd.get("policyStartDate") ?? editingPolicy.policyStartDate),
        policyExpiryDate: String(fd.get("policyExpiryDate") ?? editingPolicy.policyExpiryDate),
        thirdPartyExpiryDate: String(fd.get("thirdPartyExpiryDate") ?? "").trim(),
        insuredDeclaredValueInr:
          Number.parseFloat(String(fd.get("insuredDeclaredValueInr") ?? "0")) || 0,
        noClaimBonusPercent:
          Number.parseInt(String(fd.get("noClaimBonusPercent") ?? "0"), 10) || 0,
        ownDamagePremiumInr: od,
        thirdPartyPremiumInr: tp,
        gstAmountInr: gst,
        followupNotes: String(fd.get("followupNotes") ?? "").trim(),
      });
      toast.success("Policy updated");
      setEditingPolicy(null);
      await loadPolicies(vehicle.id);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update policy");
    } finally {
      setIsSavingPolicy(false);
    }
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
      await loadPolicies(vehicle.id);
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
            <form
              key={editingPolicy.id}
              onSubmit={handleSavePolicyEdit}
              className="space-y-3 rounded-xl border border-emerald-200 bg-[#ecfdf5]/50 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--brand-primary)]">
                  Edit Policy Record
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingPolicy(null)}
                  className="text-xs font-semibold text-slate-600 underline"
                >
                  Cancel edit
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ep-insurer" className="block text-xs font-semibold text-slate-700">
                    Insurer <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ep-insurer"
                    name="insurerName"
                    type="text"
                    required
                    maxLength={100}
                    defaultValue={editingPolicy.insurerName}
                    className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ep-num" className="block text-xs font-semibold text-slate-700">
                    Policy Number
                  </label>
                  <input
                    id="ep-num"
                    name="policyNumber"
                    type="text"
                    maxLength={64}
                    defaultValue={editingPolicy.policyNumber}
                    className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="ep-type" className="block text-xs font-semibold text-slate-700">
                    Policy Type
                  </label>
                  <select
                    id="ep-type"
                    name="policyType"
                    defaultValue={editingPolicy.policyType}
                    className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="COMPREHENSIVE">Comprehensive</option>
                    <option value="SAOD">Standalone OD</option>
                    <option value="TP_ONLY">Third-Party</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ep-start" className="block text-xs font-semibold text-slate-700">
                    Start Date <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ep-start"
                    name="policyStartDate"
                    type="date"
                    required
                    defaultValue={editingPolicy.policyStartDate}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ep-exp" className="block text-xs font-semibold text-slate-700">
                    Expiry Date <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ep-exp"
                    name="policyExpiryDate"
                    type="date"
                    required
                    defaultValue={editingPolicy.policyExpiryDate}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="ep-idv" className="block text-xs font-semibold text-slate-700">
                    IDV (₹)
                  </label>
                  <input
                    id="ep-idv"
                    name="insuredDeclaredValueInr"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    defaultValue={editingPolicy.insuredDeclaredValueInr}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ep-ncb" className="block text-xs font-semibold text-slate-700">
                    NCB %
                  </label>
                  <select
                    id="ep-ncb"
                    name="noClaimBonusPercent"
                    defaultValue={String(editingPolicy.noClaimBonusPercent)}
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
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="ep-tp-exp" className="block text-xs font-semibold text-slate-700">
                    TP Expiry (SAOD)
                  </label>
                  <input
                    id="ep-tp-exp"
                    name="thirdPartyExpiryDate"
                    type="date"
                    defaultValue={editingPolicy.thirdPartyExpiryDate ?? ""}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="ep-od" className="block text-xs font-semibold text-slate-700">
                    OD Premium (₹)
                  </label>
                  <input
                    id="ep-od"
                    name="ownDamagePremiumInr"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    defaultValue={editingPolicy.ownDamagePremiumInr}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ep-tp" className="block text-xs font-semibold text-slate-700">
                    TP Premium (₹)
                  </label>
                  <input
                    id="ep-tp"
                    name="thirdPartyPremiumInr"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    defaultValue={editingPolicy.thirdPartyPremiumInr}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ep-gst" className="block text-xs font-semibold text-slate-700">
                    GST (₹)
                  </label>
                  <input
                    id="ep-gst"
                    name="gstAmountInr"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    defaultValue={editingPolicy.gstAmountInr}
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ep-notes" className="block text-xs font-semibold text-slate-700">
                  Follow-up Notes
                </label>
                <textarea
                  id="ep-notes"
                  name="followupNotes"
                  rows={2}
                  maxLength={1000}
                  defaultValue={editingPolicy.followupNotes}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingPolicy}
                className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isSavingPolicy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save Policy Corrections
              </button>
            </form>
          ) : null}

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading policy history…
            </div>
          ) : policies.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No policies recorded for this vehicle yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {policies.map((pol) => (
                <li
                  key={pol.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-white p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[var(--text-primary)]">
                          {pol.insurerName}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {formatPolicyTypeLabel(pol.policyType)}
                        </span>
                        <span className="rounded bg-[#ecfdf5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857]">
                          {pol.renewalStatus.replace("_", " ")}
                        </span>
                      </div>
                      <p className="tabular-figures mt-1 text-[11px] text-[var(--text-secondary)]">
                        {formatIndianDate(pol.policyStartDate)} →{" "}
                        {formatIndianDate(pol.policyExpiryDate)} · NCB {pol.noClaimBonusPercent}%
                        {pol.insuredDeclaredValueInr > 0
                          ? ` · IDV ${formatINR(pol.insuredDeclaredValueInr)}`
                          : ""}
                      </p>
                      {pol.policyNumber ? (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 [overflow-wrap:anywhere]">
                          Policy No: {pol.policyNumber}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tabular-figures mr-1 text-sm font-bold text-[var(--text-primary)]">
                        {formatINR(pol.grossPremiumInr)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingPolicy(pol)}
                        aria-label={`Edit policy ${pol.policyNumber || pol.insurerName}`}
                        className="pressable inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => setPolicyPendingDelete(pol)}
                          aria-label={`Delete policy ${pol.policyNumber || pol.insurerName}`}
                          className="pressable flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-red-200 bg-[#fef2f2] text-[#dc2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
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
