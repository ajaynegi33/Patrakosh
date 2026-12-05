package motor

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

const (
	VehicleCategory2W        = "2W"
	VehicleCategory4WPrivate = "4W_PRIVATE"
	VehicleCategoryGCV       = "GCV"
	VehicleCategoryPCV       = "PCV"
	VehicleCategoryMiscD     = "MISC_D"

	VehicleSubtypeBike    = "BIKE"
	VehicleSubtypeScooter = "SCOOTER"
	VehicleSubtypeTaxi    = "TAXI"
	VehicleSubtypeAuto    = "AUTO"
	VehicleSubtypeBus     = "BUS"
	VehicleSubtypeTractor = "TRACTOR"
	VehicleSubtypeJCB     = "JCB"

	FuelTypePetrol = "PETROL"
	FuelTypeDiesel = "DIESEL"
	FuelTypeCNG    = "CNG"
	FuelTypeEV     = "EV"
	FuelTypeHybrid = "HYBRID"
	FuelTypeLPG    = "LPG"

	PolicyTypeComprehensive = "COMPREHENSIVE"
	PolicyTypeSAOD          = "SAOD"
	PolicyTypeTPOnly        = "TP_ONLY"

	RenewalStatusActive    = "ACTIVE"
	RenewalStatusPending   = "PENDING"
	RenewalStatusContacted = "CONTACTED"
	RenewalStatusQuoteSent = "QUOTE_SENT"
	RenewalStatusRenewed   = "RENEWED"
	RenewalStatusLost      = "LOST"

	UrgencyLapsedNCBLost = "LAPSED_NCB_LOST"
	UrgencyLapsedBreakIn = "LAPSED_BREAK_IN"
	Urgency7Days         = "URGENT_7D"
	Urgency30Days        = "UPCOMING_30D"
	UrgencyActive        = "ACTIVE"

	defaultGSTRate   = 0.18
	ncbGraceMaxDays  = 90
	maxAddonsPerItem = 20
	maxAddonLength   = 60
)

var (
	// Fixed UTC+5:30 zone works reliably even inside minimal scratch/Alpine containers without tzdata.
	istLocation = time.FixedZone("IST", 5*3600+30*60)

	indianMobileDigitsRegex = regexp.MustCompile(`^[6-9][0-9]{9}$`)
	registrationCleanRegex  = regexp.MustCompile(`^[A-Z0-9]{3,15}$`)
	nonDigitStripper        = regexp.MustCompile(`[^0-9]`)
	nonAlnumStripper        = regexp.MustCompile(`[^A-Za-z0-9]`)
)

// TodayIST returns the current Indian Standard Time calendar date normalized to midnight UTC.
func TodayIST(now time.Time) time.Time {
	istNow := now.In(istLocation)
	return time.Date(istNow.Year(), istNow.Month(), istNow.Day(), 0, 0, 0, 0, time.UTC)
}

// ParseISODate parses a YYYY-MM-DD date string into a midnight-UTC calendar date.
func ParseISODate(raw string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	parsed, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return time.Time{}, fmt.Errorf("invalid date %q: expected YYYY-MM-DD", raw)
	}
	return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 0, 0, 0, 0, time.UTC), nil
}

// FormatISODate formats a calendar date as YYYY-MM-DD.
func FormatISODate(d time.Time) string {
	return d.Format("2006-01-02")
}

// CalculateOneYearExpiryDate applies the Indian motor insurance 1-year rule: Start + 1 year - 1 day.
// Example: 2026-04-01 -> 2027-03-31; leap-day 2024-02-29 -> 2025-02-28.
func CalculateOneYearExpiryDate(startDate time.Time) time.Time {
	normalized := time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 0, 0, 0, 0, time.UTC)
	return normalized.AddDate(1, 0, -1)
}

