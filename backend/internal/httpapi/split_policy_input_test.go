package httpapi

import (
	"testing"

	"patrakosh/backend/internal/motor"
)

func TestBuildCreatePolicyInputSplitLegs(t *testing.T) {
	vehicleID := "11111111-1111-4111-8111-111111111111"
	userID := "22222222-2222-4222-8222-222222222222"

	// TP leg forced to TP_ONLY must strip OD-only add-ons and zero IDV/NCB/OD.
	tpInput, err := buildCreatePolicyInput(createPolicyRequest{
		VehicleID:            vehicleID,
		InsurerName:          "ICICI Lombard",
		PolicyStartDate:      "2026-12-04",
		PolicyExpiryDate:     "2027-12-03",
		InsuredDeclaredValue: 98900,
		NoClaimBonusPercent:  20,
		Addons:               []string{"Zero Dep", "Engine Protect", "CPA Cover", "IMT-23"},
		OwnDamagePremiumINR:  1500,
		ThirdPartyPremiumINR: 4000,
	}, userID, motor.PolicyTypeTPOnly)
	if err != nil {
		t.Fatalf("unexpected error for TP leg: %v", err)
	}
	if tpInput.PolicyType != motor.PolicyTypeTPOnly {
		t.Fatalf("expected TP_ONLY, got %s", tpInput.PolicyType)
	}
	if tpInput.InsuredDeclaredValue != 0 || tpInput.NoClaimBonusPercent != 0 || tpInput.OwnDamagePremiumINR != 0 {
		t.Fatalf("expected IDV/NCB/OD zeroed on TP_ONLY, got idv=%v ncb=%v od=%v", tpInput.InsuredDeclaredValue, tpInput.NoClaimBonusPercent, tpInput.OwnDamagePremiumINR)
	}
	if len(tpInput.Addons) != 1 || tpInput.Addons[0] != "CPA Cover" {
		t.Fatalf("expected only TP-valid CPA Cover addon, got %v", tpInput.Addons)
	}
	if tpInput.GrossPremiumINR != 4720 {
		t.Fatalf("expected 4000 + 18%% GST = 4720, got %v", tpInput.GrossPremiumINR)
	}

	// OD leg forced to SAOD must zero TP and preserve IDV/NCB/OD add-ons.
	odInput, err := buildCreatePolicyInput(createPolicyRequest{
		VehicleID:            vehicleID,
		InsurerName:          "HDFC ERGO",
		PolicyStartDate:      "2026-12-04",
		PolicyExpiryDate:     "2027-12-03",
		InsuredDeclaredValue: 98900,
		NoClaimBonusPercent:  20,
		Addons:               []string{"Zero Dep", "Engine Protect"},
		OwnDamagePremiumINR:  2000,
		ThirdPartyPremiumINR: 4000,
	}, userID, motor.PolicyTypeSAOD)
	if err != nil {
		t.Fatalf("unexpected error for OD leg: %v", err)
	}
	if odInput.PolicyType != motor.PolicyTypeSAOD || odInput.ThirdPartyPremiumINR != 0 {
		t.Fatalf("expected SAOD with zero TP, got type=%s tp=%v", odInput.PolicyType, odInput.ThirdPartyPremiumINR)
	}
	if odInput.GrossPremiumINR != 2360 {
		t.Fatalf("expected 2000 + 18%% GST = 2360, got %v", odInput.GrossPremiumINR)
	}
	if len(odInput.Addons) != 2 {
		t.Fatalf("expected OD add-ons preserved, got %v", odInput.Addons)
	}
}
