"use client";

import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { VehicleIcon } from "@/components/VehicleIcon";
import { formatCategoryLabel } from "@/lib/indianFormat";
import type { FuelType, VehicleCategory, VehicleSubtype } from "@/lib/patrakoshApi";
import { SUBTYPE_OPTIONS_BY_CATEGORY } from "@/lib/vehicleIconResolver";

interface VehicleSubtypePreviewProps {
  registrationNumber: string;
  isUnregisteredNew: boolean;
  category: VehicleCategory;
  subtype: VehicleSubtype;
  onSubtypeChange: (next: VehicleSubtype) => void;
  makeAndModel: string;
  fuelType: FuelType;
}

/**
 * Shared form block for Add/Edit Vehicle modals:
 * 1. Explicit sub-type selector (Bike/Scooter for 2W, Taxi/Auto/Bus for PCV, Tractor/JCB for Misc-D)
 * 2. Live visual preview of the resolved VehicleIcon and official Indian MoRTH HSRP number plate.
 */
export function VehicleSubtypePreview({
  registrationNumber,
  isUnregisteredNew,
  category,
  subtype,
  onSubtypeChange,
  makeAndModel,
  fuelType,
}: VehicleSubtypePreviewProps) {
  const subtypeOptions = SUBTYPE_OPTIONS_BY_CATEGORY[category];
  const previewPlate = registrationNumber.trim() || (isUnregisteredNew ? "NEW" : "DL10AJ1001");

  return (
    <div className="space-y-3">
      {subtypeOptions && subtypeOptions.length > 0 ? (
        <div>
          <span className="block text-xs font-semibold text-[var(--text-primary)]">
            Vehicle Type{" "}
            <span className="font-normal text-[var(--text-secondary)]">
              ({formatCategoryLabel(category)})
            </span>
          </span>
          <div
            role="radiogroup"
            aria-label="Vehicle sub-type"
            className={`mt-1.5 grid gap-2 ${
              subtypeOptions.length === 2 ? "grid-cols-2" : "grid-cols-3"
            }`}
          >
            {subtypeOptions.map((opt) => {
              const active = subtype === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSubtypeChange(opt.value)}
                  className={`pressable flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#059669] bg-[#ecfdf5] text-[#047857] ring-1 ring-[#059669]/25"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <VehicleIcon
                    category={category}
                    subtype={opt.value}
                    fuelType={fuelType}
                    makeAndModel={makeAndModel}
                    size={26}
                    framed={false}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2.5">
        <VehicleIcon
          category={category}
          subtype={subtype}
          fuelType={fuelType}
          makeAndModel={makeAndModel}
          size={52}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <IndianNumberPlate
              registrationNumber={previewPlate}
              isUnregisteredNew={isUnregisteredNew}
              category={category}
              fuelType={fuelType}
              size="sm"
            />
            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
              {fuelType}
            </span>
          </div>
          <p className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">
            {makeAndModel.trim() || "Live card preview"}
          </p>
        </div>
      </div>
    </div>
  );
}
