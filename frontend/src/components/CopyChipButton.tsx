"use client";

import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

interface CopyChipButtonProps {
  label: string;
  copyLabel: string;
  value: string;
}

const COPIED_HOLD_MS = 1600;

/**
 * Zero-layout-shift copy chip with a blurred scale crossfade + SVG checkmark line-draw
 * animation right at the point of gaze.
 */
export function CopyChipButton({ label, copyLabel, value }: CopyChipButtonProps) {
  const [copied, setCopied] = useState(false);
  const [copyRun, setCopyRun] = useState(0);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const triggerCopiedFeedback = () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    setCopied(true);
    setCopyRun((n) => n + 1);
    resetTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      resetTimerRef.current = null;
    }, COPIED_HOLD_MS);
  };

  const handleCopy = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      toast.info(`${copyLabel}: ${value}`);
      return;
    }

    void navigator.clipboard.writeText(value).then(
      () => {
        triggerCopiedFeedback();
        toast.success(`Copied ${copyLabel}: ${value}`, { duration: 1800 });
      },
      () => {
        toast.error(`Could not copy ${copyLabel}`);
      },
    );
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      data-copied={copied ? "true" : "false"}
      aria-label={copied ? `Copied ${copyLabel}` : `Copy ${copyLabel}: ${value}`}
      title={copied ? `Copied ${copyLabel}` : `Click to copy ${copyLabel}`}
      className="pressable copy-chip-hover pk-copy-chip inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1 text-[11px] text-slate-700"
    >
      <span
        className={`shrink-0 font-medium transition-colors duration-150 ${
          copied ? "text-[#047857]" : "text-slate-500"
        }`}
      >
        {label}
      </span>
      <span className="truncate font-mono font-semibold text-[var(--text-primary)]">{value}</span>
      <span className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
        <span className="pk-copy-icon" data-visible={copied ? "false" : "true"}>
          <Copy className="h-3 w-3 opacity-65" />
        </span>
        <span className="pk-copy-icon text-[#059669]" data-visible={copied ? "true" : "false"}>
          <svg
            key={copyRun}
            viewBox="0 0 16 16"
            fill="none"
            className="h-3.5 w-3.5"
          >
            <path
              d="M3.25 8.5L6.5 11.75L12.75 4.5"
              pathLength={1}
              stroke="currentColor"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pk-copy-check-path"
            />
          </svg>
        </span>
      </span>
    </button>
  );
}