// SuggestNextNCBPercent computes the next IRDAI No Claim Bonus slab (0 -> 20 -> 25 -> 35 -> 45 -> 50).
// Resets to 0% if a claim was made, policy is Third-Party Only, or lapse exceeded 90 days.
func SuggestNextNCBPercent(currentNCB int, policyType string, claimTaken bool, daysLapsed int) int {
	if claimTaken || policyType == PolicyTypeTPOnly || daysLapsed > ncbGraceMaxDays {
		return 0
	}
	switch currentNCB {
	case 0:
		return 20
	case 20:
		return 25
	case 25:
		return 35
	case 35:
		return 45
	case 45, 50:
		return 50
	default:
		return 0
	}
}

// ClassifyRenewalUrgency calculates integer days remaining vs todayIST and assigns an Indian urgency bucket.
func ClassifyRenewalUrgency(expiryDate time.Time, todayDate time.Time) (daysRemaining int, urgencyBucket string) {
	exp := time.Date(expiryDate.Year(), expiryDate.Month(), expiryDate.Day(), 0, 0, 0, 0, time.UTC)
	today := time.Date(todayDate.Year(), todayDate.Month(), todayDate.Day(), 0, 0, 0, 0, time.UTC)
	daysRemaining = int(math.Round(exp.Sub(today).Hours() / 24))

	switch {
	case daysRemaining < -ncbGraceMaxDays:
		return daysRemaining, UrgencyLapsedNCBLost
	case daysRemaining < 0:
		return daysRemaining, UrgencyLapsedBreakIn
	case daysRemaining <= 7:
		return daysRemaining, Urgency7Days
	case daysRemaining <= 30:
		return daysRemaining, Urgency30Days
	default:
		return daysRemaining, UrgencyActive
	}
}

// NormalizeIndianMobile strips formatting and optional +91 / 0 prefixes, validating a 10-digit Indian mobile.
func NormalizeIndianMobile(raw string) (string, error) {
	digits := nonDigitStripper.ReplaceAllString(strings.TrimSpace(raw), "")
	if len(digits) == 12 && strings.HasPrefix(digits, "91") {
		digits = digits[2:]
	} else if len(digits) == 11 && strings.HasPrefix(digits, "0") {
		digits = digits[1:]
	}
	if !indianMobileDigitsRegex.MatchString(digits) {
		return "", errors.New("must be a valid 10-digit Indian mobile number")
	}
	return digits, nil
}

// NormalizeRegistrationNumber uppercases and strips separators ("mh-12 ab 1234" -> "MH12AB1234").
func NormalizeRegistrationNumber(raw string, isUnregisteredNew bool) (string, error) {
	cleaned := strings.ToUpper(nonAlnumStripper.ReplaceAllString(strings.TrimSpace(raw), ""))
	if cleaned == "" && isUnregisteredNew {
		return "NEW", nil
	}
	if !registrationCleanRegex.MatchString(cleaned) {
		return "", errors.New("registrationNumber must be 3 to 15 alphanumeric characters")
	}
	return cleaned, nil
}

// NormalizePolicyPremiumComponents zeroes out components that do not apply to the chosen policy type
// (SAOD has no Third-Party premium; TP_ONLY has no Own Damage premium).
func NormalizePolicyPremiumComponents(policyType string, ownDamageINR, thirdPartyINR float64) (float64, float64) {
	switch strings.ToUpper(strings.TrimSpace(policyType)) {
	case PolicyTypeSAOD:
		return roundPaise(ownDamageINR), 0
	case PolicyTypeTPOnly:
		return 0, roundPaise(thirdPartyINR)
	default:
		return roundPaise(ownDamageINR), roundPaise(thirdPartyINR)
	}
}

