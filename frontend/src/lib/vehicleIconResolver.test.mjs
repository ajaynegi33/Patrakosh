// Standalone runnable check: node frontend/src/lib/vehicleIconResolver.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_VEHICLE_ICON_SLUGS,
  inferVehicleSubtype,
  resolveVehicleIcon,
} from "./vehicleIconResolver.ts";
import { resolveIndianPlateStyle } from "./indianPlateStyle.ts";

// 1. Vehicle icon resolution (auto-detect + explicit subtypes + petrol vs EV scooter)
const iconCases = [
  // 2W Petrol Scooter vs EV Scooter vs Motorcycle
  ["2W", "Honda Activa 6G", "PETROL", "", "vehicle-scooter-activa"],
  ["2W", "TVS Jupiter 125", "PETROL", "", "vehicle-scooter-activa"],
  ["2W", "Honda 125", "PETROL", "SCOOTER", "vehicle-scooter-activa"],
  ["2W", "Honda Activa", "EV", "SCOOTER", "vehicle-ev-scooter"],
  ["2W", "Ola S1 Pro", "EV", "", "vehicle-ev-scooter"],
  ["2W", "Ather 450X", "PETROL", "", "vehicle-ev-scooter"],
  ["2W", "Generic EV", "EV", "", "vehicle-ev-scooter"],
  ["2W", "KTM Duke 390", "PETROL", "", "vehicle-bike-duke390"],
  ["2W", "Royal Enfield Classic 350", "PETROL", "BIKE", "vehicle-bike-duke390"],
  ["2W", "Revolt RV400", "EV", "", "vehicle-bike-duke390"],
  ["2W", "Honda Activa", "PETROL", "BIKE", "vehicle-bike-duke390"], // explicit subtype overrides keyword!
  ["2W", "", "PETROL", "", "vehicle-bike-duke390"],
  // 4W Private & GCV
  ["4W_PRIVATE", "Fortuner", "DIESEL", "", "vehicle-car-fortuner"],
  ["4W_PRIVATE", "Tata Nexon EV", "EV", "", "vehicle-car-fortuner"],
  ["GCV", "Tata 407 Gold", "DIESEL", "", "vehicle-truck-tata"],
  // PCV (Auto / Bus / Taxi + explicit overrides)
  ["PCV", "Bajaj RE Auto", "CNG", "", "vehicle-auto-pcv"],
  ["PCV", "Generic", "EV", "AUTO", "vehicle-auto-pcv"],
  ["PCV", "Volvo 9400 Bus", "DIESEL", "", "vehicle-bus-pcv"],
  ["PCV", "Generic", "DIESEL", "BUS", "vehicle-bus-pcv"],
  ["PCV", "Maruti Dzire Tour", "CNG", "", "vehicle-taxi-pcv"],
  ["PCV", "", "PETROL", "", "vehicle-taxi-pcv"],
  // Misc-D (Tractor / JCB + explicit overrides)
  ["MISC_D", "Mahindra 575 DI Tractor", "DIESEL", "", "vehicle-tractor-miscd"],
  ["MISC_D", "", "DIESEL", "", "vehicle-tractor-miscd"],
  ["MISC_D", "JCB 3DX Super", "DIESEL", "", "vehicle-jcb-miscd"],
  ["MISC_D", "Generic", "DIESEL", "JCB", "vehicle-jcb-miscd"],
];

const seen = new Set();
for (const [category, model, fuel, subtype, expected] of iconCases) {
  const actual = resolveVehicleIcon(category, model, fuel, subtype);
  assert.equal(actual, expected, `${category} / "${model}" / ${fuel} / ${subtype}`);
  seen.add(actual);
}
assert.equal(seen.size, ALL_VEHICLE_ICON_SLUGS.length, "all 10 vehicle icons must be exercised");

// Subtype inference checks
assert.equal(inferVehicleSubtype("2W", "Honda Activa 6G", "PETROL"), "SCOOTER");
assert.equal(inferVehicleSubtype("2W", "KTM Duke 390", "PETROL"), "BIKE");
assert.equal(inferVehicleSubtype("2W", "Unknown", "EV"), "SCOOTER");
assert.equal(inferVehicleSubtype("4W_PRIVATE", "Fortuner", "DIESEL"), "");

// Verify all 10 SVG assets exist on disk
const dir = path.dirname(fileURLToPath(import.meta.url));
const vehiclesDir = path.resolve(dir, "../../public/illustrations/vehicles");
for (const slug of ALL_VEHICLE_ICON_SLUGS) {
  const svgPath = path.join(vehiclesDir, `${slug}.svg`);
  assert.ok(fs.existsSync(svgPath), `missing SVG asset: ${svgPath}`);
}

// 2. Indian MoRTH / CMVR Rule 50 HSRP Number Plate style checks
const plateCases = [
  [{ category: "4W_PRIVATE", fuelType: "DIESEL", registrationNumber: "DL10AJ1001" }, "PRIVATE", "IND"],
  [{ category: "2W", fuelType: "PETROL", registrationNumber: "DL10AK2001" }, "PRIVATE", "IND"],
  [{ category: "2W", fuelType: "EV", registrationNumber: "MH12EV1234" }, "PRIVATE_EV", "IND"],
  [{ category: "4W_PRIVATE", fuelType: "EV", registrationNumber: "KA01EV9999" }, "PRIVATE_EV", "IND"],
  [{ category: "GCV", fuelType: "DIESEL", registrationNumber: "HR55AB4321" }, "COMMERCIAL", "IND"],
  [{ category: "PCV", fuelType: "CNG", registrationNumber: "DL1RT1122" }, "COMMERCIAL", "IND"],
  [{ category: "MISC_D", fuelType: "DIESEL", registrationNumber: "PB10TR8888" }, "COMMERCIAL", "IND"],
  [{ category: "PCV", fuelType: "EV", registrationNumber: "DL1EV7788" }, "COMMERCIAL_EV", "IND"],
  [{ category: "GCV", fuelType: "EV", registrationNumber: "MH14EV5555" }, "COMMERCIAL_EV", "IND"],
  [{ category: "4W_PRIVATE", fuelType: "PETROL", isUnregisteredNew: true, registrationNumber: "NEW" }, "TEMP_NEW", "TR"],
  [{ category: "2W", fuelType: "EV", isUnregisteredNew: true, registrationNumber: "" }, "TEMP_NEW", "TR"],
];

for (const [input, expectedVariant, expectedStrip] of plateCases) {
  const res = resolveIndianPlateStyle(input);
  assert.equal(res.variant, expectedVariant, JSON.stringify(input));
  assert.equal(res.stripLabel, expectedStrip, JSON.stringify(input));
}

console.log(
  `PASS: ${iconCases.length} icon cases, ${ALL_VEHICLE_ICON_SLUGS.length} SVG assets, and ${plateCases.length} Indian HSRP plate rules verified.`,
);
