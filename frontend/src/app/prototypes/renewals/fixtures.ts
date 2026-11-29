export type PrototypeDatasetKey = "demo" | "worst" | "empty";

export interface PrototypeRenewalItem {
  id: string;
  vehicleId: string;
  clientId: string;
  vehicleRegistrationNumber: string;
  isUnregisteredNew: boolean;
  vehicleCategory: "2W" | "4W_PRIVATE" | "GCV" | "PCV" | "MISC_D";
  makeAndModel: string;
  clientFullName: string;
  clientMobileNumber: string;
  clientWhatsappNumber?: string | null;
  subAgentName: string;
  insurerName: string;
  policyNumber: string;
  policyType: "COMPREHENSIVE" | "SAOD" | "TP_ONLY";
  policyStartDate: string;
  policyExpiryDate: string;
  thirdPartyExpiryDate?: string | null;
  insuredDeclaredValueInr: number;
  noClaimBonusPercent: number;
  suggestedNextNcbPercent: number;
  claimTakenPreviousYear: boolean;
  addons: string[];
  grossPremiumInr: number;
  renewalStatus: "ACTIVE" | "PENDING" | "CONTACTED" | "QUOTE_SENT" | "RENEWED" | "LOST";
  nextFollowupDate?: string | null;
  lastWhatsappRemindedAt?: string | null;
  followupNotes: string;
  daysRemaining: number;
  urgencyBucket: "LAPSED_NCB_LOST" | "LAPSED_BREAK_IN" | "URGENT_7D" | "UPCOMING_30D" | "ACTIVE";
  documentCount: number;
}

export interface PrototypeDashboardSummary {
  totalClients: number;
  totalVehicles: number;
  activePolicies: number;
  expiringIn7DaysCount: number;
  expiringIn8To30DaysCount: number;
  lapsedBreakInCount: number;
  followupsDueTodayCount: number;
  currentMonthRenewalPipelineInr: number;
  currentMonthRenewedCount: number;
  currentMonthPendingCount: number;
}

export interface PrototypeDataset {
  summary: PrototypeDashboardSummary;
  items: PrototypeRenewalItem[];
}

