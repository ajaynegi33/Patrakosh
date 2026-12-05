package motor

import "time"

// Consistent backend field length caps shared with future frontend form maxLength attributes (/break-ui).
const (
	MaxFullNameLength      = 120
	MaxCityLength          = 80
	MaxAddressLength       = 300
	MaxSubAgentNameLength  = 100
	MaxNotesLength         = 1000
	MaxMakeAndModelLength  = 120
	MaxEngineChassisLength = 40
	MaxFinancerLength      = 120
	MaxInsurerNameLength   = 100
	MaxPolicyNumberLength  = 64

	DefaultPageLimit = 25
	MaxPageLimit     = 100
	MaxOmniboxItems  = 10
)

type Client struct {
	ID             string    `json:"id"`
	FullName       string    `json:"fullName"`
	MobileNumber   string    `json:"mobileNumber"`
	WhatsAppNumber *string   `json:"whatsappNumber,omitempty"`
	City           string    `json:"city"`
	Address        string    `json:"address"`
	SubAgentName   string    `json:"subAgentName"`
	Notes          string    `json:"notes"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

type ClientVehiclePreview struct {
	ID                 string `json:"id"`
	RegistrationNumber string `json:"registrationNumber"`
	IsUnregisteredNew  bool   `json:"isUnregisteredNew"`
	VehicleCategory    string `json:"vehicleCategory"`
	VehicleSubtype     string `json:"vehicleSubtype"`
	FuelType           string `json:"fuelType"`
	MakeAndModel       string `json:"makeAndModel"`
}

type ClientListItem struct {
	Client
	VehicleCount         int                    `json:"vehicleCount"`
	ActivePolicyCount    int                    `json:"activePolicyCount"`
	LapsedPolicyCount    int                    `json:"lapsedPolicyCount"`
	ExpiringSoonCount    int                    `json:"expiringSoonCount"`
	NearestExpiryDate    *string                `json:"nearestExpiryDate,omitempty"`
	DaysToNearestExpiry  *int                   `json:"daysToNearestExpiry,omitempty"`
	NearestUrgencyBucket string                 `json:"nearestUrgencyBucket,omitempty"`
	TotalBookPremiumINR  float64                `json:"totalBookPremiumInr"`
	DocumentCount        int                    `json:"documentCount"`
	VehiclePreviews      []ClientVehiclePreview `json:"vehiclePreviews"`
}

type ClientDirectorySummary struct {
	TotalClients      int `json:"totalClients"`
	ActionNeededCount int `json:"actionNeededCount"`
	FleetCount        int `json:"fleetCount"`
	NeedsSetupCount   int `json:"needsSetupCount"`
}

type Vehicle struct {
	ID                    string    `json:"id"`
	ClientID              string    `json:"clientId"`
	RegistrationNumber    string    `json:"registrationNumber"`
	IsUnregisteredNew     bool      `json:"isUnregisteredNew"`
	VehicleCategory       string    `json:"vehicleCategory"`
	VehicleSubtype        string    `json:"vehicleSubtype"`
	MakeAndModel          string    `json:"makeAndModel"`
	FuelType              string    `json:"fuelType"`
	ManufacturingYear     *int      `json:"manufacturingYear,omitempty"`
	EngineNumber          string    `json:"engineNumber"`
	ChassisNumber         string    `json:"chassisNumber"`
	HypothecationFinancer string    `json:"hypothecationFinancer"`
	CreatedAt             time.Time `json:"createdAt"`
	UpdatedAt             time.Time `json:"updatedAt"`
}

type Policy struct {
	ID                     string     `json:"id"`
	VehicleID              string     `json:"vehicleId"`
	PreviousPolicyID       *string    `json:"previousPolicyId,omitempty"`
	InsurerName            string     `json:"insurerName"`
	PolicyNumber           string     `json:"policyNumber"`
	PolicyType             string     `json:"policyType"`
	PolicyStartDate        string     `json:"policyStartDate"`
	PolicyExpiryDate       string     `json:"policyExpiryDate"`
	ThirdPartyExpiryDate   *string    `json:"thirdPartyExpiryDate,omitempty"`
	InsuredDeclaredValue   float64    `json:"insuredDeclaredValueInr"`
	NoClaimBonusPercent    int        `json:"noClaimBonusPercent"`
	ClaimTakenPreviousYear bool       `json:"claimTakenPreviousYear"`
	Addons                 []string   `json:"addons"`
	OwnDamagePremiumINR    float64    `json:"ownDamagePremiumInr"`
	ThirdPartyPremiumINR   float64    `json:"thirdPartyPremiumInr"`
	NetPremiumINR          float64    `json:"netPremiumInr"`
	GSTAmountINR           float64    `json:"gstAmountInr"`
	GrossPremiumINR        float64    `json:"grossPremiumInr"`
	RenewalStatus          string     `json:"renewalStatus"`
	NextFollowupDate       *string    `json:"nextFollowupDate,omitempty"`
	LastWhatsAppRemindedAt *time.Time `json:"lastWhatsappRemindedAt,omitempty"`
	FollowupNotes          string     `json:"followupNotes"`
	DaysRemaining          int        `json:"daysRemaining"`
	UrgencyBucket          string     `json:"urgencyBucket"`
	SuggestedNextNCB       int        `json:"suggestedNextNcbPercent"`
	CreatedAt              time.Time  `json:"createdAt"`
	UpdatedAt              time.Time  `json:"updatedAt"`
}

type VehicleWithLatestPolicy struct {
	Vehicle
	LatestPolicy   *Policy  `json:"latestPolicy,omitempty"`
	ActivePolicies []Policy `json:"activePolicies"`
}

type ClientDetail struct {
	Client
	Vehicles      []VehicleWithLatestPolicy `json:"vehicles"`
	DocumentCount int                       `json:"documentCount"`
}

type VehicleDetail struct {
	Vehicle
	Client        Client   `json:"client"`
	Policies      []Policy `json:"policies"`
	DocumentCount int      `json:"documentCount"`
}

type PolicyDetail struct {
	Policy
	Vehicle Vehicle `json:"vehicle"`
	Client  Client  `json:"client"`
}

type RenewalQueueItem struct {
	Policy
	VehicleRegistrationNumber string  `json:"vehicleRegistrationNumber"`
	IsUnregisteredNew         bool    `json:"isUnregisteredNew"`
	VehicleCategory           string  `json:"vehicleCategory"`
	VehicleSubtype            string  `json:"vehicleSubtype"`
	MakeAndModel              string  `json:"makeAndModel"`
	FuelType                  string  `json:"fuelType"`
	ClientID                  string  `json:"clientId"`
	ClientFullName            string  `json:"clientFullName"`
	ClientMobileNumber        string  `json:"clientMobileNumber"`
	ClientWhatsAppNumber      *string `json:"clientWhatsappNumber,omitempty"`
	SubAgentName              string  `json:"subAgentName"`
}

type CategoryBreakdown struct {
	TwoWheeler int `json:"2W"`
	PrivateCar int `json:"4W_PRIVATE"`
	GCV        int `json:"GCV"`
	PCV        int `json:"PCV"`
	MiscD      int `json:"MISC_D"`
}

type DashboardSummary struct {
	AsOfDateIST                   string            `json:"asOfDateIst"`
	TotalClients                  int               `json:"totalClients"`
	TotalVehicles                 int               `json:"totalVehicles"`
	ActivePolicies                int               `json:"activePolicies"`
	ExpiringIn7DaysCount          int               `json:"expiringIn7DaysCount"`
	ExpiringIn8To30DaysCount      int               `json:"expiringIn8To30DaysCount"`
	LapsedBreakInCount            int               `json:"lapsedBreakInCount"`
	LapsedExpiredCount            int               `json:"lapsedExpiredCount"`
	FollowupsDueTodayCount        int               `json:"followupsDueTodayCount"`
	CurrentMonthRenewalPipeline   float64           `json:"currentMonthRenewalPipelineInr"`
	CurrentMonthRenewedCount      int               `json:"currentMonthRenewedCount"`
	CurrentMonthPendingCount      int               `json:"currentMonthPendingCount"`
	ActiveCategoryBreakdown       CategoryBreakdown `json:"activeCategoryBreakdown"`
}

type OmniboxMatch struct {
	EntityType string `json:"entityType"` // CLIENT | VEHICLE | POLICY
	EntityID   string `json:"entityId"`
	Title      string `json:"title"`
	Subtitle   string `json:"subtitle"`
	ClientID   string `json:"clientId"`
	VehicleID  string `json:"vehicleId,omitempty"`
}

type ClientQuickMatch struct {
	ID           string `json:"id"`
	FullName     string `json:"fullName"`
	MobileNumber string `json:"mobileNumber"`
	City         string `json:"city"`
	SubAgentName string `json:"subAgentName"`
	VehicleCount int    `json:"vehicleCount"`
}

type ClientFilter struct {
	Search   string
	SubAgent string
	Segment  string // all | action_needed | fleet | needs_setup
	Sort     string // recent | expiry_asc | premium_desc | name_asc
	Limit    int
	Offset   int
}

type RenewalFilter struct {
	Window   string // all | 7d | 30d | lapsed | break_in | followup_today
	Category string
	Insurer  string
	Status   string
	SubAgent string
	Search   string
	FromDate *time.Time
	ToDate   *time.Time
	Limit    int
	Offset   int
}

type ExportRenewalsFilter struct {
	FromDate *time.Time
	ToDate   *time.Time
	Status   string
}

type CreateClientInput struct {
	FullName       string
	MobileNumber   string
	WhatsAppNumber *string
	City           string
	Address        string
	SubAgentName   string
	Notes          string
	CreatedByUser  string
}

type UpdateClientInput struct {
	FullName       *string
	MobileNumber   *string
	WhatsAppNumber *string
	ClearWhatsApp  bool
	City           *string
	Address        *string
	SubAgentName   *string
	Notes          *string
}

type CreateVehicleInput struct {
	ClientID              string
	RegistrationNumber    string
	IsUnregisteredNew     bool
	VehicleCategory       string
	VehicleSubtype        string
	MakeAndModel          string
	FuelType              string
	ManufacturingYear     *int
	EngineNumber          string
	ChassisNumber         string
	HypothecationFinancer string
}

type UpdateVehicleInput struct {
	RegistrationNumber    *string
	IsUnregisteredNew     *bool
	VehicleCategory       *string
	VehicleSubtype        *string
	MakeAndModel          *string
	FuelType              *string
	ManufacturingYear     *int
	ClearManufacturingYr  bool
	EngineNumber          *string
	ChassisNumber         *string
	HypothecationFinancer *string
}

type CreatePolicyInput struct {
	VehicleID              string
	PreviousPolicyID       *string
	InsurerName            string
	PolicyNumber           string
	PolicyType             string
	PolicyStartDate        time.Time
	PolicyExpiryDate       time.Time
	ThirdPartyExpiryDate   *time.Time
	InsuredDeclaredValue   float64
	NoClaimBonusPercent    int
	ClaimTakenPreviousYear bool
	Addons                 []string
	OwnDamagePremiumINR    float64
	ThirdPartyPremiumINR   float64
	NetPremiumINR          float64
	GSTAmountINR           float64
	GrossPremiumINR        float64
	RenewalStatus          string
	NextFollowupDate       *time.Time
	FollowupNotes          string
	CreatedByUser          string
}

type UpdatePolicyInput struct {
	InsurerName            *string
	PolicyNumber           *string
	PolicyType             *string
	PolicyStartDate        *time.Time
	PolicyExpiryDate       *time.Time
	ThirdPartyExpiryDate   *time.Time
	ClearTPExpiry          bool
	InsuredDeclaredValue   *float64
	NoClaimBonusPercent    *int
	ClaimTakenPreviousYear *bool
	Addons                 []string
	HasAddons              bool
	OwnDamagePremiumINR    *float64
	ThirdPartyPremiumINR   *float64
	NetPremiumINR          *float64
	GSTAmountINR           *float64
	GrossPremiumINR        *float64
	RenewalStatus          *string
	NextFollowupDate       *time.Time
	ClearFollowupDate      bool
	FollowupNotes          *string
}

type UpdateFollowupInput struct {
	RenewalStatus        *string
	NextFollowupDate     *time.Time
	ClearFollowupDate    bool
	FollowupNotes        *string
	MarkWhatsAppReminded bool
}

type RenewPolicyInput struct {
	InsurerName            *string
	PolicyNumber           string
	PolicyType             *string
	PolicyStartDate        *time.Time
	PolicyExpiryDate       *time.Time
	ThirdPartyExpiryDate   *time.Time
	InsuredDeclaredValue   *float64
	NoClaimBonusPercent    *int
	ClaimTakenPreviousYear bool
	Addons                 []string
	HasAddons              bool
	OwnDamagePremiumINR    float64
	ThirdPartyPremiumINR   float64
	GSTOverride            *float64
	GrossOverride          *float64
	FollowupNotes          string
	CreatedByUser          string
}

type PolicyAddonSuggestions struct {
	InsurerAddons []string `json:"insurerAddons"`
	AgencyAddons  []string `json:"agencyAddons"`
}
