// Standalone runnable check: node frontend/src/lib/vehicleIconResolver.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_VEHICLE_ICON_SLUGS, resolveVehicleIcon } from "./vehicleIconResolver.ts";

const cases = [
  ["2W", "Honda Activa 6G", "vehicle-scooter-activa"],
  ["2W", "TVS Jupiter 125", "vehicle-scooter-activa"],
  ["2W", "Ola S1 Pro", "vehicle-scooter-activa"],
  ["2W", "Ather 450X", "vehicle-scooter-activa"],
  ["2W", "KTM Duke 390", "vehicle-bike-duke390"],
  ["2W", "Royal Enfield Classic 350", "vehicle-bike-duke390"],
  ["2W", "", "vehicle-bike-duke390"],
  ["4W_PRIVATE", "Fortuner", "vehicle-car-fortuner"],
  ["4W_PRIVATE", "Maruti Swift", "vehicle-car-fortuner"],
  ["GCV", "Tata 407 Gold", "vehicle-truck-tata"],
  ["GCV", "Ashok Leyland Dost", "vehicle-truck-tata"],
  ["PCV", "Bajaj RE Auto", "vehicle-auto-pcv"],
  ["PCV", "Piaggio Ape E-Rickshaw", "vehicle-auto-pcv"],
  ["PCV", "Volvo 9400 Bus", "vehicle-bus-pcv"],
  ["PCV", "Force Tempo Traveller", "vehicle-bus-pcv"],
  ["PCV", "Maruti Dzire Tour", "vehicle-taxi-pcv"],
  ["PCV", "", "vehicle-taxi-pcv"],
  ["MISC_D", "Mahindra 575 DI Tractor", "vehicle-tractor-miscd"],
  ["MISC_D", "", "vehicle-tractor-miscd"],
  ["MISC_D", "JCB 3DX Super", "vehicle-jcb-miscd"],
  ["MISC_D", "Hitachi Excavator", "vehicle-jcb-miscd"],
];

const seen = new Set();
for (const [category, model, expected] of cases) {
  const actual = resolveVehicleIcon(category, model);
  assert.equal(actual, expected, `${category} / "${model}"`);
  seen.add(actual);
}

assert.equal(seen.size, ALL_VEHICLE_ICON_SLUGS.length, "all 9 vehicle icons must be exercised");

const dir = path.dirname(fileURLToPath(import.meta.url));
const vehiclesDir = path.resolve(dir, "../../public/illustrations/vehicles");
for (const slug of ALL_VEHICLE_ICON_SLUGS) {
  const svgPath = path.join(vehiclesDir, `${slug}.svg`);
  assert.ok(fs.existsSync(svgPath), `missing SVG asset: ${svgPath}`);
}

console.log(`PASS: ${cases.length} resolver cases and ${ALL_VEHICLE_ICON_SLUGS.length} SVG assets verified.`);
