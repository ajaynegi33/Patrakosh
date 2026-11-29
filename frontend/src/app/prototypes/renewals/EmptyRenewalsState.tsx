import type { ReactNode } from "react";

interface EmptyRenewalsStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyRenewalsState({
  title = "All renewals caught up",
  description = "No motor policies match this expiry window right now. You are completely on top of upcoming renewals.",
  action,
}: EmptyRenewalsStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white px-4 py-10 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/illustrations/empty-caught-up.svg"
        alt="All motor insurance renewals caught up"
        width={120}
        height={120}
        className="h-28 w-28 shrink-0 object-contain"
      />
      <h3 className="heading-tight mt-3 text-base font-semibold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="prose-cap mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
