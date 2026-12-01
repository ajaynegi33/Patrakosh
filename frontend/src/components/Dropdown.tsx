"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

interface AnchoredMenuLayout {
  style: CSSProperties;
  portalTarget: HTMLElement;
  placement: "bottom" | "top";
}

function useAnchoredPopover(
  isOpen: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  menuRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  options?: { menuMinWidth?: number; maxHeight?: number },
): AnchoredMenuLayout | null {
  const [layout, setLayout] = useState<AnchoredMenuLayout | null>(null);
  const maxHeight = options?.maxHeight ?? 256;
  const menuMinWidth = options?.menuMinWidth ?? 0;

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === "undefined") return;

    const rect = anchor.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const gap = 6;
    const margin = 8;

    const spaceBelow = viewportH - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const placement: "bottom" | "top" =
      spaceBelow < 180 && spaceAbove > spaceBelow ? "top" : "bottom";

    const availableHeight = Math.max(120, Math.min(maxHeight, placement === "bottom" ? spaceBelow : spaceAbove));
    const width = Math.min(Math.max(rect.width, menuMinWidth), viewportW - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));

    // Portal inside nearest <dialog> so dropdown stays in the browser Top Layer above modal backdrops.
    const portalTarget = (anchor.closest("dialog") as HTMLElement | null) ?? document.body;

    const style: CSSProperties =
      placement === "bottom"
        ? {
            position: "fixed",
            top: Math.round(rect.bottom + gap),
            left: Math.round(left),
            width: Math.round(width),
            maxHeight: Math.round(availableHeight),
            zIndex: 60,
          }
        : {
            position: "fixed",
            bottom: Math.round(viewportH - rect.top + gap),
            left: Math.round(left),
            width: Math.round(width),
            maxHeight: Math.round(availableHeight),
            zIndex: 60,
          };

    setLayout({ style, portalTarget, placement });
  }, [anchorRef, maxHeight, menuMinWidth]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setLayout(null);
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleReposition = () => updatePosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (anchorRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Intercept before <dialog> cancel so Escape closes only the dropdown first.
        event.preventDefault();
        event.stopPropagation();
        onClose();
        const focusTarget =
          (anchorRef.current?.querySelector("input") as HTMLElement | null) ?? anchorRef.current;
        focusTarget?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [anchorRef, isOpen, menuRef, onClose, updatePosition]);

  return layout;
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: ReadonlyArray<SelectOption>;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  menuMinWidth?: number;
  disabled?: boolean;
}