// ComputePremiumTotals computes Net, GST (default 18% unless overridden, e.g. 12% GCV TP), and Gross in INR.
// When only a positive grossOverride is supplied (e.g. Gross-only CSV row), Net and 18% GST are back-calculated
// cleanly so Net + GST == Gross always holds.
func ComputePremiumTotals(
	ownDamageINR float64,
	thirdPartyINR float64,
	gstOverride *float64,
	grossOverride *float64,
) (netINR float64, gstINR float64, grossINR float64, err error) {
	if ownDamageINR < 0 || thirdPartyINR < 0 {
		return 0, 0, 0, fmt.Errorf("%w: premium amounts cannot be negative", ErrInvalidPremium)
	}
	od := roundPaise(ownDamageINR)
	tp := roundPaise(thirdPartyINR)
	netINR = roundPaise(od + tp)

	if gstOverride != nil {
		if *gstOverride < 0 {
			return 0, 0, 0, fmt.Errorf("%w: gstAmountInr cannot be negative", ErrInvalidPremium)
		}
		if netINR > 0 && *gstOverride > netINR {
			return 0, 0, 0, fmt.Errorf("%w: gstAmountInr cannot exceed net premium", ErrInvalidPremium)
		}
		gstINR = roundPaise(*gstOverride)
	} else {
		gstINR = roundPaise(netINR * defaultGSTRate)
	}

	if grossOverride != nil {
		if *grossOverride < 0 {
			return 0, 0, 0, fmt.Errorf("%w: grossPremiumInr cannot be negative", ErrInvalidPremium)
		}
		grossINR = roundPaise(*grossOverride)
		if od == 0 && tp == 0 && grossINR > 0 && gstOverride == nil {
			netINR = roundPaise(grossINR / (1 + defaultGSTRate))
			gstINR = roundPaise(grossINR - netINR)
		}
	} else {
		grossINR = roundPaise(netINR + gstINR)
	}

	return netINR, gstINR, grossINR, nil
}

// ValidatePolicyPremium ensures every saved motor policy has positive, policy-type-consistent premium figures.
// When allowGrossOnly is true (CSV imports), a positive Gross Premium with back-calculated Net/GST is accepted.
func ValidatePolicyPremium(
	policyType string,
	od, tp, net, gst, gross float64,
	allowGrossOnly bool,
) error {
	if gross <= 0 || net <= 0 {
		return fmt.Errorf("%w: premium details are required (total must be greater than ₹0)", ErrInvalidPremium)
	}
	if gst < 0 {
		return fmt.Errorf("%w: gstAmountInr cannot be negative", ErrInvalidPremium)
	}
	if allowGrossOnly && od == 0 && tp == 0 {
		return nil
	}

	switch strings.ToUpper(strings.TrimSpace(policyType)) {
	case PolicyTypeSAOD:
		if od <= 0 {
			return fmt.Errorf("%w: Own Damage (OD) premium must be greater than ₹0 for Standalone OD policies", ErrInvalidPremium)
		}
	case PolicyTypeTPOnly:
		if tp <= 0 {
			return fmt.Errorf("%w: Third-Party (TP) premium must be greater than ₹0 for Third-Party Only policies", ErrInvalidPremium)
		}
	case PolicyTypeComprehensive:
		if od <= 0 || tp <= 0 {
			return fmt.Errorf("%w: both Own Damage (OD) and Third-Party (TP) premiums must be greater than ₹0 for Comprehensive policies", ErrInvalidPremium)
		}
	}
	return nil
}

// ExistingPolicyState captures the persisted type, dates, and premium figures needed to validate and recalculate partial policy updates.
type ExistingPolicyState struct {
	PolicyType           string
	PolicyStartDate      time.Time
	PolicyExpiryDate     time.Time
	ThirdPartyExpiryDate *time.Time
	OwnDamagePremiumINR  float64
	ThirdPartyPremiumINR float64
	NetPremiumINR        float64
	GSTAmountINR         float64
	GrossPremiumINR      float64
}

// ResolvedPolicyFinancials holds consistent, rounded premium values after merging an UpdatePolicyInput.
type ResolvedPolicyFinancials struct {
	Updated              bool
	OwnDamagePremiumINR  float64
	ThirdPartyPremiumINR float64
	NetPremiumINR        float64
	GSTAmountINR         float64
	GrossPremiumINR      float64
}

