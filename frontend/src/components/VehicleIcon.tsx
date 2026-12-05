import type { FuelType, VehicleCategory, VehicleSubtype } from "@/lib/patrakoshApi";
import { resolveVehicleIcon, type VehicleIconSlug } from "@/lib/vehicleIconResolver";

export { resolveVehicleIcon, type VehicleIconSlug };

interface VehicleIconProps {
  category: VehicleCategory;
  makeAndModel?: string | null;
  fuelType?: FuelType | null;
  subtype?: VehicleSubtype | null;
  /** Rendered square pixel size inside the tile (transparent 256×256 SVG viewBox). */
  size?: number;
  /** Wraps the vehicle in a crisp rounded white badge container when true. */
  framed?: boolean;
  className?: string;
}

export function VehicleIcon({
  category,
  makeAndModel,
  fuelType,
  subtype,
  size = 56,
  framed = true,
  className = "",
}: VehicleIconProps) {
  const slug = resolveVehicleIcon(category, makeAndModel, fuelType, subtype);
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/illustrations/vehicles/${slug}.svg`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      className="shrink-0 select-none object-contain"
      style={{ width: size, height: size }}
    />
  );

  if (!framed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
      >
        {img}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white px-1.5 py-0.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      {img}
    </span>
  );
}