export function SelectField({
  id,
  name,
  value,
  defaultValue,
  onChange,
  options,
  ariaLabel,
  placeholder = "Select…",
  className = "",
  menuMinWidth,
  disabled = false,
}: SelectFieldProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeaheadRef = useRef<{ query: string; timer: number | null }>({ query: "", timer: null });

  const isControlled = value !== undefined;
  const fallbackInitial = defaultValue ?? options[0]?.value ?? "";
  const [internalValue, setInternalValue] = useState(fallbackInitial);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const currentValue = isControlled ? value : internalValue;
  const selectedIndex = options.findIndex((opt) => opt.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    if (!isControlled) {
      setInternalValue(defaultValue ?? options[0]?.value ?? "");
    }
  }, [defaultValue, isControlled, options]);

  // Keep uncontrolled <SelectField /> in sync when parent calls form.reset().
  useEffect(() => {
    if (isControlled) return;
    const form = triggerRef.current?.closest("form");
    if (!form) return;
    const handleReset = () => {
      setInternalValue(defaultValue ?? options[0]?.value ?? "");
    };
    form.addEventListener("reset", handleReset);
    return () => form.removeEventListener("reset", handleReset);
  }, [defaultValue, isControlled, options]);

  const closeMenu = useCallback(() => setIsOpen(false), []);
  const layout = useAnchoredPopover(isOpen, triggerRef, menuRef, closeMenu, { menuMinWidth });

  useEffect(() => {
    if (!isOpen) return;
    const nextIdx = selectedIndex >= 0 ? selectedIndex : 0;
    setHighlightedIndex(nextIdx);
  }, [isOpen, selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, isOpen]);

  const selectOption = (opt: SelectOption) => {
    if (!isControlled) {
      setInternalValue(opt.value);
    }
    onChange?.(opt.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex((i) => Math.min(i + 1, Math.max(0, options.length - 1)));
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex((i) => Math.max(0, i - 1));
      }
      return;
    }

    if (event.key === "Home" && isOpen) {
      event.preventDefault();
      setHighlightedIndex(0);
      return;
    }

    if (event.key === "End" && isOpen) {
      event.preventDefault();
      setHighlightedIndex(Math.max(0, options.length - 1));
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (options[highlightedIndex]) {
        selectOption(options[highlightedIndex]);
      }
      return;
    }

    if (event.key === "Tab" && isOpen) {
      setIsOpen(false);
      return;
    }

    // Single-character type-ahead for fast keyboard selection
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (typeaheadRef.current.timer) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
      typeaheadRef.current.query += event.key.toLowerCase();
      const q = typeaheadRef.current.query;
      const matchIdx = options.findIndex((o) => o.label.toLowerCase().startsWith(q));
      if (matchIdx >= 0) {
        if (isOpen) {
          setHighlightedIndex(matchIdx);
        } else {
          selectOption(options[matchIdx]);
        }
      }
      typeaheadRef.current.timer = window.setTimeout(() => {
        typeaheadRef.current.query = "";
      }, 450);
    }
  };

  return (
    <>
      {name ? <input type="hidden" name={name} value={currentValue} /> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-2 text-left text-base sm:text-sm outline-none transition-[border-color] duration-150 focus:border-[#a1a1aa] focus-visible:border-[#a1a1aa] disabled:opacity-60 ${className}`}
      >
        <span className={`min-w-0 truncate ${selectedOption ? "" : "text-[#9ca3af]"}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-150 ease-[var(--ease-out)] ${
            isOpen ? "rotate-180 text-zinc-700" : ""
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {isOpen && layout
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              style={layout.style}
              className="pk-dropdown-pop overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.10)]"
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => selectOption(opt)}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-100 ${
                      isSelected
                        ? "bg-[#ecfdf5] font-semibold text-[#047857]"
                        : isHighlighted
                          ? "bg-zinc-100 text-[var(--text-primary)]"
                          : "text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="min-w-0 truncate">{opt.label}</span>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-[#059669]" strokeWidth={2.25} aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>,
            layout.portalTarget,
          )
        : null}
    </>
  );
}

interface ComboboxInputProps {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<string>;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  dataError?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}

export function ComboboxInput({
  id,
  name,
  value,
  onChange,
  options,
  placeholder,
  required,
  maxLength,
  dataError,
  inputRef,
  className = "",
}: ComboboxInputProps) {
  const listboxId = useId();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const assignInputRef = (node: HTMLInputElement | null) => {
    localInputRef.current = node;
    if (inputRef) {
      inputRef.current = node;
    }
  };

  const trimmed = value.trim().toLowerCase();
  const exactMatch = options.some((opt) => opt.toLowerCase() === trimmed);

  // Show full list on initial focus/chevron click when empty or already an exact match,
  // and filter live as soon as the user starts typing.
  const filteredOptions =
    !isFiltering || trimmed === "" || exactMatch
      ? options
      : options.filter((opt) => opt.toLowerCase().includes(trimmed));

  const closeMenu = useCallback(() => {
    setIsOpen(false);
    setIsFiltering(false);
  }, []);

  const layout = useAnchoredPopover(isOpen, wrapperRef, menuRef, closeMenu);

  useEffect(() => {
    if (!isOpen) return;
    const matchedIdx = filteredOptions.findIndex((o) => o.toLowerCase() === trimmed);
    setHighlightedIndex(matchedIdx >= 0 ? matchedIdx : 0);
  }, [filteredOptions, isOpen, trimmed]);

  useEffect(() => {
    if (!isOpen) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, isOpen]);

  const chooseOption = (opt: string) => {
    onChange(opt);
    setIsOpen(false);
    setIsFiltering(false);
    localInputRef.current?.focus();
  };

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={assignInputRef}
        id={id}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        autoComplete="off"
        required={required}
        maxLength={maxLength}
        value={value}
        data-error={dataError}
        placeholder={placeholder}
        onFocus={() => {
          setIsOpen(true);
          setIsFiltering(false);
        }}
        onClick={() => setIsOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
          setIsFiltering(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!isOpen) {
              setIsOpen(true);
            } else {
              setHighlightedIndex((i) => Math.min(i + 1, Math.max(0, filteredOptions.length - 1)));
            }
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (!isOpen) {
              setIsOpen(true);
            } else {
              setHighlightedIndex((i) => Math.max(0, i - 1));
            }
          } else if (e.key === "Enter" && isOpen && filteredOptions[highlightedIndex]) {
            e.preventDefault();
            chooseOption(filteredOptions[highlightedIndex]);
          } else if (e.key === "Tab") {
            closeMenu();
          }
        }}
        className={`w-full pr-10 ${className}`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={isOpen ? "Close options" : "Show options"}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setIsOpen((prev) => {
            const next = !prev;
            if (next) {
              setIsFiltering(false);
              localInputRef.current?.focus();
            }
            return next;
          });
        }}
        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700"
      >
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-150 ease-[var(--ease-out)] ${
            isOpen ? "rotate-180 text-zinc-700" : ""
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {isOpen && layout
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              style={layout.style}
              className="pk-dropdown-pop overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.10)]"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                  Using custom insurer:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">{value.trim()}</span>
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.toLowerCase() === trimmed;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={opt}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => chooseOption(opt)}
                      className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-100 ${
                        isSelected
                          ? "bg-[#ecfdf5] font-semibold text-[#047857]"
                          : isHighlighted
                            ? "bg-zinc-100 text-[var(--text-primary)]"
                            : "text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="min-w-0 truncate">{opt}</span>
                      {isSelected ? (
                        <Check className="h-4 w-4 shrink-0 text-[#059669]" strokeWidth={2.25} aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>,
            layout.portalTarget,
          )
        : null}
    </div>
  );
}
