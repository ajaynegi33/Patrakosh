import assert from "node:assert/strict";
import { calculatePolicyPremium, validatePolicyPremiumForm } from "./policyPremium.ts";

// 1. Comprehensive default 18% GST calculation
{
  const calc = calculatePolicyPremium({
    policyType: "COMPREHENSIVE",
    odInput: "4500.50",
    tpInput: "3416",
    gstOverrideInput: "",
  });
  assert.equal(calc.net, 7916.5);
  assert.equal(calc.gst, 1424.97);
  assert.equal(calc.gross, 9341.47);
  assert.equal(calc.effectiveGstPercent, 18);
  assert.equal(validatePolicyPremiumForm("COMPREHENSIVE", calc).valid, true);
}

// 2. Comprehensive missing OD or TP fails cleanly
{
  const zeroBoth = calculatePolicyPremium({
    policyType: "COMPREHENSIVE",
    odInput: "",
    tpInput: "",
    gstOverrideInput: "",
  });
  const resBoth = validatePolicyPremiumForm("COMPREHENSIVE", zeroBoth);
  assert.equal(resBoth.valid, false);
  assert.equal(resBoth.missingField, "od");

  const missingTp = calculatePolicyPremium({
    policyType: "COMPREHENSIVE",
    odInput: "5000",
    tpInput: "0",
    gstOverrideInput: "",
  });
  const resTp = validatePolicyPremiumForm("COMPREHENSIVE", missingTp);
  assert.equal(resTp.valid, false);
  assert.equal(resTp.missingField, "tp");
}

// 3. SAOD ignores stray TP and requires OD > 0
{
  const saod = calculatePolicyPremium({
    policyType: "SAOD",
    odInput: "4200",
    tpInput: "3416",
    gstOverrideInput: "",
  });
  assert.equal(saod.tp, 0);
  assert.equal(saod.net, 4200);
  assert.equal(saod.gst, 756);
  assert.equal(saod.gross, 4956);
  assert.equal(validatePolicyPremiumForm("SAOD", saod).valid, true);
}

// 4. TP_ONLY ignores stray OD, requires TP > 0, supports 12% GCV override
{
  const tpGcv = calculatePolicyPremium({
    policyType: "TP_ONLY",
    odInput: "9999",
    tpInput: "10000",
    gstOverrideInput: "1200",
  });
  assert.equal(tpGcv.od, 0);
  assert.equal(tpGcv.net, 10000);
  assert.equal(tpGcv.gst, 1200);
  assert.equal(tpGcv.gross, 11200);
  assert.equal(tpGcv.gcvRecommendedGst, 1200);
  assert.equal(tpGcv.effectiveGstPercent, 12);
  assert.equal(validatePolicyPremiumForm("TP_ONLY", tpGcv).valid, true);
}

// 5. GST typo guard (> Net fails; > 28% warns)
{
  const badGst = calculatePolicyPremium({
    policyType: "SAOD",
    odInput: "2000",
    tpInput: "",
    gstOverrideInput: "2500",
  });
  const res = validatePolicyPremiumForm("SAOD", badGst);
  assert.equal(res.valid, false);
  assert.equal(res.missingField, "gst");

  const highGst = calculatePolicyPremium({
    policyType: "SAOD",
    odInput: "2000",
    tpInput: "",
    gstOverrideInput: "700",
  });
  const warnRes = validatePolicyPremiumForm("SAOD", highGst);
  assert.equal(warnRes.valid, true);
  assert.ok(warnRes.warning?.includes("35%"));
}

console.log("policyPremium checks passed!");
