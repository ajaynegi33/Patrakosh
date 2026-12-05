"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CarFront, FileText, Search, X } from "lucide-react";
import { HumanAvatar } from "@/components/HumanAvatar";
import { PremiumSpinner } from "@/components/LoadingPrimitives";
import { searchOmnibox, type OmniboxMatch } from "@/lib/patrakoshApi";

interface OmniboxSearchDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function OmniboxSearchDialog({ isOpen, onClose }: OmniboxSearchDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();

  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<OmniboxMatch[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      inputRef.current?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      setQuery("");
      setMatches([]);
      setSelectedIndex(0);
      onClose();
    };
    dialog.addEventListener("close", handleClose);

    const needsFallback = !("closedBy" in HTMLDialogElement.prototype);
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };
    if (needsFallback) {
      dialog.addEventListener("click", handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      if (needsFallback) {
        dialog.removeEventListener("click", handleBackdropClick);
      }
    };
  }, [onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMatches([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      searchOmnibox(trimmed, controller.signal)
        .then((res) => {
          setMatches(res.matches);
          setSelectedIndex(0);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setMatches([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const navigateToMatch = (match: OmniboxMatch) => {
    dialogRef.current?.close();
    router.push(`/clients/view?id=${encodeURIComponent(match.clientId)}`);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      className="patrakosh-dialog"
      style={{ transition: "none" }}
    >
      <h2 id={titleId} className="sr-only">
        Quick search vehicles, clients, and policies
      </h2>
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5">
        {isSearching ? (
          <PremiumSpinner className="h-4 w-4 text-[#059669]" />
        ) : (
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          type="search"
          data-bare-input="true"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((i) => Math.min(i + 1, Math.max(0, matches.length - 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && matches[selectedIndex]) {
              e.preventDefault();
              navigateToMatch(matches[selectedIndex]);
            }
          }}
          placeholder="Search RC number, mobile, client, policy…"
          aria-label="Search RC number, mobile, client, or policy"
          className="min-h-10 min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close search"
          className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="max-h-80 overflow-y-auto p-2">
        {query.trim().length < 2 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            Type an RC prefix (<span className="font-mono font-semibold">DL10</span>), mobile
            digits, client name, or policy number (3+ chars for partial match).
          </p>
        ) : matches.length === 0 && !isSearching ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            No matching vehicles, clients, or policies found.
          </p>
        ) : (
          <ul role="listbox" className="space-y-1">
            {matches.map((match, idx) => {
              const Icon = match.entityType === "VEHICLE" ? CarFront : FileText;
              const highlighted = idx === selectedIndex;
              return (
                <li key={`${match.entityType}-${match.entityId}`} role="option" aria-selected={highlighted}>
                  <button
                    type="button"
                    onClick={() => navigateToMatch(match)}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left ${
                      highlighted ? "bg-[#ecfdf5] text-[#047857]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {match.entityType === "CLIENT" ? (
                      <HumanAvatar seed={match.entityId} name={match.title} size="xs" />
                    ) : (
                      <Icon
                        className={`h-4 w-4 shrink-0 ${highlighted ? "text-[#059669]" : "text-stone-400"}`}
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{match.title}</p>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {match.subtitle}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {match.entityType}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
}
