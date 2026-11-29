"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import "./picker.css";

interface PrototypePickerProps {
  variantNames: readonly string[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onReplay: () => void;
  position?: "bottom" | "top";
}

export function PrototypePicker({
  variantNames,
  activeIndex,
  onSelect,
  onReplay,
  position = "bottom",
}: PrototypePickerProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const highlightRef = useRef<HTMLSpanElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useLayoutEffect(() => {
    const activeButton = itemRefs.current[activeIndex];
    const highlight = highlightRef.current;
    if (!activeButton || !highlight) return;

    highlight.style.width = `${activeButton.offsetWidth}px`;
    highlight.style.transform = `translateX(${activeButton.offsetLeft}px)`;
  }, [activeIndex, variantNames.length]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    // Enable sliding highlight only after first paint so initial load never animates.
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        nav.setAttribute("data-ready", "");
      });
    });

    const handleResize = () => {
      const activeButton = itemRefs.current[activeIndex];
      const highlight = highlightRef.current;
      if (!activeButton || !highlight) return;
      highlight.style.width = `${activeButton.offsetWidth}px`;
      highlight.style.transform = `translateX(${activeButton.offsetLeft}px)`;
    };

    window.addEventListener("resize", handleResize);
    return () => {
      cancelAnimationFrame(raf1);
      window.removeEventListener("resize", handleResize);
    };
  }, [activeIndex]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const num = Number.parseInt(event.key, 10);
      if (num >= 1 && num <= variantNames.length) {
        onSelect(num - 1);
      } else if (event.key === "ArrowRight") {
        onSelect((activeIndex + 1) % variantNames.length);
      } else if (event.key === "ArrowLeft") {
        onSelect((activeIndex - 1 + variantNames.length) % variantNames.length);
      } else if (event.key === "r" || event.key === "R") {
        onReplay();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeIndex, onReplay, onSelect, variantNames.length]);

  return (
    <nav
      ref={navRef}
      className="proto-picker"
      data-position={position === "top" ? "top" : undefined}
      aria-label="Prototype variants"
    >
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {variantNames.map((name, index) => {
        const isActive = index === activeIndex;
        return (
          <button
            key={name}
            ref={(el) => {
              itemRefs.current[index] = el;
            }}
            type="button"
            className="proto-picker-item"
            data-active={isActive ? "" : undefined}
            aria-current={isActive ? "true" : undefined}
            onClick={() => onSelect(index)}
          >
            {name}
          </button>
        );
      })}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  );
}