// ValidateMergedPolicyDates verifies policyStartDate <= policyExpiryDate and thirdPartyExpiryDate >= policyStartDate.
func ValidateMergedPolicyDates(existing ExistingPolicyState, input UpdatePolicyInput) error {
	finalStart := existing.PolicyStartDate
	if input.PolicyStartDate != nil {
		finalStart = *input.PolicyStartDate
	}
	finalExpiry := existing.PolicyExpiryDate
	if input.PolicyExpiryDate != nil {
		finalExpiry = *input.PolicyExpiryDate
	}
	if finalExpiry.Before(finalStart) {
		return ErrInvalidDateRange
	}

	var finalTP *time.Time
	if input.ClearTPExpiry {
		finalTP = nil
	} else if input.ThirdPartyExpiryDate != nil {
		finalTP = input.ThirdPartyExpiryDate
	} else {
		finalTP = existing.ThirdPartyExpiryDate
	}
	if finalTP != nil && finalTP.Before(finalStart) {
		return ErrInvalidDateRange
	}
	return nil
}

// ResolveUpdatedPolicyFinancials merges partial premium edits against the current row,
// normalizes OD/TP for the effective policy type, recalculates Net/GST/Gross, and enforces positive premiums.
func ResolveUpdatedPolicyFinancials(existing ExistingPolicyState, input UpdatePolicyInput) (ResolvedPolicyFinancials, error) {
	finalPolicyType := existing.PolicyType
	policyTypeChanged := false
	if input.PolicyType != nil && strings.TrimSpace(*input.PolicyType) != "" {
		finalPolicyType = strings.ToUpper(strings.TrimSpace(*input.PolicyType))
		policyTypeChanged = finalPolicyType != strings.ToUpper(strings.TrimSpace(existing.PolicyType))
	}

	hasFinancialEdit := input.OwnDamagePremiumINR != nil ||
		input.ThirdPartyPremiumINR != nil ||
		input.NetPremiumINR != nil ||
		input.GSTAmountINR != nil ||
		input.GrossPremiumINR != nil ||
		policyTypeChanged
	if !hasFinancialEdit {
		return ResolvedPolicyFinancials{Updated: false}, nil
	}

	od := existing.OwnDamagePremiumINR
	if input.OwnDamagePremiumINR != nil {
		od = *input.OwnDamagePremiumINR
	}
	tp := existing.ThirdPartyPremiumINR
	if input.ThirdPartyPremiumINR != nil {
		tp = *input.ThirdPartyPremiumINR
	}
	od, tp = NormalizePolicyPremiumComponents(finalPolicyType, od, tp)

	// If caller supplies explicit GST, use it; if OD/TP or policy type changed without explicit GST,
	// auto-compute 18%; otherwise preserve existing GST when only Gross or Net was adjusted.
	var gstOverride *float64
	if input.GSTAmountINR != nil {
		gstOverride = input.GSTAmountINR
	} else if input.OwnDamagePremiumINR == nil && input.ThirdPartyPremiumINR == nil && !policyTypeChanged {
		existingGST := existing.GSTAmountINR
		gstOverride = &existingGST
	}

	netINR, gstINR, grossINR, err := ComputePremiumTotals(od, tp, gstOverride, input.GrossPremiumINR)
	if err != nil {
		return ResolvedPolicyFinancials{}, err
	}
	// Honor an explicit NetPremiumINR override when OD/TP were not supplied directly.
	if input.NetPremiumINR != nil && input.OwnDamagePremiumINR == nil && input.ThirdPartyPremiumINR == nil {
		if *input.NetPremiumINR < 0 {
			return ResolvedPolicyFinancials{}, fmt.Errorf("%w: netPremiumInr cannot be negative", ErrInvalidPremium)
		}
		netINR = roundPaise(*input.NetPremiumINR)
		if input.GrossPremiumINR == nil {
			grossINR = roundPaise(netINR + gstINR)
		}
	}

	if err := ValidatePolicyPremium(finalPolicyType, od, tp, netINR, gstINR, grossINR, false); err != nil {
		return ResolvedPolicyFinancials{}, err
	}

	return ResolvedPolicyFinancials{
		Updated:              true,
		OwnDamagePremiumINR:  od,
		ThirdPartyPremiumINR: tp,
		NetPremiumINR:        netINR,
		GSTAmountINR:         gstINR,
		GrossPremiumINR:      grossINR,
	}, nil
}

