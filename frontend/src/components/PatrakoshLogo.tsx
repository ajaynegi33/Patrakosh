"use client";

import { useId } from "react";

interface PatrakoshLogoProps {
  collapsed?: boolean;
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
}

const ICON_SIZES: Record<NonNullable<PatrakoshLogoProps["size"]>, string> = {
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-12 w-12",
};

/**
 * Playful hand-drawn crayon Patrakosh brand mark:
 * Warm sketched policy folio ("Patra") with terracotta fold, marigold wax highlight,
 * and vibrant emerald crayon check-spark on textured cream paper.
 */
export function PatrakoshLogo({
  collapsed = false,
  size = "md",
  showTagline = false,
}: PatrakoshLogoProps) {
  const rawId = useId();
  const filterId = `pk-crayon-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <div className="inline-flex min-w-0 items-center gap-2.5">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${ICON_SIZES[size]} shrink-0 overflow-visible`}
      >
        <defs>
          <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.16"
              numOctaves="3"
              seed="7"
              result="grain"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="grain"
              scale="1.85"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>

        <g filter={`url(#${filterId})`}>
          {/* Warm cream-marigold crayon paper tile */}
          <path
            d="M12 10 C22 7.5 43 8 53 10.5 C57 12 58 22 57.5 34 C57 46 56 54 51 56 C40 58 21 57.5 11.5 55 C7 53.5 6.5 44 7 32 C7.5 21 8 11.5 12 10 Z"
            fill="#FFF7E6"
            stroke="#EA580C"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Marigold wax-crayon diagonal wash underneath the folio */}
          <path
            d="M12 44 C20 40 36 37 52 39"
            stroke="#FDE68A"
            strokeWidth="8"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d="M15 21 C25 18 39 17 48 19"
            stroke="#FED7AA"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Layered hand-drawn Patra (motor policy sheet) */}
          <path
            d="M19 16 L38 15.5 L46 23.5 L45 48 C45 50 43.5 51.5 41.5 51.5 L20.5 51 C18.5 51 17.5 49.5 17.5 47.5 L18 18 C18 16.8 18.4 16 19 16 Z"
            fill="#FFFFFF"
            stroke="#27272A"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Terracotta crayon folded page corner */}
          <path
            d="M37.5 15.8 L38.2 24 L45.8 23.6 Z"
            fill="#FB923C"
            stroke="#EA580C"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />

          {/* Hand-sketched policy lines */}
          <path
            d="M23 26.5 L34 26.2"
            stroke="#A8A29E"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M23 32.5 L39 32.2"
            stroke="#D6D3D1"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Vibrant emerald crayon checkmark seal */}
          <circle
            cx="39.5"
            cy="42"
            r="9.5"
            fill="#10B981"
            stroke="#047857"
            strokeWidth="2.5"
          />
          <path
            d="M35.2 42.2 L38.4 45.4 L44.4 38.8"
            stroke="#ECFDF5"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Playful marigold crayon spark */}
          <path
            d="M13 13 L14.6 16.2 M11.5 17.2 L15 17"
            stroke="#F59E0B"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      </svg>

      <div
        aria-hidden={collapsed || undefined}
        className="pk-sidebar-label min-w-0 leading-none"
      >
        <span
          className={`heading-tight block truncate font-extrabold text-[#18181b] ${
            size === "lg" ? "text-xl" : size === "sm" ? "text-base" : "text-[17px]"
          }`}
        >
          Patra<span className="text-[#059669]">kosh</span>
        </span>
        {showTagline ? (
          <span className="mt-1 block truncate text-[11px] font-medium text-[#78716c]">
            Motor Agency Desk
          </span>
        ) : null}
      </div>
    </div>
  );
}
