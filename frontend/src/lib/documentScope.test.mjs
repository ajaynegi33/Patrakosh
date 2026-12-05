// Standalone runnable check: node frontend/src/lib/documentScope.test.mjs
import assert from "node:assert/strict";
import {
  getAvailableDocumentTypes,
  getDocumentScope,
  getEligibleVehiclesForDocType,
} from "./documentScope.ts";

const privateOnly = [
  { id: "v1", vehicleCategory: "4W_PRIVATE" },
  { id: "v2", vehicleCategory: "2W" },
];

const mixedFleet = [
  ...privateOnly,
  { id: "v3", vehicleCategory: "GCV" },
  { id: "v4", vehicleCategory: "PCV" },
];

// 1. Scope mapping
assert.equal(getDocumentScope("RC_FRONT"), "VEHICLE");
assert.equal(getDocumentScope("RC_BACK"), "VEHICLE");
assert.equal(getDocumentScope("PREVIOUS_POLICY"), "VEHICLE");
assert.equal(getDocumentScope("PAN"), "CLIENT_KYC");
assert.equal(getDocumentScope("MASKED_AADHAAR"), "CLIENT_KYC");
assert.equal(getDocumentScope("DRIVING_LICENSE"), "CLIENT_KYC");
assert.equal(getDocumentScope("PERMIT"), "COMMERCIAL_VEHICLE");
assert.equal(getDocumentScope("OTHER"), "FLEXIBLE");

// 2. Client with 0 vehicles sees ONLY Client KYC + Other (zero RC/Policy/Permit clutter)
const zeroVehicleTypes = getAvailableDocumentTypes([]).map((o) => o.value);
assert.deepEqual(zeroVehicleTypes, ["PAN", "MASKED_AADHAAR", "DRIVING_LICENSE", "OTHER"]);

// 3. Client with private vehicles only does NOT see Commercial Permit
const privateTypes = getAvailableDocumentTypes(privateOnly).map((o) => o.value);
assert.ok(privateTypes.includes("RC_FRONT"));
assert.ok(!privateTypes.includes("PERMIT"), "PERMIT must be hidden when no commercial vehicle exists");

// 4. Client with mixed fleet sees Commercial Permit, and ONLY commercial vehicles are eligible for it
const mixedTypes = getAvailableDocumentTypes(mixedFleet).map((o) => o.value);
assert.ok(mixedTypes.includes("PERMIT"));
assert.deepEqual(
  getEligibleVehiclesForDocType("PERMIT", mixedFleet).map((v) => v.id),
  ["v3", "v4"],
);

// 5. Client KYC docs return zero eligible vehicles (vehicle dropdown hidden completely)
assert.deepEqual(getEligibleVehiclesForDocType("PAN", mixedFleet), []);
assert.deepEqual(getEligibleVehiclesForDocType("MASKED_AADHAAR", mixedFleet), []);
assert.deepEqual(getEligibleVehiclesForDocType("DRIVING_LICENSE", mixedFleet), []);

// 6. Vehicle docs return all vehicles (no Client-level KYC option!)
assert.deepEqual(
  getEligibleVehiclesForDocType("RC_BACK", mixedFleet).map((v) => v.id),
  ["v1", "v2", "v3", "v4"],
);

console.log("PASS: all document scope and zero-judgment filtering rules verified.");
