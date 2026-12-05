"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, KeyRound, LogOut, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SelectField } from "@/components/Dropdown";
import { HumanAvatar } from "@/components/HumanAvatar";
import { PremiumSpinner, StaffListSkeleton } from "@/components/LoadingPrimitives";
import { ConfirmDialog, ModalDialog } from "@/components/ModalDialog";
import { INDIAN_MOBILE_INPUT_PROPS } from "@/lib/indianFormat";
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
import { useFormAriaSync } from "@/lib/useFormAriaSync";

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
  const [memberToDeactivate, setMemberToDeactivate] = useState<AgencyUser | null>(null);
  const [isTogglingMember, setIsTogglingMember] = useState(false);

  const passwordFormRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(passwordFormRef);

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

  const executeToggleActive = async (member: AgencyUser, nextState: boolean) => {
    setIsTogglingMember(true);
    try {
      const res = await updateAgencyUserStatus(member.id, nextState);
      setStaffList((prev) => prev.map((u) => (u.id === member.id ? res.user : u)));
      toast.success(
        nextState
          ? `Reactivated ${member.fullName}`
          : `Deactivated ${member.fullName} · Active sessions revoked`,
      );
      setMemberToDeactivate(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update staff status");
    } finally {
      setIsTogglingMember(false);
    }
  };

  const handleToggleActive = (member: AgencyUser) => {
    if (member.isActive) {
      setMemberToDeactivate(member);
      return;
    }
    void executeToggleActive(member, true);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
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
        <section className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ecfdf5] text-[#059669]">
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
        <section className="surface-card rounded-2xl p-4 sm:p-5">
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
              className="pressable btn-primary-hover inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
            >
              <UserPlus className="h-4 w-4" />
              Add Staff
            </button>
          </div>

          {isLoadingStaff ? (
            <StaffListSkeleton />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {staffList.map((member) => {
                const isSelf = member.id === user?.id;
                return (
                  <li key={member.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <HumanAvatar seed={member.id} name={member.fullName} size="md" />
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
                    </div>

                    {!isSelf ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(member)}
                        className={`pressable min-h-10 shrink-0 rounded-lg border px-3 text-xs font-semibold ${
                          member.isActive
                            ? "btn-danger-hover border-red-200 bg-[#fef2f2] text-[#dc2626]"
                            : "btn-primary-hover border-emerald-200 bg-[#ecfdf5] text-[#059669] hover:text-white"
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
      <section className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-3">
          <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" />
          <h2 className="heading-tight text-sm font-bold text-[var(--text-primary)]">
            Change Password (Strong Argon2id)
          </h2>
        </div>

        <form ref={passwordFormRef} onSubmit={handleChangePassword} className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="field-group">
              <label htmlFor="cur-pass" className="block text-xs font-semibold text-[var(--text-primary)]">
                Current Password
              </label>
              <input
                id="cur-pass"
                name="currentPassword"
                type="password"
                required
                autoComplete="current-password"
                data-error="cur-pass-error"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
              <p id="cur-pass-error" className="field-error-msg">
                Enter your current password.
              </p>
            </div>
            <div className="field-group">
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
                data-error="new-pass-error"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
              <p id="new-pass-error" className="field-error-msg">
                Password must be at least 10 characters long.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="pressable btn-primary-hover inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60"
            >
              {isUpdatingPassword ? (
                <PremiumSpinner className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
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
        <>
          <AddStaffDialog
            isOpen={addStaffOpen}
            onClose={() => setAddStaffOpen(false)}
            onCreated={(created) => setStaffList((prev) => [...prev, created])}
          />
          <ConfirmDialog
            isOpen={Boolean(memberToDeactivate)}
            onClose={() => setMemberToDeactivate(null)}
            onConfirm={() => {
              if (memberToDeactivate) {
                void executeToggleActive(memberToDeactivate, false);
              }
            }}
            title="Deactivate Staff Account"
            message={
              memberToDeactivate
                ? `Deactivate ${memberToDeactivate.fullName}? All their active sessions will be revoked immediately.`
                : ""
            }
            confirmLabel="Deactivate Staff"
            isDestructive
            isLoading={isTogglingMember}
          />
        </>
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
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add staff member");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Add Staff Member">
      <form ref={formRef} onSubmit={handleSubmit} className="space-y-3 p-4 sm:p-5">
        <div className="field-group">
          <label htmlFor="st-name" className="block text-xs font-semibold text-[var(--text-primary)]">
            Full Name <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="st-name"
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={120}
            data-error="st-name-error"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
          <p id="st-name-error" className="field-error-msg">
            Enter a name (2–120 characters).
          </p>
        </div>
        <div className="field-group">
          <label htmlFor="st-email" className="block text-xs font-semibold text-[var(--text-primary)]">
            Email Address <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="st-email"
            name="email"
            type="email"
            required
            spellCheck={false}
            data-error="st-email-error"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
          <p id="st-email-error" className="field-error-msg">
            Enter a valid email address.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="field-group">
            <label htmlFor="st-mobile" className="block text-xs font-semibold text-[var(--text-primary)]">
              Indian Mobile (optional)
            </label>
            <input
              id="st-mobile"
              name="mobileNumber"
              {...INDIAN_MOBILE_INPUT_PROPS}
              data-error="st-mobile-error"
              placeholder="9876543210"
              className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <p id="st-mobile-error" className="field-error-msg">
              Enter a valid 10-digit Indian mobile number (or leave blank).
            </p>
          </div>
          <div>
            <label htmlFor="st-role" className="block text-xs font-semibold text-[var(--text-primary)]">
              Role
            </label>
            <SelectField
              id="st-role"
              name="role"
              ariaLabel="Role"
              defaultValue="STAFF"
              options={[
                { value: "STAFF", label: "STAFF (No Deletes / No Staff Mgmt)" },
                { value: "OWNER", label: "OWNER (Full Access)" },
              ]}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
            />
          </div>
        </div>
        <div className="field-group">
          <label htmlFor="st-pass" className="block text-xs font-semibold text-[var(--text-primary)]">
            Temporary Password (min 10 chars) <span className="text-red-600" aria-hidden="true">*</span>
          </label>
          <input
            id="st-pass"
            name="password"
            type="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            data-error="st-pass-error"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          />
          <p id="st-pass-error" className="field-error-msg">
            Password must be at least 10 characters long.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSaving ? <PremiumSpinner className="h-4 w-4" /> : null}
          Create Staff Account
        </button>
      </form>
    </ModalDialog>
  );
}
