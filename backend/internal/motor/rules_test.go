package motor

import (
	"testing"
	"time"
)

func TestCalculateOneYearExpiryDateIndianRules(t *testing.T) {
	cases := []struct {
		start string
		want  string
	}{
		{"2026-04-01", "2027-03-31"},
		{"2026-01-01", "2026-12-31"},
		{"2024-02-29", "2025-02-28"}, // leap-day start -> Feb 28 next year
		{"2027-03-01", "2028-02-29"}, // ends on leap day in 2028
	}

	for _, tc := range cases {
		start, err := ParseISODate(tc.start)
		if err != nil {
			t.Fatalf("parse %s: %v", tc.start, err)
		}
		got := FormatISODate(CalculateOneYearExpiryDate(start))
		if got != tc.want {
			t.Errorf("start=%s: got expiry %s, want %s", tc.start, got, tc.want)
		}
	}
}

func TestSuggestNextNCBPercentIRDAISlabs(t *testing.T) {
	cases := []struct {
		name       string
		current    int
		policyType string
		claimTaken bool
		daysLapsed int
		want       int
	}{
		{"0 to 20", 0, PolicyTypeComprehensive, false, 0, 20},
		{"20 to 25", 20, PolicyTypeSAOD, false, 0, 25},
		{"25 to 35", 25, PolicyTypeComprehensive, false, 0, 35},
		{"35 to 45", 35, PolicyTypeComprehensive, false, 0, 45},
		{"45 to 50", 45, PolicyTypeComprehensive, false, 0, 50},
		{"50 stays 50", 50, PolicyTypeComprehensive, false, 0, 50},
		{"claim resets to 0", 35, PolicyTypeComprehensive, true, 0, 0},
		{"TP only always 0", 25, PolicyTypeTPOnly, false, 0, 0},
		{"lapsed 90 days still saves NCB", 25, PolicyTypeComprehensive, false, 90, 35},
		{"lapsed 91 days loses NCB", 25, PolicyTypeComprehensive, false, 91, 0},
	}

	for _, tc := range cases {
		got := SuggestNextNCBPercent(tc.current, tc.policyType, tc.claimTaken, tc.daysLapsed)
		if got != tc.want {
			t.Errorf("%s: got %d, want %d", tc.name, got, tc.want)
		}
	}
}

func TestTodayISTAndUrgencyBuckets(t *testing.T) {
	// 2026-11-28 20:00 UTC is already 2026-11-29 01:30 IST.
	utcInstant := time.Date(2026, 11, 28, 20, 0, 0, 0, time.UTC)
	todayIST := TodayIST(utcInstant)
	if got := FormatISODate(todayIST); got != "2026-11-29" {
		t.Fatalf("expected IST date 2026-11-29, got %s", got)
	}

	cases := []struct {
		expiry string
		wantD  int
		wantB  string
	}{
		{"2026-08-30", -91, UrgencyLapsedNCBLost},
		{"2026-11-28", -1, UrgencyLapsedBreakIn},
		{"2026-11-29", 0, Urgency7Days},
		{"2026-12-06", 7, Urgency7Days},
		{"2026-12-07", 8, Urgency30Days},
		{"2026-12-29", 30, Urgency30Days},
		{"2026-12-30", 31, UrgencyActive},
	}

	for _, tc := range cases {
		exp, _ := ParseISODate(tc.expiry)
		days, bucket := ClassifyRenewalUrgency(exp, todayIST)
		if days != tc.wantD || bucket != tc.wantB {
			t.Errorf("expiry=%s: got (%d, %s), want (%d, %s)", tc.expiry, days, bucket, tc.wantD, tc.wantB)
		}
	}
}

