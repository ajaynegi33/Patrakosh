"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalCount: number;
  isLoading?: boolean;
  itemLabel?: [singular: string, plural: string];
  onPageChange: (nextPage: number) => void;
}

export function PaginationBar({
  page,
  pageSize,
  totalCount,
  isLoading = false,
  itemLabel = ["item", "items"],
  onPageChange,
}: PaginationBarProps) {
  if (totalCount <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalCount, safePage * pageSize);
  const fmt = new Intl.NumberFormat("en-IN");

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-xs"
    >
      <p className="tabular-figures text-[var(--text-secondary)]">
        Showing <strong className="font-semibold text-[var(--text-primary)]">{fmt.format(start)}–{fmt.format(end)}</strong>{" "}
        of <strong className="font-semibold text-[var(--text-primary)]">{fmt.format(totalCount)}</strong>{" "}
        {totalCount === 1 ? itemLabel[0] : itemLabel[1]}
      </p>

      {totalPages > 1 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isLoading || safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
            className="pressable btn-secondary-hover inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 font-semibold text-[var(--text-primary)] disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Prev
          </button>

          <span className="tabular-figures px-1.5 font-medium text-[var(--text-secondary)]">
            Page <strong className="text-[var(--text-primary)]">{fmt.format(safePage)}</strong> /{" "}
            {fmt.format(totalPages)}
          </span>

          <button
            type="button"
            disabled={isLoading || safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
            className="pressable btn-secondary-hover inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 font-semibold text-[var(--text-primary)] disabled:opacity-45"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </nav>
  );
}
