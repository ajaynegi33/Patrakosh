"use client";

import { PatrakoshLogo } from "./PatrakoshLogo";

interface ShimmerBoxProps {
  className?: string;
}

/**
 * GPU-composited shimmer block matching Patrakosh's neutral surface language.
 */
export function ShimmerBox({ className = "" }: ShimmerBoxProps) {
  return <div aria-hidden="true" className={`pk-shimmer rounded-lg ${className}`} />;
}

interface PremiumSpinnerProps {
  className?: string;
}

/**
 * Precision translucent-track SVG arc spinner for compact inline button & search states.
 */
export function PremiumSpinner({ className = "h-4 w-4" }: PremiumSpinnerProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 animate-spin ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.5"
        opacity="0.22"
      />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Branded workspace boot canvas with smooth emerald indeterminate beam.
 */
export function WorkspaceBootScreen() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Opening Patrakosh workspace"
      className="flex min-h-[100dvh] items-center justify-center bg-[var(--surface-canvas)] px-4"
    >
      <div className="flex flex-col items-center gap-4">
        <PatrakoshLogo size="lg" showTagline />
        <div className="pk-progress-track h-1 w-32 rounded-full">
          <div className="pk-progress-beam" />
        </div>
        <span className="sr-only">Opening Patrakosh workspace…</span>
      </div>
    </div>
  );
}

/**
 * Zero-CLS Split Desk skeleton matching Renewals queue + desktop sticky inspector.
 */
export function RenewalsDeskSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading renewals queue"
      className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,430px)] lg:items-start"
    >
      <span className="sr-only">Loading renewals queue…</span>

      <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="flex items-start justify-between gap-3 p-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <ShimmerBox className="h-5 w-28 rounded-md" />
                <ShimmerBox className="h-5 w-20 rounded-full" />
                <ShimmerBox className="h-4 w-20" />
              </div>
              <ShimmerBox className="h-4 w-44 max-w-[75%]" />
              <ShimmerBox className="h-3.5 w-56 max-w-[90%]" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <ShimmerBox className="h-4 w-16" />
              <ShimmerBox className="h-3.5 w-14" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Sticky Inspector Skeleton */}
      <div className="surface-card hidden space-y-4 rounded-2xl p-4 lg:block">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <ShimmerBox className="h-5 w-28 rounded-md" />
              <ShimmerBox className="h-5 w-20 rounded-md" />
            </div>
            <div className="flex items-center gap-2.5 pt-0.5">
              <ShimmerBox className="h-8 w-8 rounded-full" />
              <ShimmerBox className="h-4 w-36" />
            </div>
            <ShimmerBox className="h-3.5 w-44" />
          </div>
          <ShimmerBox className="h-10 w-24 rounded-lg" />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <ShimmerBox className="h-16 rounded-xl" />
          <ShimmerBox className="h-16 rounded-xl" />
        </div>

        <ShimmerBox className="h-32 rounded-xl" />
        <ShimmerBox className="h-16 rounded-xl" />
        <ShimmerBox className="h-11 w-full rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Avatar-equipped client directory skeleton matching ClientsPage rows.
 */
export function ClientsListSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading clients"
      className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl"
    >
      <span className="sr-only">Loading clients…</span>
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <ShimmerBox className="mt-0.5 h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <ShimmerBox className="h-4 w-36 max-w-[65%]" />
                <ShimmerBox className="h-5 w-24 rounded-full" />
              </div>
              <div className="flex items-center gap-2">
                <ShimmerBox className="h-3.5 w-28" />
                <ShimmerBox className="h-3.5 w-16" />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <ShimmerBox className="h-7 w-36 rounded-lg" />
                <ShimmerBox className="h-7 w-32 rounded-lg" />
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0">
            <div className="space-y-1.5 sm:text-right">
              <ShimmerBox className="h-4 w-20 sm:ml-auto" />
              <ShimmerBox className="h-3 w-24 sm:ml-auto" />
            </div>
            <div className="flex items-center gap-1.5">
              <ShimmerBox className="h-10 w-10 rounded-xl" />
              <ShimmerBox className="h-10 w-10 rounded-xl" />
              <ShimmerBox className="h-10 w-20 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Full Client 360° profile + vehicles + document vault skeleton.
 */
