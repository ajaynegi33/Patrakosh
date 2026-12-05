import { formatVehiclePlate } from "@/lib/indianFormat";
import { resolveIndianPlateStyle } from "@/lib/indianPlateStyle";
import type { FuelType, VehicleCategory } from "@/lib/patrakoshApi";

interface IndianNumberPlateProps {
  registrationNumber: string;
  isUnregisteredNew?: boolean;
  category: VehicleCategory;
  fuelType?: FuelType | null;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Renders an authentic Indian MoRTH / CMVR Rule 50 HSRP number plate badge
 * with automatic Private (White), Commercial (Yellow), Private EV (Green/White),
 * Commercial EV (Green/Yellow), and Temporary/New (Yellow/Red) color coding.
 */
export function IndianNumberPlate({
  registrationNumber,
  isUnregisteredNew = false,
  category,
  fuelType,
  size = "md",
  className = "",
}: IndianNumberPlateProps) {
  const style = resolveIndianPlateStyle({
    category,
    fuelType,
    isUnregisteredNew,
    registrationNumber,
  });
  const formatted = formatVehiclePlate(registrationNumber, isUnregisteredNew);

  const isSmall = size === "sm";

  return (
    <span
      title={style.title}
      className={`inline-flex shrink-0 items-stretch overflow-hidden rounded-[6px] border-[1.5px] font-mono font-extrabold tracking-wider shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] ${
        isSmall ? "text-[11px] leading-none" : "text-xs leading-none"
      } ${style.plateClassName} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`flex flex-col items-center justify-center font-sans font-extrabold tracking-tight ${
          isSmall ? "px-1 py-0.5 text-[7px]" : "px-1.5 py-0.5 text-[7.5px]"
        } ${style.stripClassName}`}
      >
        <span
          className={`mb-[1.5px] rounded-full ${
            isSmall ? "h-[3px] w-[3px]" : "h-[3.5px] w-[3.5px]"
          } ${style.chakraDotClassName}`}
        />
        <span>{style.stripLabel}</span>
      </span>
      <span
        className={`inline-flex items-center whitespace-nowrap ${
          isSmall ? "px-1.5 py-1" : "px-1.5 py-1"
        }`}
      >
        {formatted}
      </span>
    </span>
  );
}
