import assert from "node:assert/strict";
import { formatCompactCount, formatINRCompact } from "./indianFormat.ts";

// Exact rupees below 1 Lakh
assert.equal(formatINRCompact(0), "₹0");
assert.equal(formatINRCompact(50740), "₹50,740");
assert.equal(formatINRCompact(99999), "₹99,999");

// Lakhs
assert.equal(formatINRCompact(1_00_000), "₹1 L");
assert.equal(formatINRCompact(12_45_000), "₹12.45 L");
assert.equal(formatINRCompact(42_60_000), "₹42.6 L");

// Crores
assert.equal(formatINRCompact(1_00_00_000), "₹1 Cr");
assert.equal(formatINRCompact(18_75_40_000), "₹18.75 Cr");
assert.equal(formatINRCompact(125_50_00_000), "₹125.5 Cr");

// Safety on NaN / negative
assert.equal(formatINRCompact(Number.NaN), "₹0");
assert.equal(formatINRCompact(-2_50_000), "-₹2.5 L");

// Compact Indian badge counts
assert.equal(formatCompactCount(0), "0");
assert.equal(formatCompactCount(4820), "4,820");
assert.equal(formatCompactCount(24850), "24.9K");
assert.equal(formatCompactCount(1_00_000), "1L");
assert.equal(formatCompactCount(2_50_000), "2.5L");
assert.equal(formatCompactCount(1_00_00_000), "1Cr");

console.log("indianFormat compact checks passed!");
