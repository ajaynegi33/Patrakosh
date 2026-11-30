package motor

import (
	"testing"
)

func TestParseFlexibleIndianDateFormats(t *testing.T) {
	cases := []struct {
		raw  string
		want string
	}{
		{"15/12/2026", "2026-12-15"},
		{"5/4/2026", "2026-04-05"},
		{"15-Dec-2026", "2026-12-15"},
		{"05-04-26", "2026-04-05"},
		{"2026-12-15", "2026-12-15"},
	}

	for _, tc := range cases {
		got, err := ParseFlexibleIndianDate(tc.raw)
		if err != nil {
			t.Fatalf("ParseFlexibleIndianDate(%q) failed: %v", tc.raw, err)
		}
		if FormatISODate(got) != tc.want {
			t.Errorf("raw=%q: got %s, want %s", tc.raw, FormatISODate(got), tc.want)
		}
	}
}

func TestParseMotorCSVIndianExcelNormalizationAndRowErrors(t *testing.T) {
	// Includes UTF-8 BOM, flexible Indian headers, ₹ commas, expiry-only row, aliases, and one bad row.
	sampleCSV := "\uFEFFCustomer Name,Phone,Vehicle No.,Category,Model,Insurer,Cover Type,Expiry Date,NCB,Premium,Remarks\n" +
		"Rahul Sharma,+91 98112-45678,dl-8c af 4921,Car,Hyundai Creta,HDFC ERGO,Package,15/12/2026,25%,\"₹16,480.00\",Call after 6 PM\n" +
		"Priya Nair,9845011223,KA01MJ7720,Scooter,Honda Activa 6G,Go Digit,OD,05-Dec-2026,35%,1690,UPI renewal\n" +
		"Bad Mobile Row,1234567890,MH12AB1111,Truck,Tata Ace,New India,TP,2026-11-30,0,12000,\n"

	validRows, rowErrors, totalRows, err := ParseMotorCSV(sampleCSV)
	if err != nil {
		t.Fatalf("ParseMotorCSV failed: %v", err)
	}
	if totalRows != 3 || len(validRows) != 2 || len(rowErrors) != 1 {
		t.Fatalf("expected 3 total / 2 valid / 1 error, got total=%d valid=%d errors=%d (%+v)",
			totalRows, len(validRows), len(rowErrors), rowErrors)
	}

	first := validRows[0]
	if first.MobileNumber != "9811245678" ||
		first.RegistrationNumber != "DL8CAF4921" ||
		first.VehicleCategory != VehicleCategory4WPrivate ||
		first.PolicyType != PolicyTypeComprehensive ||
		first.PolicyStartDate != "2025-12-16" ||
		first.PolicyExpiryDate != "2026-12-15" ||
		first.NoClaimBonusPercent != 25 ||
		first.GrossPremiumINR != 16480 {
		t.Fatalf("unexpected normalized first row: %+v", first)
	}

	second := validRows[1]
	if second.VehicleCategory != VehicleCategory2W || second.PolicyType != PolicyTypeSAOD {
		t.Fatalf("expected 2W + SAOD aliases, got %s + %s", second.VehicleCategory, second.PolicyType)
	}

	if rowErrors[0].RowNumber != 4 {
		t.Fatalf("expected error on CSV row 4, got row %d", rowErrors[0].RowNumber)
	}
}