export function ClientDetailSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading client profile"
      className="space-y-4"
    >
      <span className="sr-only">Loading client profile…</span>
      <ShimmerBox className="h-4 w-24" />

      {/* Header card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShimmerBox className="h-12 w-12 shrink-0 rounded-full" />
            <div className="space-y-2">
              <ShimmerBox className="h-5 w-44" />
              <div className="flex items-center gap-2">
                <ShimmerBox className="h-3.5 w-28" />
                <ShimmerBox className="h-3.5 w-16" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <ShimmerBox className="h-10 w-16 rounded-lg" />
            <ShimmerBox className="h-10 w-16 rounded-lg" />
            <ShimmerBox className="h-10 w-24 rounded-lg" />
          </div>
        </div>
      </div>

      {/* Vehicles section */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <ShimmerBox className="h-4 w-28" />
          <ShimmerBox className="h-10 w-28 rounded-xl" />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5"
            >
              <div className="flex items-center justify-between">
                <ShimmerBox className="h-6 w-32 rounded-md" />
                <ShimmerBox className="h-5 w-24 rounded-md" />
              </div>
              <ShimmerBox className="h-4 w-44" />
              <ShimmerBox className="h-14 w-full rounded-lg" />
              <div className="flex gap-1.5">
                <ShimmerBox className="h-10 flex-1 rounded-xl" />
                <ShimmerBox className="h-10 w-20 rounded-lg" />
                <ShimmerBox className="h-10 w-16 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Document vault section */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <ShimmerBox className="h-4 w-48" />
        <div className="mt-3">
          <DocumentListSkeleton />
        </div>
      </div>
    </div>
  );
}

/**
 * Staff accounts list skeleton matching /staff rows.
 */
export function StaffListSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading staff accounts"
      className="divide-y divide-[var(--border-subtle)]"
    >
      <span className="sr-only">Loading staff accounts…</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <ShimmerBox className="h-10 w-10 shrink-0 rounded-full" />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <ShimmerBox className="h-4 w-32" />
                <ShimmerBox className="h-4 w-14 rounded-full" />
              </div>
              <ShimmerBox className="h-3.5 w-44" />
            </div>
          </div>
          <ShimmerBox className="h-9 w-24 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

/**
 * Document Vault rows skeleton.
 */
export function DocumentListSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading documents"
      className="divide-y divide-[var(--border-subtle)]"
    >
      <span className="sr-only">Loading documents…</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-2 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShimmerBox className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="space-y-1.5">
              <ShimmerBox className="h-3.5 w-20 rounded" />
              <ShimmerBox className="h-3.5 w-40" />
              <ShimmerBox className="h-3 w-24" />
            </div>
          </div>
          <div className="flex items-center gap-1">
            <ShimmerBox className="h-10 w-10 rounded-lg" />
            <ShimmerBox className="h-10 w-10 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Policy history modal cards skeleton.
 */
export function PolicyHistorySkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading policy history"
      className="space-y-2.5"
    >
      <span className="sr-only">Loading policy history…</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-white p-3"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <ShimmerBox className="h-4 w-28" />
              <ShimmerBox className="h-4 w-16" />
            </div>
            <ShimmerBox className="h-3.5 w-48" />
            <ShimmerBox className="h-3 w-36" />
          </div>
          <div className="flex items-center gap-1.5">
            <ShimmerBox className="h-5 w-16" />
            <ShimmerBox className="h-9 w-16 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Calm auth card skeleton while checking setup-status on /login.
 */
export function LoginFormSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Checking Patrakosh connection"
      className="mt-5 space-y-4"
    >
      <span className="sr-only">Connecting to Patrakosh API…</span>
      <div className="pk-progress-track h-1 w-full rounded-full">
        <div className="pk-progress-beam" />
      </div>
      <div className="space-y-1.5 pt-1">
        <ShimmerBox className="h-5 w-44" />
        <ShimmerBox className="h-3.5 w-64 max-w-full" />
      </div>
      <div className="space-y-1.5">
        <ShimmerBox className="h-3.5 w-24" />
        <ShimmerBox className="h-11 w-full rounded-xl" />
      </div>
      <div className="space-y-1.5">
        <ShimmerBox className="h-3.5 w-20" />
        <ShimmerBox className="h-11 w-full rounded-xl" />
      </div>
      <ShimmerBox className="h-11 w-full rounded-xl" />
    </div>
  );
}