// odOnlyAddonKeys lists Own-Damage-only Indian motor add-ons that are not valid on a TP_ONLY policy.
var odOnlyAddonKeys = map[string]struct{}{
	"zero dep":                        {},
	"zero depreciation":               {},
	"depreciation waiver":             {},
	"engine protect":                  {},
	"rsa":                             {},
	"roadside assistance":             {},
	"rti":                             {},
	"return to invoice":               {},
	"return to invoice (rti)":         {},
	"consumables":                     {},
	"key cover":                       {},
	"key replacement":                 {},
	"tyre & rim protect":              {},
	"tyre protect":                    {},
	"rim damage cover":                {},
	"ncb protect":                     {},
	"loss of personal belongings":     {},
	"imt-23":                          {},
	"imt 23":                          {},
	"battery & charger protect":       {},
	"ev motor & cable cover":          {},
	"daily allowance":                 {},
	"emi protector":                   {},
	"hydrostatic lock":                {},
	"windshield / glass cover":        {},
	"outstation emergency cover":      {},
	"emergency transport & hotel":     {},
	"repair of glass, fiber & plastic": {},
	"pay as you drive (payd)":         {},
	"towing charges":                  {},
}

// FilterAddonsForPolicyType strips OD-only add-ons when policyType is TP_ONLY while preserving
// TP-valid riders (CPA Cover, Paid Driver, Unnamed Passenger, CNG/LPG Kit TP, and custom TP endorsements).
func FilterAddonsForPolicyType(policyType string, addons []string) []string {
	if len(addons) == 0 {
		return []string{}
	}
	if strings.ToUpper(strings.TrimSpace(policyType)) != PolicyTypeTPOnly {
		out := make([]string, len(addons))
		copy(out, addons)
		return out
	}
	filtered := make([]string, 0, len(addons))
	for _, tag := range addons {
		key := strings.ToLower(strings.TrimSpace(tag))
		if key == "" {
			continue
		}
		if _, isOdOnly := odOnlyAddonKeys[key]; isOdOnly {
			continue
		}
		filtered = append(filtered, strings.TrimSpace(tag))
	}
	return filtered
}

// NormalizeAddons cleans, deduplicates, and caps policy add-on tags.
func NormalizeAddons(addons []string) ([]string, error) {
	if len(addons) > maxAddonsPerItem {
		return nil, fmt.Errorf("at most %d add-ons are allowed", maxAddonsPerItem)
	}
	seen := make(map[string]struct{}, len(addons))
	cleaned := make([]string, 0, len(addons))
	for _, rawTag := range addons {
		tag := strings.TrimSpace(rawTag)
		if tag == "" {
			continue
		}
		if len([]rune(tag)) > maxAddonLength {
			return nil, fmt.Errorf("add-on %q exceeds %d characters", tag, maxAddonLength)
		}
		lowerKey := strings.ToLower(tag)
		if _, dup := seen[lowerKey]; dup {
			continue
		}
		seen[lowerKey] = struct{}{}
		cleaned = append(cleaned, tag)
	}
	return cleaned, nil
}

func IsValidVehicleCategory(category string) bool {
	switch category {
	case VehicleCategory2W, VehicleCategory4WPrivate, VehicleCategoryGCV, VehicleCategoryPCV, VehicleCategoryMiscD:
		return true
	default:
		return false
	}
}

// IsValidVehicleSubtype validates a non-empty or empty vehicle subtype token.
func IsValidVehicleSubtype(subtype string) bool {
	switch subtype {
	case "", VehicleSubtypeBike, VehicleSubtypeScooter,
		VehicleSubtypeTaxi, VehicleSubtypeAuto, VehicleSubtypeBus,
		VehicleSubtypeTractor, VehicleSubtypeJCB:
		return true
	default:
		return false
	}
}