export const PROTOTYPE_DATASETS: Record<PrototypeDatasetKey, PrototypeDataset> = {
  demo: {
    summary: {
      totalClients: 284,
      totalVehicles: 342,
      activePolicies: 318,
      expiringIn7DaysCount: 9,
      expiringIn8To30DaysCount: 24,
      lapsedBreakInCount: 4,
      followupsDueTodayCount: 6,
      currentMonthRenewalPipelineInr: 486500,
      currentMonthRenewedCount: 19,
      currentMonthPendingCount: 14,
    },
    items: [
      {
        id: "pol-1",
        vehicleId: "veh-1",
        clientId: "cli-1",
        vehicleRegistrationNumber: "DL8CAF4921",
        isUnregisteredNew: false,
        vehicleCategory: "4W_PRIVATE",
        makeAndModel: "Hyundai Creta SX (O) Diesel",
        clientFullName: "Rahul Sharma",
        clientMobileNumber: "9811245678",
        clientWhatsappNumber: "9811245678",
        subAgentName: "Ramesh POSP",
        insurerName: "HDFC ERGO",
        policyNumber: "2311204958120300",
        policyType: "SAOD",
        policyStartDate: "2025-12-03",
        policyExpiryDate: "2026-12-02",
        thirdPartyExpiryDate: "2028-12-02",
        insuredDeclaredValueInr: 1140000,
        noClaimBonusPercent: 25,
        suggestedNextNcbPercent: 35,
        claimTakenPreviousYear: false,
        addons: ["Zero Dep", "Engine Protect", "RSA"],
        grossPremiumInr: 16480,
        renewalStatus: "QUOTE_SENT",
        nextFollowupDate: "2026-11-29",
        lastWhatsappRemindedAt: "2026-11-27T11:30:00Z",
        followupNotes: "Sent HDFC & ICICI quotes on WhatsApp; asked to call after 6 PM.",
        daysRemaining: 3,
        urgencyBucket: "URGENT_7D",
        documentCount: 4,
      },
      {
        id: "pol-2",
        vehicleId: "veh-2",
        clientId: "cli-2",
        vehicleRegistrationNumber: "MH12TR8841",
        isUnregisteredNew: false,
        vehicleCategory: "GCV",
        makeAndModel: "Tata Ace Gold Diesel",
        clientFullName: "Suresh Kulkarni",
        clientMobileNumber: "9820155443",
        clientWhatsappNumber: "9820155443",
        subAgentName: "Direct",
        insurerName: "New India Assurance",
        policyNumber: "16090031250100044219",
        policyType: "COMPREHENSIVE",
        policyStartDate: "2025-11-26",
        policyExpiryDate: "2026-11-25",
        thirdPartyExpiryDate: null,
        insuredDeclaredValueInr: 420000,
        noClaimBonusPercent: 20,
        suggestedNextNcbPercent: 25,
        claimTakenPreviousYear: false,
        addons: ["IMT-23", "CPA Cover"],
        grossPremiumInr: 21850,
        renewalStatus: "PENDING",
        nextFollowupDate: "2026-11-29",
        lastWhatsappRemindedAt: null,
        followupNotes: "Policy lapsed 4 days ago — break-in inspection video needed.",
        daysRemaining: -4,
        urgencyBucket: "LAPSED_BREAK_IN",
        documentCount: 5,
      },
      {
        id: "pol-3",
        vehicleId: "veh-3",
        clientId: "cli-3",
        vehicleRegistrationNumber: "KA01MJ7720",
        isUnregisteredNew: false,
        vehicleCategory: "2W",
        makeAndModel: "Honda Activa 6G Deluxe",
        clientFullName: "Priya Nair",
        clientMobileNumber: "9845011223",
        clientWhatsappNumber: "9845011223",
        subAgentName: "Direct",
        insurerName: "Go Digit",
        policyNumber: "D112093481",
        policyType: "COMPREHENSIVE",
        policyStartDate: "2025-12-06",
        policyExpiryDate: "2026-12-05",
        thirdPartyExpiryDate: null,
        insuredDeclaredValueInr: 58000,
        noClaimBonusPercent: 35,
        suggestedNextNcbPercent: 45,
        claimTakenPreviousYear: false,
        addons: ["Zero Dep", "RSA"],
        grossPremiumInr: 1690,
        renewalStatus: "CONTACTED",
        nextFollowupDate: "2026-12-01",
        lastWhatsappRemindedAt: "2026-11-28T09:15:00Z",
        followupNotes: "Confirmed renewal; will pay via UPI tomorrow morning.",
        daysRemaining: 6,
        urgencyBucket: "URGENT_7D",
        documentCount: 3,
      },
      {
        id: "pol-4",
        vehicleId: "veh-4",
        clientId: "cli-4",
        vehicleRegistrationNumber: "GJ01KQ3319",
        isUnregisteredNew: false,
        vehicleCategory: "4W_PRIVATE",
        makeAndModel: "Maruti Swift ZXi Petrol",
        clientFullName: "Harsh Patel",
        clientMobileNumber: "9898123450",
        clientWhatsappNumber: "9898123450",
        subAgentName: "Ankit POSP",
        insurerName: "ICICI Lombard",
        policyNumber: "3001/299184721/00/000",
        policyType: "COMPREHENSIVE",
        policyStartDate: "2025-12-16",
        policyExpiryDate: "2026-12-15",
        thirdPartyExpiryDate: null,
        insuredDeclaredValueInr: 585000,
        noClaimBonusPercent: 45,
        suggestedNextNcbPercent: 50,
        claimTakenPreviousYear: false,
        addons: ["Zero Dep", "Consumables", "Key Cover"],
        grossPremiumInr: 11240,
        renewalStatus: "ACTIVE",
        nextFollowupDate: "2026-12-05",
        lastWhatsappRemindedAt: null,
        followupNotes: "Clean record — eligible for max 50% NCB this year.",
        daysRemaining: 16,
        urgencyBucket: "UPCOMING_30D",
        documentCount: 4,
      },
      {
        id: "pol-5",
        vehicleId: "veh-5",
        clientId: "cli-5",
        vehicleRegistrationNumber: "HR26DQ1092",
        isUnregisteredNew: false,
        vehicleCategory: "PCV",
        makeAndModel: "Maruti Ertiga Tour M CNG",
        clientFullName: "Manoj Yadav",
        clientMobileNumber: "9810987654",
        clientWhatsappNumber: null,
        subAgentName: "Direct",
        insurerName: "Bajaj Allianz",
        policyNumber: "OG-26-1104-1803-00019284",
        policyType: "TP_ONLY",
        policyStartDate: "2025-12-22",
        policyExpiryDate: "2026-12-21",
        thirdPartyExpiryDate: null,
        insuredDeclaredValueInr: 0,
        noClaimBonusPercent: 0,
        suggestedNextNcbPercent: 0,
        claimTakenPreviousYear: false,
        addons: ["LL to Paid Driver", "Passenger Cover"],
        grossPremiumInr: 9820,
        renewalStatus: "PENDING",
        nextFollowupDate: null,
        lastWhatsappRemindedAt: null,
        followupNotes: "Permit & fitness certificate also due next month.",
        daysRemaining: 22,
        urgencyBucket: "UPCOMING_30D",
        documentCount: 6,
      },
    ],
  },

  // /break-ui realistic Indian worst-case dataset
  worst: {
    summary: {
      totalClients: 14820,
      totalVehicles: 21495,
      activePolicies: 19842,
      expiringIn7DaysCount: 1,
      expiringIn8To30DaysCount: 1284,
      lapsedBreakInCount: 312,
      followupsDueTodayCount: 1,
      currentMonthRenewalPipelineInr: 12485905.5,
      currentMonthRenewedCount: 1,
      currentMonthPendingCount: 1284,
    },
    items: [
      {
        id: "worst-1",
        vehicleId: "w-veh-1",
        clientId: "w-cli-1",
        vehicleRegistrationNumber: "TN09CH9999",
        isUnregisteredNew: false,
        vehicleCategory: "GCV",
        makeAndModel: "BharatBenz 5528TT Prime Mover 18-Wheeler Heavy Commercial Fleet Tractor",
        clientFullName: "Venkatasubramanian Balasubramanyam-Chattopadhyay",
        clientMobileNumber: "9840123456",
        clientWhatsappNumber: "9840123456",
        subAgentName: "Sri Venkateswara Commercial Fleet Insurance Associates Chennai",
        insurerName: "The Oriental Insurance Company Limited (Regional Corporate Hub)",
        policyNumber: "HDFC/MOT/2026/0009912837465918273645/SAOD/CHENNAI-SOUTH",
        policyType: "COMPREHENSIVE",
        policyStartDate: "2025-12-01",
        policyExpiryDate: "2026-11-30",
        thirdPartyExpiryDate: "2029-11-30",
        insuredDeclaredValueInr: 6850000,
        noClaimBonusPercent: 50,
        suggestedNextNcbPercent: 50,
        claimTakenPreviousYear: false,
        addons: [
          "Zero Dep",
          "Engine Protect",
          "RSA",
          "RTI",
          "Consumables",
          "Tyre Protect",
          "Key Cover",
          "IMT-23",
          "NCB Protect",
          "Loss of Personal Belongings",
          "CPA Owner-Driver",
          "Paid Driver LL",
        ],
        grossPremiumInr: 1248590.5,
        renewalStatus: "QUOTE_SENT",
        nextFollowupDate: "2026-11-29",
        lastWhatsappRemindedAt: "2026-11-29T04:10:00Z",
        followupNotes:
          "Fleet manager requested combined GST invoice with revised IMT-23 endorsement and 3 insurer comparison sheet before 4 PM approval.",
        daysRemaining: 1,
        urgencyBucket: "URGENT_7D",
        documentCount: 14,
      },
      {
        id: "worst-2",
        vehicleId: "w-veh-2",
        clientId: "w-cli-2",
        vehicleRegistrationNumber: "NEW",
        isUnregisteredNew: true,
        vehicleCategory: "4W_PRIVATE",
        makeAndModel: "Mahindra XUV700 AX7 L AWD",
        clientFullName: "राजेश कुमार शर्मा",
        clientMobileNumber: "9412098765",
        clientWhatsappNumber: null,
        subAgentName: "",
        insurerName: "Tata AIG",
        policyNumber: "",
        policyType: "SAOD",
        policyStartDate: "2025-12-10",
        policyExpiryDate: "2026-12-09",
        thirdPartyExpiryDate: "2028-12-09",
        insuredDeclaredValueInr: 2295000,
        noClaimBonusPercent: 0,
        suggestedNextNcbPercent: 20,
        claimTakenPreviousYear: false,
        addons: [],
        grossPremiumInr: 34290,
        renewalStatus: "ACTIVE",
        nextFollowupDate: null,
        lastWhatsappRemindedAt: null,
        followupNotes: "",
        daysRemaining: 10,
        urgencyBucket: "UPCOMING_30D",
        documentCount: 0,
      },
      {
        id: "worst-3",
        vehicleId: "w-veh-3",
        clientId: "w-cli-3",
        vehicleRegistrationNumber: "RJ14ZZ0001",
        isUnregisteredNew: false,
        vehicleCategory: "2W",
        makeAndModel: "TVS Jupiter",
        clientFullName: "R",
        clientMobileNumber: "7014000001",
        clientWhatsappNumber: "7014000001",
        subAgentName: "Direct",
        insurerName: "SBI General",
        policyNumber: "0000000012345678",
        policyType: "COMPREHENSIVE",
        policyStartDate: "2024-08-09",
        policyExpiryDate: "2026-08-08",
        thirdPartyExpiryDate: null,
        insuredDeclaredValueInr: 41000,
        noClaimBonusPercent: 35,
        suggestedNextNcbPercent: 0,
        claimTakenPreviousYear: false,
        addons: ["CPA Cover"],
        grossPremiumInr: 1420,
        renewalStatus: "LOST",
        nextFollowupDate: null,
        lastWhatsappRemindedAt: null,
        followupNotes: "<script>alert(1)</script> literal text check & multi-line\nsecond line note.",
        daysRemaining: -113,
        urgencyBucket: "LAPSED_NCB_LOST",
        documentCount: 1,
      },
    ],
  },

  empty: {
    summary: {
      totalClients: 284,
      totalVehicles: 342,
      activePolicies: 342,
      expiringIn7DaysCount: 0,
      expiringIn8To30DaysCount: 0,
      lapsedBreakInCount: 0,
      followupsDueTodayCount: 0,
      currentMonthRenewalPipelineInr: 0,
      currentMonthRenewedCount: 28,
      currentMonthPendingCount: 0,
    },
    items: [],
  },
};
