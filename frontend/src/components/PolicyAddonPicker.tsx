"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Plus, Sparkles, X } from "lucide-react";
import {
  addCustomAddons,
  buildVisibleAddonChips,
  hasAddonCaseInsensitive,
  MAX_POLICY_ADDON_LENGTH,
  MAX_POLICY_ADDONS,
  toggleAddonCaseInsensitive,
} from "@/lib/motorAddons";
import type { FuelType, PolicyType, VehicleCategory } from "@/lib/patrakoshApi";

interface PolicyAddonPickerProps {
  selectedAddons: string[];
  onChange: (next: string[]) => void;
  policyType: PolicyType;
  vehicleCategory?: VehicleCategory | null;
  fuelType?: FuelType | null;
  insurerName?: string;
  insurerAddons?: string[];
  agencyAddons?: string[];
  compact?: boolean;
}

export function PolicyAddonPicker({
  selectedAddons,
  onChange,
  policyType,
  vehicleCategory,
  fuelType,
  insurerName = "",
  insurerAddons = [],
  agencyAddons = [],
  compact = false,
}: PolicyAddonPickerProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { presetChips, insurerSavedChips, customSelectedChips, autocompletePool } = useMemo(
    () =>
      buildVisibleAddonChips({
        policyType,
        vehicleCategory,
        fuelType,
        selectedAddons,
        insurerAddons,
        agencyAddons,
      }),
    [policyType, vehicleCategory, fuelType, selectedAddons, insurerAddons, agencyAddons],
  );

  const filteredSuggestions = useMemo(() => {
    const q = draft.trim().toLowerCase();
    return autocompletePool
      .filter((tag) => !hasAddonCaseInsensitive(selectedAddons, tag))
      .filter((tag) => (q ? tag.toLowerCase().includes(q) : true))
      .slice(0, 7);
  }, [autocompletePool, selectedAddons, draft]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isMenuOpen]);

  const handleToggle = (tag: string) => {
    const res = toggleAddonCaseInsensitive(selectedAddons, tag);
    if (res.limitReached) {
      setFeedback(`Maximum ${MAX_POLICY_ADDONS} add-ons reached.`);
      return;
    }
    setFeedback(null);
    onChange(res.next);
  };

  const handleCommitDraft = (overrideText?: string) => {
    const raw = (overrideText ?? draft).trim();
    if (!raw) return;

    const res = addCustomAddons(selectedAddons, raw, autocompletePool);
    if (res.tooLong.length > 0) {
      setFeedback(`Add-on names can be at most ${MAX_POLICY_ADDON_LENGTH} characters.`);
    } else if (res.limitReached) {
      setFeedback(`Maximum ${MAX_POLICY_ADDONS} add-ons reached.`);
    } else if (res.added.length === 0 && res.duplicates.length > 0) {
      setFeedback(`"${res.duplicates[0]}" is already selected.`);
    } else {
      setFeedback(null);
    }

    if (res.added.length > 0) {
      onChange(res.next);
      setDraft("");
      setIsMenuOpen(false);
    }
  };

  const trimmedInsurer = insurerName.trim();
  const atLimit = selectedAddons.length >= MAX_POLICY_ADDONS;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          {policyType === "TP_ONLY" ? "Third-party add-ons / endorsements" : "Add-ons & endorsements"}
        </label>
        <span className="tabular-figures text-[11px] font-medium text-[var(--text-secondary)]">
          {selectedAddons.length > 0
            ? `${selectedAddons.length} / ${MAX_POLICY_ADDONS} selected`
            : "Optional · pick or type custom"}
        </span>
      </div>

      {/* Curated context-aware preset chips */}
      <div className="flex flex-wrap gap-1.5">
        {presetChips.map((tag) => {
          const active = hasAddonCaseInsensitive(selectedAddons, tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={active}
              onClick={() => handleToggle(tag)}
              className={`pressable inline-flex ${compact ? "min-h-8 px-2.5 text-[11px]" : "min-h-9 px-3 text-xs"} items-center gap-1.5 rounded-full border font-semibold ${
                active
                  ? "border-emerald-200 bg-[#ecfdf5] text-[#047857]"
                  : "btn-secondary-hover border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]"
              }`}
            >
              {active ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} /> : null}
              <span>{tag}</span>
            </button>
          );
        })}

        {/* Custom / copied selected chips so non-preset add-ons are always visible & removable */}
        {customSelectedChips.map((tag) => (
          <button
            key={tag}
            type="button"
            aria-pressed="true"
            title={`Remove ${tag}`}
            onClick={() => handleToggle(tag)}
            className={`pressable inline-flex ${compact ? "min-h-8 px-2.5 text-[11px]" : "min-h-9 px-3 text-xs"} items-center gap-1.5 rounded-full border border-emerald-300 bg-[#ecfdf5] font-semibold text-[#047857] hover:border-red-200 hover:bg-[#fef2f2] hover:text-[#dc2626]`}
          >
            <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
            <span className="max-w-[220px] truncate">{tag}</span>
            <X className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          </button>
        ))}
      </div>

      {/* Auto-learned insurer-specific add-ons (appears only when this insurer has saved custom tags) */}
      {insurerSavedChips.length > 0 ? (
        <div className="rounded-xl border border-emerald-100 bg-[#f7fdf9] px-2.5 py-2">
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Previously used with {trimmedInsurer || "this insurer"}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {insurerSavedChips.map((tag) => {
              const active = hasAddonCaseInsensitive(selectedAddons, tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleToggle(tag)}
                  className={`pressable inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold ${
                    active
                      ? "border-emerald-300 bg-[#ecfdf5] text-[#047857]"
                      : "btn-secondary-hover border-emerald-200/80 bg-white text-[var(--text-primary)]"
                  }`}
                >
                  {active ? (
                    <Check className="h-3 w-3 shrink-0" strokeWidth={2.4} />
                  ) : (
                    <Plus className="h-3 w-3 shrink-0 text-[#059669]" strokeWidth={2.2} />
                  )}
                  <span className="max-w-[220px] truncate">{tag}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Inline custom insurer-specific add-on input + autocomplete */}
      <div ref={containerRef} className="relative">
        <div className="flex items-stretch gap-2">
          <input
            id={inputId}
            type="text"
            value={draft}
            disabled={atLimit}
            maxLength={MAX_POLICY_ADDON_LENGTH}
            onFocus={() => setIsMenuOpen(true)}
            onChange={(e) => {
              setDraft(e.target.value);
              setFeedback(null);
              setIsMenuOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleCommitDraft();
              } else if (e.key === "Escape") {
                setIsMenuOpen(false);
              }
            }}
            placeholder={
              atLimit
                ? `Limit of ${MAX_POLICY_ADDONS} add-ons reached`
                : "Type any company-specific add-on (e.g. Tyre Secure, EMI Protector)…"
            }
            className="min-h-10 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-zinc-400 disabled:bg-slate-50"
          />
          <button
            type="button"
            disabled={atLimit || !draft.trim()}
            onClick={() => handleCommitDraft()}
            className="pressable btn-secondary-hover inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-white px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--brand-primary)]" strokeWidth={2.4} />
            Add
          </button>
        </div>

        {/* Autocomplete suggestions popover */}
        {isMenuOpen && !atLimit && (draft.trim().length > 0 || filteredSuggestions.length > 0) ? (
          <div className="mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-white p-1 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
            {draft.trim().length > 0 &&
            !hasAddonCaseInsensitive(autocompletePool, draft) &&
            !hasAddonCaseInsensitive(selectedAddons, draft) ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCommitDraft(draft)}
                className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#047857] hover:bg-[#ecfdf5]"
              >
                <span className="truncate">Add custom &ldquo;{draft.trim()}&rdquo;</span>
                <span className="shrink-0 text-[10px] font-medium text-emerald-700">Enter ↵</span>
              </button>
            ) : null}

            {filteredSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleCommitDraft(suggestion)}
                className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-slate-100"
              >
                <span className="truncate">{suggestion}</span>
                <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {feedback ? (
        <p role="status" className="text-[11px] font-medium text-amber-700">
          {feedback}
        </p>
      ) : (
        <p className="text-[11px] text-[var(--text-secondary)]">
          Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-mono text-[10px]">Enter</kbd> or separate with commas. Saved company add-ons auto-suggest next time.
        </p>
      )}
    </div>
  );
}