// NormalizeVehicleSubtype normalizes and validates vehicleSubtype against vehicleCategory.
// Empty string is always allowed (falls back to automatic detection); categories without subtypes normalize to "".
func NormalizeVehicleSubtype(category, rawSubtype string) (string, error) {
	sub := strings.ToUpper(strings.TrimSpace(rawSubtype))
	if sub == "" {
		return "", nil
	}
	switch category {
	case VehicleCategory2W:
		if sub == VehicleSubtypeBike || sub == VehicleSubtypeScooter {
			return sub, nil
		}
		return "", errors.New("vehicleSubtype for 2W must be BIKE or SCOOTER")
	case VehicleCategoryPCV:
		if sub == VehicleSubtypeTaxi || sub == VehicleSubtypeAuto || sub == VehicleSubtypeBus {
			return sub, nil
		}
		return "", errors.New("vehicleSubtype for PCV must be TAXI, AUTO, or BUS")
	case VehicleCategoryMiscD:
		if sub == VehicleSubtypeTractor || sub == VehicleSubtypeJCB {
			return sub, nil
		}
		return "", errors.New("vehicleSubtype for MISC_D must be TRACTOR or JCB")
	case VehicleCategory4WPrivate, VehicleCategoryGCV:
		return "", nil
	default:
		return "", errors.New("invalid vehicleCategory")
	}
}

func IsValidFuelType(fuel string) bool {
	switch fuel {
	case FuelTypePetrol, FuelTypeDiesel, FuelTypeCNG, FuelTypeEV, FuelTypeHybrid, FuelTypeLPG:
		return true
	default:
		return false
	}
}

func IsValidPolicyType(policyType string) bool {
	switch policyType {
	case PolicyTypeComprehensive, PolicyTypeSAOD, PolicyTypeTPOnly:
		return true
	default:
		return false
	}
}

func IsValidNCBSlab(ncb int) bool {
	switch ncb {
	case 0, 20, 25, 35, 45, 50:
		return true
	default:
		return false
	}
}

func IsValidRenewalStatus(status string) bool {
	switch status {
	case RenewalStatusActive, RenewalStatusPending, RenewalStatusContacted, RenewalStatusQuoteSent, RenewalStatusRenewed, RenewalStatusLost:
		return true
	default:
		return false
	}
}

// PolicyTypeSupersedes reports whether a newer policy of newerType supersedes an earlier policy of olderType
// on the same vehicle. Concurrent SAOD + TP_ONLY policies remain independent under Indian motor rules.
func PolicyTypeSupersedes(newerType, olderType string) bool {
	if (newerType == PolicyTypeSAOD && olderType == PolicyTypeTPOnly) ||
		(newerType == PolicyTypeTPOnly && olderType == PolicyTypeSAOD) {
		return false
	}
	return true
}

// NormalizeClientFilter sanitizes client directory segment, sort, and search inputs
// to safe whitelisted values.
func NormalizeClientFilter(filter ClientFilter) ClientFilter {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.SubAgent = strings.TrimSpace(filter.SubAgent)

	switch strings.ToLower(strings.TrimSpace(filter.Segment)) {
	case "action_needed", "fleet", "needs_setup":
		filter.Segment = strings.ToLower(strings.TrimSpace(filter.Segment))
	default:
		filter.Segment = "all"
	}

	switch strings.ToLower(strings.TrimSpace(filter.Sort)) {
	case "expiry_asc", "premium_desc", "name_asc":
		filter.Sort = strings.ToLower(strings.TrimSpace(filter.Sort))
	default:
		filter.Sort = "recent"
	}

	return filter
}

// NormalizeCompactSearch strips spaces and hyphens so formatted RC inputs like "DL 10 AJ"
// match normalized database registration numbers ("DL10AJ1001").
func NormalizeCompactSearch(raw string) string {
	return nonAlnumStripper.ReplaceAllString(strings.TrimSpace(raw), "")
}

func roundPaise(amount float64) float64 {
	return math.Round(amount*100) / 100
}
