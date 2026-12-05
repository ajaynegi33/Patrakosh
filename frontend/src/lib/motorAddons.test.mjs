import assert from "node:assert/strict";
import {
  addCustomAddons,
  buildVisibleAddonChips,
  MAX_POLICY_ADDONS,
  toggleAddonCaseInsensitive,
} from "./motorAddons.ts";

// 1. Toggle adds and removes case-insensitively
{
  const r1 = toggleAddonCaseInsensitive(["Zero Dep"], "zero dep");
  assert.deepEqual(r1.next, []);
  assert.equal(r1.limitReached, false);

  const r2 = toggleAddonCaseInsensitive(["Zero Dep"], "Tyre & Rim Protect");
  assert.deepEqual(r2.next, ["Zero Dep", "Tyre & Rim Protect"]);
}

// 2. Custom add-on supports comma-separated entry, canonical casing, and dedupe
{
  const res = addCustomAddons(
    ["Zero Dep"],
    "zero dep, Tata AIG Auto Secure,  emi protector ",
    ["Zero Dep", "EMI Protector"],
  );
  assert.deepEqual(res.next, ["Zero Dep", "Tata AIG Auto Secure", "EMI Protector"]);
  assert.deepEqual(res.added, ["Tata AIG Auto Secure", "EMI Protector"]);
  assert.deepEqual(res.duplicates, ["Zero Dep"]);
  assert.deepEqual(res.tooLong, []);
  assert.equal(res.limitReached, false);
}

// 3. Length and count guards
{
  const tooLongLabel = "A".repeat(61);
  const res = addCustomAddons([], tooLongLabel);
  assert.deepEqual(res.next, []);
  assert.deepEqual(res.tooLong, [tooLongLabel]);

  const fullList = Array.from({ length: MAX_POLICY_ADDONS }, (_, i) => `Addon ${i + 1}`);
  const capRes = addCustomAddons(fullList, "One More Addon");
  assert.equal(capRes.next.length, MAX_POLICY_ADDONS);
  assert.equal(capRes.limitReached, true);
}

// 4. Context-aware presets: EV + Commercial + TP-only + invisible copied custom add-on recovery
{
  const ev = buildVisibleAddonChips({
    policyType: "COMPREHENSIVE",
    vehicleCategory: "2W",
    fuelType: "EV",
    selectedAddons: ["Zero Dep", "Legacy Custom Endorsement"],
    insurerAddons: ["Tata AIG Auto Secure", "Zero Dep"],
    agencyAddons: ["Daily Allowance"],
  });
  assert.ok(ev.presetChips.includes("Battery & Charger Protect"));
  assert.ok(!ev.presetChips.includes("IMT-23"));
  assert.deepEqual(ev.insurerSavedChips, ["Tata AIG Auto Secure"]);
  assert.deepEqual(ev.customSelectedChips, ["Legacy Custom Endorsement"]);
  assert.ok(ev.autocompletePool.includes("Daily Allowance"));

  const gcv = buildVisibleAddonChips({
    policyType: "COMPREHENSIVE",
    vehicleCategory: "GCV",
    fuelType: "DIESEL",
    selectedAddons: [],
  });
  assert.ok(gcv.presetChips.includes("IMT-23"));
  assert.ok(gcv.presetChips.includes("Paid Driver Cover"));
  assert.ok(!gcv.presetChips.includes("Battery & Charger Protect"));

  const tp = buildVisibleAddonChips({
    policyType: "TP_ONLY",
    vehicleCategory: "4W_PRIVATE",
    fuelType: "PETROL",
    selectedAddons: ["Custom TP Endorsement"],
  });
  assert.ok(tp.presetChips.includes("CPA Cover"));
  assert.ok(!tp.presetChips.includes("Zero Dep"));
  assert.deepEqual(tp.customSelectedChips, ["Custom TP Endorsement"]);
}

console.log("motorAddons checks passed!");
