"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, KeyRound, Loader2, LogOut, ShieldCheck, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/authSession";
import {
  changeOwnPassword,
  createAgencyUser,
  listAgencyUsers,
  logoutAllSessions,
  updateAgencyUserStatus,
  type AgencyUser,
  type UserRole,
} from "@/lib/patrakoshApi";

export default function StaffAndAccountPage() {
  return (
    <AppShell>
      <StaffAndAccountContent />
    </AppShell>
  );
}

function StaffAndAccountContent() {
  const router = useRouter();
  const { user, clearSession } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [staffList, setStaffList] = useState<AgencyUser[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const loadStaff = useCallback(async () => {
    if (!isOwner) return;
    setIsLoadingStaff(true);
    try {
      const res = await listAgencyUsers();
      setStaffList(res.users);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load staff accounts");
    } finally {
      setIsLoadingStaff(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUpdatingPassword) return;
    const form = event.currentTarget;
    const fd = new FormData(form);
    setIsUpdatingPassword(true);
    try {
      await changeOwnPassword({
        currentPassword: String(fd.get("currentPassword") ?? ""),
        newPassword: String(fd.get("newPassword") ?? ""),
      });
      form.reset();
      toast.success("Password updated · Other devices signed out");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update password");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleLogoutAll = async () => {
    try {
      await logoutAllSessions();
      clearSession();
      toast.success("Signed out from all devices");
      router.replace("/login");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke sessions");
    }
  };

  const handleToggleActive = async (member: AgencyUser) => {
    const nextState = !member.isActive;
    if (
      !nextState &&
      !window.confirm(
        `Deactivate ${member.fullName}? All their active sessions will be revoked immediately.`,
      )
    ) {
      return;
    }

    try {
      const res = await updateAgencyUserStatus(member.id, nextState);
      setStaffList((prev) => prev.map((u) => (u.id === member.id ? res.user : u)));
      toast.success(
        nextState
          ? `Reactivated ${member.fullName}`
          : `Deactivated ${member.fullName} · Active sessions revoked`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update staff status");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="heading-tight text-lg font-bold text-[var(--text-primary)]">
          {isOwner ? "Staff Access & Account Security" : "Account Security"}
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Signed in as <span className="font-semibold text-[var(--text-primary)]">{user?.fullName}</span> ({user?.role})
        </p>
      </div>

      {/* Owner-Only Excel / CSV Migration & Export Shortcut */}
      {isOwner ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-white p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[var(--brand-primary)]">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
                Excel / CSV Import &amp; Backup Export
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Migrate your agency spreadsheet with dry-run validation or download a CSV backup.
              </p>
            </div>
          </div>
          <Link
            href="/import"
            className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--brand-primary)] bg-white px-3.5 text-xs font-semibold text-[var(--brand-primary)]"
          >
            Open Importer
          </Link>
        </section>
      ) : null}

      {/* Owner-Only Staff Management */}
      {isOwner ? (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div>
              <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
                Agency Staff Accounts
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Deactivating a staff member immediately revokes all their active tokens.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddStaffOpen(true)}
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white"
            >
              <UserPlus className="h-4 w-4 text-amber-300" />
              Add Staff
            </button>
          </div>

          {isLoadingStaff ? (
            <p className="py-6 text-center text-xs text-slate-500">Loading staff list…</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {staffList.map((member) => {
                const isSelf = member.id === user?.id;
                return (
                  <li key={member.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {member.fullName}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                          {member.role}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            member.isActive
                              ? "bg-[#ecfdf5] text-[#059669]"
                              : "bg-[#fef2f2] text-[#dc2626]"
                          }`}
                        >
                          {member.isActive ? "Active" : "Deactivated"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                        {member.email}
                        {member.mobileNumber ? ` · +91 ${member.mobileNumber}` : ""}
                      </p>
                    </div>

                    {!isSelf ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(member)}
                        className={`pressable min-h-10 shrink-0 rounded-lg border px-3 text-xs font-semibold ${
                          member.isActive
                            ? "border-red-200 bg-[#fef2f2] text-[#dc2626]"
                            : "border-emerald-200 bg-[#ecfdf5] text-[#059669]"
                        }`}
                      >
                        {member.isActive ? "Deactivate" : "Reactivate"}
                      </button>
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-slate-400">You</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {/* Password & Sessions Security */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-white p-4">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" />
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
            Change Password (Strong Argon2id)
          </h2>
        </div>

        <form onSubmit={handleChangePassword} className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cur-pass" className="block text-xs font-semibold text-[var(--text-primary)]">
                Current Password
              </label>
              <input
                id="cur-pass"
                name="currentPassword"
                type="password"
                required
                autoComplete="current-password"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="new-pass" className="block text-xs font-semibold text-[var(--text-primary)]">
                New Password (min 10 chars)
              </label>
              <input
                id="new-pass"
                name="newPassword"
                type="password"
                required
                minLength={10}
                maxLength={128}
                autoComplete="new-password"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
              <p className="field-error-msg">Password must be at least 10 characters long.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="pressable inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white disabled:opacity-60"
            >
              {isUpdatingPassword ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-amber-300" />
              )}
              Update Password
            </button>

            <button
              type="button"
              onClick={() => void handleLogoutAll()}
              className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-[#fef2f2] px-3 text-xs font-semibold text-[#dc2626]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out All Devices
            </button>
          </div>
        </form>
      </section>

      {isOwner ? (
        <AddStaffDialog
          isOpen={addStaffOpen}
          onClose={() => setAddStaffOpen(false)}
          onCreated={(created) => setStaffList((prev) => [...prev, created])}
        />
      ) : null}
    </div>
  );
}

function AddStaffDialog({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (u: AgencyUser) => void;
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
      const res = await createAgencyUser({
        fullName: String(fd.get("fullName") ?? "").trim(),
        email: String(fd.get("email") ?? "").trim(),
        mobileNumber: String(fd.get("mobileNumber") ?? "").trim() || undefined,
        password: String(fd.get("password") ?? ""),
        role: String(fd.get("role") ?? "STAFF") as UserRole,
      });
      toast.success(`Added ${res.user.fullName} (${res.user.role})`);
      onCreated(res.user);
      form.reset();
      dialogRef.current?.close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add staff member");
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
            Add Staff Member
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
            <label htmlFor="st-name" className="block text-xs font-semibold text-[var(--text-primary)]">
              Full Name *
            </label>
            <input
              id="st-name"
              name="fullName"
              type="text"
              required
              minLength={2}
              maxLength={120}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="st-email" className="block text-xs font-semibold text-[var(--text-primary)]">
              Email Address *
            </label>
            <input
              id="st-email"
              name="email"
              type="email"
              required
              spellCheck={false}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="st-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
                Indian Mobile (optional)
              </label>
              <input
                id="st-mobile"
                name="mobileNumber"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="st-role" className="block text-xs font-semibold text-[var(--text-primary)]">
                Role
              </label>
              <select
                id="st-role"
                name="role"
                defaultValue="STAFF"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="STAFF">STAFF (No Deletes / No Staff Mgmt)</option>
                <option value="OWNER">OWNER (Full Access)</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="st-pass" className="block text-xs font-semibold text-[var(--text-primary)]">
              Temporary Password (min 10 chars) *
            </label>
            <input
              id="st-pass"
              name="password"
              type="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Create Staff Account
          </button>
        </form>
      </div>
    </dialog>
  );
}