func TestNormalizeIndianMobileAndRegistration(t *testing.T) {
	mobile, err := NormalizeIndianMobile("+91 98765-43210")
	if err != nil || mobile != "9876543210" {
		t.Fatalf("expected 9876543210, got %q err=%v", mobile, err)
	}
	if _, err := NormalizeIndianMobile("1234567890"); err == nil {
		t.Fatal("expected error for invalid non-Indian mobile starting with 1")
	}

	rc, err := NormalizeRegistrationNumber("mh-12 ab 1234", false)
	if err != nil || rc != "MH12AB1234" {
		t.Fatalf("expected MH12AB1234, got %q err=%v", rc, err)
	}

	newRC, err := NormalizeRegistrationNumber("", true)
	if err != nil || newRC != "NEW" {
		t.Fatalf("expected default NEW for unregistered vehicle, got %q err=%v", newRC, err)
	}
}

func TestComputePremiumTotalsAndGCVOverride(t *testing.T) {
	net, gst, gross, err := ComputePremiumTotals(4500.50, 3416.00, nil, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if net != 7916.50 || gst != 1424.97 || gross != 9341.47 {
		t.Fatalf("unexpected default 18%% totals: net=%.2f gst=%.2f gross=%.2f", net, gst, gross)
	}

	// Commercial GCV override (e.g., 12% GST on TP component).
	customGST := 1200.00
	net2, gst2, gross2, err := ComputePremiumTotals(0, 10000, &customGST, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if net2 != 10000 || gst2 != 1200 || gross2 != 11200 {
		t.Fatalf("unexpected overridden GST totals: net=%.2f gst=%.2f gross=%.2f", net2, gst2, gross2)
	}
}

func TestResolveUpdatedPolicyFinancialsAndDateValidation(t *testing.T) {
	start, _ := ParseISODate("2026-01-01")
	expiry, _ := ParseISODate("2026-12-31")
	existing := ExistingPolicyState{
		PolicyType:           PolicyTypeComprehensive,
		PolicyStartDate:      start,
		PolicyExpiryDate:     expiry,
		OwnDamagePremiumINR:  0,
		ThirdPartyPremiumINR: 0,
		NetPremiumINR:        0,
		GSTAmountINR:         0,
		GrossPremiumINR:      0,
	}

	// 1. Editing OD + TP without explicit GST recalculates Net, 18% GST, and Gross.
	od := 2000.0
	tp := 4000.0
	res, err := ResolveUpdatedPolicyFinancials(existing, UpdatePolicyInput{
		OwnDamagePremiumINR:  &od,
		ThirdPartyPremiumINR: &tp,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !res.Updated || res.NetPremiumINR != 6000 || res.GSTAmountINR != 1080 || res.GrossPremiumINR != 7080 {
		t.Fatalf("expected net=6000 gst=1080 gross=7080, got %+v", res)
	}

	// 2. Editing OD + TP + custom GST recalculates Net and Gross = Net + custom GST.
	customGST := 2049.0
	res, err = ResolveUpdatedPolicyFinancials(existing, UpdatePolicyInput{
		OwnDamagePremiumINR:  &od,
		ThirdPartyPremiumINR: &tp,
		GSTAmountINR:         &customGST,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !res.Updated || res.NetPremiumINR != 6000 || res.GSTAmountINR != 2049 || res.GrossPremiumINR != 8049 {
		t.Fatalf("expected net=6000 gst=2049 gross=8049, got %+v", res)
	}

	// 3. Updating only GST against an existing policy recalculates Gross using existing Net.
	existingWithTotals := ExistingPolicyState{
		PolicyType:           PolicyTypeComprehensive,
		PolicyStartDate:      start,
		PolicyExpiryDate:     expiry,
		OwnDamagePremiumINR:  2000,
		ThirdPartyPremiumINR: 4000,
		NetPremiumINR:        6000,
		GSTAmountINR:         1080,
		GrossPremiumINR:      7080,
	}
	newGST := 720.0
	res, err = ResolveUpdatedPolicyFinancials(existingWithTotals, UpdatePolicyInput{
		GSTAmountINR: &newGST,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !res.Updated || res.NetPremiumINR != 6000 || res.GSTAmountINR != 720 || res.GrossPremiumINR != 6720 {
		t.Fatalf("expected net=6000 gst=720 gross=6720, got %+v", res)
	}

	// 4. Non-financial edit leaves financials untouched.
	insurer := "ICICI Lombard"
	res, err = ResolveUpdatedPolicyFinancials(existingWithTotals, UpdatePolicyInput{InsurerName: &insurer})
	if err != nil || res.Updated {
		t.Fatalf("expected Updated=false for non-financial edit, got updated=%v err=%v", res.Updated, err)
	}

	// 5. Merged date validation catches expiry < start and tpExpiry < start.
	badExpiry, _ := ParseISODate("2025-12-31")
	if err := ValidateMergedPolicyDates(existing, UpdatePolicyInput{PolicyExpiryDate: &badExpiry}); err != ErrInvalidDateRange {
		t.Fatalf("expected ErrInvalidDateRange for expiry < start, got %v", err)
	}
	badTP, _ := ParseISODate("2025-11-01")
	if err := ValidateMergedPolicyDates(existing, UpdatePolicyInput{ThirdPartyExpiryDate: &badTP}); err != ErrInvalidDateRange {
		t.Fatalf("expected ErrInvalidDateRange for tpExpiry < start, got %v", err)
	}
	laterStart, _ := ParseISODate("2027-01-01")
	if err := ValidateMergedPolicyDates(existing, UpdatePolicyInput{PolicyStartDate: &laterStart}); err != ErrInvalidDateRange {
		t.Fatalf("expected ErrInvalidDateRange when new start > existing expiry, got %v", err)
	}
}

func TestNormalizeVehicleSubtype(t *testing.T) {
	valid := []struct {
		cat  string
		raw  string
		want string
	}{
		{VehicleCategory2W, "scooter", VehicleSubtypeScooter},
		{VehicleCategory2W, "BIKE", VehicleSubtypeBike},
		{VehicleCategory2W, "", ""},
		{VehicleCategoryPCV, "auto", VehicleSubtypeAuto},
		{VehicleCategoryPCV, "bus", VehicleSubtypeBus},
		{VehicleCategoryPCV, "taxi", VehicleSubtypeTaxi},
		{VehicleCategoryMiscD, "tractor", VehicleSubtypeTractor},
		{VehicleCategoryMiscD, "jcb", VehicleSubtypeJCB},
		{VehicleCategory4WPrivate, "scooter", ""},
		{VehicleCategoryGCV, "truck", ""},
	}
	for _, tc := range valid {
		got, err := NormalizeVehicleSubtype(tc.cat, tc.raw)
		if err != nil {
			t.Fatalf("NormalizeVehicleSubtype(%q, %q) unexpected error: %v", tc.cat, tc.raw, err)
		}
		if got != tc.want {
			t.Fatalf("NormalizeVehicleSubtype(%q, %q) = %q, want %q", tc.cat, tc.raw, got, tc.want)
		}
	}

	invalid := [][2]string{
		{VehicleCategory2W, "AUTO"},
		{VehicleCategoryPCV, "BIKE"},
		{VehicleCategoryMiscD, "SCOOTER"},
	}
	for _, tc := range invalid {
		if _, err := NormalizeVehicleSubtype(tc[0], tc[1]); err == nil {
			t.Fatalf("NormalizeVehicleSubtype(%q, %q) expected error, got nil", tc[0], tc[1])
		}
	}
}

func TestPolicyTypeSupersedes(t *testing.T) {
	cases := []struct {
		newer string
		older string
		want  bool
	}{
		{PolicyTypeComprehensive, PolicyTypeComprehensive, true},
		{PolicyTypeComprehensive, PolicyTypeSAOD, true},
		{PolicyTypeComprehensive, PolicyTypeTPOnly, true},
		{PolicyTypeSAOD, PolicyTypeSAOD, true},
		{PolicyTypeSAOD, PolicyTypeComprehensive, true},
		{PolicyTypeTPOnly, PolicyTypeTPOnly, true},
		{PolicyTypeTPOnly, PolicyTypeComprehensive, true},
		// Concurrent SAOD + TP_ONLY policies do not supersede each other.
		{PolicyTypeSAOD, PolicyTypeTPOnly, false},
		{PolicyTypeTPOnly, PolicyTypeSAOD, false},
	}
	for _, tc := range cases {
		if got := PolicyTypeSupersedes(tc.newer, tc.older); got != tc.want {
			t.Fatalf("PolicyTypeSupersedes(%q, %q) = %v, want %v", tc.newer, tc.older, got, tc.want)
		}
	}
}

func TestNormalizeClientFilter(t *testing.T) {
	got := NormalizeClientFilter(ClientFilter{
		Search:  "  DL 10 AJ  ",
		Segment: "ACTION_NEEDED",
		Sort:    "expiry_asc",
	})
	if got.Search != "DL 10 AJ" || got.Segment != "action_needed" || got.Sort != "expiry_asc" {
		t.Fatalf("unexpected normalized filter: %+v", got)
	}

	fallback := NormalizeClientFilter(ClientFilter{
		Segment: "DROP TABLE clients",
		Sort:    "1; DELETE",
	})
	if fallback.Segment != "all" || fallback.Sort != "recent" {
		t.Fatalf("invalid segment/sort should fall back safely, got %+v", fallback)
	}

	if compact := NormalizeCompactSearch(" DL-10 AJ 1001 "); compact != "DL10AJ1001" {
		t.Fatalf("NormalizeCompactSearch = %q, want DL10AJ1001", compact)
	}
}

func TestNormalizeAddons(t *testing.T) {
	cleaned, err := NormalizeAddons([]string{
		" Zero Dep ",
		"zero dep",
		"",
		"EV Battery & Charger Protect",
		"Tata AIG Auto Secure – Tyre & Alloy Rim Cover",
	})
	if err != nil {
		t.Fatalf("NormalizeAddons unexpected error: %v", err)
	}
	if len(cleaned) != 3 {
		t.Fatalf("expected 3 deduplicated addons, got %d (%v)", len(cleaned), cleaned)
	}
	if cleaned[0] != "Zero Dep" || cleaned[1] != "EV Battery & Charger Protect" {
		t.Fatalf("unexpected cleaned addons: %v", cleaned)
	}

	tooLong := "This insurer endorsement name clearly exceeds sixty characters!"
	if _, err := NormalizeAddons([]string{tooLong}); err == nil {
		t.Fatalf("expected error for >60-char addon")
	}

	tooMany := make([]string, 21)
	for i := range tooMany {
		tooMany[i] = string(rune('A'+i)) + " Cover"
	}
	if _, err := NormalizeAddons(tooMany); err == nil {
		t.Fatalf("expected error for >20 addons")
	}
}

func TestStoreSummaryCacheInvalidation(t *testing.T) {
	st := NewStore(nil)
	st.cacheMu.Lock()
	st.dashboardMemo = &cachedDashboardEntry{
		dayKey:    "2026-12-05",
		summary:   DashboardSummary{TotalClients: 100000},
		expiresAt: time.Now().Add(time.Minute),
	}
	st.clientMemo = &cachedClientSummaryEntry{
		dayKey:    "2026-12-05",
		summary:   ClientDirectorySummary{TotalClients: 100000},
		expiresAt: time.Now().Add(time.Minute),
	}
	st.cacheMu.Unlock()

	st.InvalidateSummaryCaches()

	st.cacheMu.RLock()
	defer st.cacheMu.RUnlock()
	if st.dashboardMemo != nil || st.clientMemo != nil {
		t.Fatalf("expected InvalidateSummaryCaches to clear both dashboard and client memos")
	}
}

func TestValidatePolicyPremiumAndBackCalc(t *testing.T) {
	// Zero premium must fail for all policy types.
	for _, pt := range []string{PolicyTypeComprehensive, PolicyTypeSAOD, PolicyTypeTPOnly} {
		if err := ValidatePolicyPremium(pt, 0, 0, 0, 0, 0, false); err == nil {
			t.Fatalf("expected error for zero premium on %s", pt)
		}
	}

	// Comprehensive requires both OD > 0 and TP > 0 in interactive mode.
	if err := ValidatePolicyPremium(PolicyTypeComprehensive, 5000, 0, 5000, 900, 5900, false); err == nil {
		t.Fatalf("expected error for Comprehensive with TP=0")
	}
	if err := ValidatePolicyPremium(PolicyTypeComprehensive, 0, 3416, 3416, 614.88, 4030.88, false); err == nil {
		t.Fatalf("expected error for Comprehensive with OD=0")
	}
	if err := ValidatePolicyPremium(PolicyTypeComprehensive, 5000, 3416, 8416, 1514.88, 9930.88, false); err != nil {
		t.Fatalf("unexpected error for valid Comprehensive: %v", err)
	}

	// SAOD requires OD > 0; TP_ONLY requires TP > 0.
	if err := ValidatePolicyPremium(PolicyTypeSAOD, 4200, 0, 4200, 756, 4956, false); err != nil {
		t.Fatalf("unexpected error for valid SAOD: %v", err)
	}
	if err := ValidatePolicyPremium(PolicyTypeTPOnly, 0, 3416, 3416, 614.88, 4030.88, false); err != nil {
		t.Fatalf("unexpected error for valid TP_ONLY: %v", err)
	}

	// Gross-only CSV back-calculation ensures Net + GST == Gross.
	grossOnly := 16480.0
	net, gst, gross, err := ComputePremiumTotals(0, 0, nil, &grossOnly)
	if err != nil {
		t.Fatalf("unexpected error for gross-only back-calc: %v", err)
	}
	if roundPaise(net+gst) != gross || net <= 0 || gst <= 0 {
		t.Fatalf("expected Net + GST == Gross (16480), got net=%.2f gst=%.2f gross=%.2f", net, gst, gross)
	}
	if err := ValidatePolicyPremium(PolicyTypeComprehensive, 0, 0, net, gst, gross, true); err != nil {
		t.Fatalf("expected gross-only CSV row to pass allowGrossOnly=true: %v", err)
	}

	// GST override larger than Net should be rejected (catches Gross typed into GST box).
	badGST := 9000.0
	if _, _, _, err := ComputePremiumTotals(2000, 3000, &badGST, nil); err == nil {
		t.Fatalf("expected error when GST override exceeds Net premium")
	}
}

func TestFilterAddonsForPolicyType(t *testing.T) {
	mixed := []string{
		"Zero Dep",
		"Engine Protect",
		"RSA",
		"RTI",
		"Consumables",
		"Key Cover",
		"CPA Cover",
		"IMT-23",
		"Paid Driver Cover",
		"Custom TP Endorsement",
	}

	tpFiltered := FilterAddonsForPolicyType(PolicyTypeTPOnly, mixed)
	if len(tpFiltered) != 3 {
		t.Fatalf("expected 3 TP-valid addons, got %d (%v)", len(tpFiltered), tpFiltered)
	}
	if tpFiltered[0] != "CPA Cover" || tpFiltered[1] != "Paid Driver Cover" || tpFiltered[2] != "Custom TP Endorsement" {
		t.Fatalf("unexpected TP-filtered addons: %v", tpFiltered)
	}

	compKept := FilterAddonsForPolicyType(PolicyTypeComprehensive, mixed)
	if len(compKept) != len(mixed) {
		t.Fatalf("Comprehensive should keep all %d addons, got %d", len(mixed), len(compKept))
	}
}
