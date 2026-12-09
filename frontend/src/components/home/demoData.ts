import type {
  DocumentType,
  FuelType,
  PolicyType,
  RenewalStatus,
  UrgencyBucket,
  VehicleCategory,
  VehicleSubtype,
} from "@/lib/patrakoshApi";

export interface DemoVaultDocument {
  id: string;
  type: DocumentType;
  label: string;
  scopeLabel: "Vehicle Doc" | "Client KYC";
  fileName: string;
  fileSize: string;
  uploadedOn: string;
  note?: string;
}

export interface DemoRenewalItem {
  id: string;
  clientName: string;
  mobileNumber: string;
  city: string;
  registrationNumber: string;
  vehicleCategory: VehicleCategory;
  vehicleSubtype?: VehicleSubtype;
  fuelType: FuelType;
  makeAndModel: string;
  insurerName: string;
  policyType: PolicyType;
  policyExpiryDate: string;
  daysRemaining: number;
  urgencyBucket: UrgencyBucket;
  currentNcbPercent: number;
  nextNcbPercent: number;
  ncbNote?: string;
  grossPremiumInr: number;
  defaultStatus: RenewalStatus;
  defaultNote: string;
  documents: readonly DemoVaultDocument[];
}

export const DEMO_STATUS_OPTIONS: ReadonlyArray<{ value: RenewalStatus; label: string }> = [
  { value: "ACTIVE", label: "Active" },
  { value: "PENDING", label: "Pending" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "QUOTE_SENT", label: "Quote Sent" },
  { value: "LOST", label: "Lost" },
];

export const DEMO_POLICIES: readonly DemoRenewalItem[] = [
  {
    id: "demo-creta",
    clientName: "Rajesh Sharma",
    mobileNumber: "+91 98112 45678",
    city: "New Delhi",
    registrationNumber: "DL8CAF4921",
    vehicleCategory: "4W_PRIVATE",
    fuelType: "DIESEL",
    makeAndModel: "Hyundai Creta SX",
    insurerName: "HDFC ERGO",
    policyType: "COMPREHENSIVE",
    policyExpiryDate: "2026-12-05",
    daysRemaining: -4,
    urgencyBucket: "LAPSED_BREAK_IN",
    currentNcbPercent: 25,
    nextNcbPercent: 0,
    ncbNote: "Inspection needed",
    grossPremiumInr: 18450,
    defaultStatus: "CONTACTED",
    defaultNote: "Client asked for evening inspection slot near Dwarka.",
    documents: [
      {
        id: "doc-creta-rc",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "DL8CAF4921-rc-front.webp",
        fileSize: "148 KB",
        uploadedOn: "14 Jan 2026",
      },
      {
        id: "doc-creta-prev",
        type: "PREVIOUS_POLICY",
        label: "Previous Policy PDF",
        scopeLabel: "Vehicle Doc",
        fileName: "HDFC-ERGO-2025-policy.pdf",
        fileSize: "312 KB",
        uploadedOn: "05 Dec 2025",
      },
      {
        id: "doc-creta-insp",
        type: "INSPECTION_PHOTO",
        label: "Break-in Inspection Photo",
        scopeLabel: "Vehicle Doc",
        fileName: "creta-odometer-front.webp",
        fileSize: "192 KB",
        uploadedOn: "08 Dec 2026",
      },
      {
        id: "doc-creta-pan",
        type: "PAN",
        label: "PAN Card",
        scopeLabel: "Client KYC",
        fileName: "rajesh-sharma-pan.webp",
        fileSize: "94 KB",
        uploadedOn: "05 Dec 2025",
      },
    ],
  },
  {
    id: "demo-ace",
    clientName: "Suresh Kulkarni",
    mobileNumber: "+91 98201 55443",
    city: "Pune",
    registrationNumber: "MH12TR8841",
    vehicleCategory: "GCV",
    fuelType: "DIESEL",
    makeAndModel: "Tata Ace Gold",
    insurerName: "New India Assurance",
    policyType: "COMPREHENSIVE",
    policyExpiryDate: "2026-12-12",
    daysRemaining: 3,
    urgencyBucket: "URGENT_7D",
    currentNcbPercent: 20,
    nextNcbPercent: 25,
    grossPremiumInr: 24800,
    defaultStatus: "QUOTE_SENT",
    defaultNote: "Commercial fleet client — renew before Friday trip.",
    documents: [
      {
        id: "doc-ace-rc",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "MH12TR8841-rc.webp",
        fileSize: "162 KB",
        uploadedOn: "11 Dec 2025",
      },
      {
        id: "doc-ace-permit",
        type: "PERMIT",
        label: "Commercial Permit",
        scopeLabel: "Vehicle Doc",
        fileName: "mh-goods-permit-2026.pdf",
        fileSize: "240 KB",
        uploadedOn: "11 Dec 2025",
      },
      {
        id: "doc-ace-fitness",
        type: "FITNESS",
        label: "Fitness Certificate",
        scopeLabel: "Vehicle Doc",
        fileName: "fitness-cert-mh12.pdf",
        fileSize: "184 KB",
        uploadedOn: "18 Feb 2026",
      },
      {
        id: "doc-ace-prev",
        type: "PREVIOUS_POLICY",
        label: "Previous Policy PDF",
        scopeLabel: "Vehicle Doc",
        fileName: "NIA-GCV-2025.pdf",
        fileSize: "298 KB",
        uploadedOn: "12 Dec 2025",
      },
    ],
  },
  {
    id: "demo-nexon-ev",
    clientName: "Meera Nair",
    mobileNumber: "+91 98104 77219",
    city: "Gurugram",
    registrationNumber: "HR26EV3310",
    vehicleCategory: "4W_PRIVATE",
    fuelType: "EV",
    makeAndModel: "Tata Nexon EV",
    insurerName: "Tata AIG",
    policyType: "COMPREHENSIVE",
    policyExpiryDate: "2026-12-15",
    daysRemaining: 6,
    urgencyBucket: "URGENT_7D",
    currentNcbPercent: 35,
    nextNcbPercent: 45,
    grossPremiumInr: 21200,
    defaultStatus: "PENDING",
    defaultNote: "Requested Zero Dep + Battery Protect quote on WhatsApp.",
    documents: [
      {
        id: "doc-ev-rc",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "HR26EV3310-rc-front.webp",
        fileSize: "136 KB",
        uploadedOn: "15 Dec 2025",
      },
      {
        id: "doc-ev-prev",
        type: "PREVIOUS_POLICY",
        label: "Previous Policy PDF",
        scopeLabel: "Vehicle Doc",
        fileName: "TataAIG-NexonEV-2025.pdf",
        fileSize: "326 KB",
        uploadedOn: "15 Dec 2025",
      },
      {
        id: "doc-ev-aadhaar",
        type: "MASKED_AADHAAR",
        label: "Masked Aadhaar",
        scopeLabel: "Client KYC",
        fileName: "meera-nair-masked-4821.webp",
        fileSize: "108 KB",
        uploadedOn: "15 Dec 2025",
        note: "Last 4 digits only · XXXX-XXXX-4821",
      },
    ],
  },
  {
    id: "demo-activa",
    clientName: "Vikram Joshi",
    mobileNumber: "+91 98450 11223",
    city: "Bengaluru",
    registrationNumber: "KA01MJ7720",
    vehicleCategory: "2W",
    vehicleSubtype: "SCOOTER",
    fuelType: "PETROL",
    makeAndModel: "Honda Activa 6G",
    insurerName: "Go Digit",
    policyType: "COMPREHENSIVE",
    policyExpiryDate: "2026-12-23",
    daysRemaining: 14,
    urgencyBucket: "UPCOMING_30D",
    currentNcbPercent: 20,
    nextNcbPercent: 25,
    grossPremiumInr: 1890,
    defaultStatus: "ACTIVE",
    defaultNote: "Paid via UPI last year — prefers quick WhatsApp link.",
    documents: [
      {
        id: "doc-act-rc",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "KA01MJ7720-rc.webp",
        fileSize: "118 KB",
        uploadedOn: "23 Dec 2025",
      },
      {
        id: "doc-act-prev",
        type: "PREVIOUS_POLICY",
        label: "Previous Policy PDF",
        scopeLabel: "Vehicle Doc",
        fileName: "GoDigit-2W-2025.pdf",
        fileSize: "215 KB",
        uploadedOn: "23 Dec 2025",
      },
      {
        id: "doc-act-dl",
        type: "DRIVING_LICENSE",
        label: "Driving License",
        scopeLabel: "Client KYC",
        fileName: "vikram-joshi-dl.webp",
        fileSize: "124 KB",
        uploadedOn: "23 Dec 2025",
      },
    ],
  },
  {
    id: "demo-ertiga",
    clientName: "Imran Siddiqui",
    mobileNumber: "+91 98911 33042",
    city: "Noida",
    registrationNumber: "UP16AB9012",
    vehicleCategory: "PCV",
    vehicleSubtype: "TAXI",
    fuelType: "CNG",
    makeAndModel: "Maruti Ertiga Tour",
    insurerName: "Bajaj Allianz",
    policyType: "COMPREHENSIVE",
    policyExpiryDate: "2026-12-31",
    daysRemaining: 22,
    urgencyBucket: "UPCOMING_30D",
    currentNcbPercent: 0,
    nextNcbPercent: 20,
    grossPremiumInr: 32400,
    defaultStatus: "ACTIVE",
    defaultNote: "Include CNG kit endorsement in renewal quote.",
    documents: [
      {
        id: "doc-ert-rc",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "UP16AB9012-rc.webp",
        fileSize: "154 KB",
        uploadedOn: "31 Dec 2025",
      },
      {
        id: "doc-ert-permit",
        type: "PERMIT",
        label: "Commercial Permit",
        scopeLabel: "Vehicle Doc",
        fileName: "ncr-tourist-permit.pdf",
        fileSize: "268 KB",
        uploadedOn: "04 Jan 2026",
      },
      {
        id: "doc-ert-pan",
        type: "PAN",
        label: "PAN Card",
        scopeLabel: "Client KYC",
        fileName: "imran-siddiqui-pan.webp",
        fileSize: "88 KB",
        uploadedOn: "31 Dec 2025",
      },
    ],
  },
  {
    id: "demo-fortuner",
    clientName: "Anita Verma",
    mobileNumber: "+91 98290 64120",
    city: "Jaipur",
    registrationNumber: "RJ14CD6104",
    vehicleCategory: "4W_PRIVATE",
    fuelType: "DIESEL",
    makeAndModel: "Toyota Fortuner",
    insurerName: "ICICI Lombard",
    policyType: "SAOD",
    policyExpiryDate: "2027-02-15",
    daysRemaining: 68,
    urgencyBucket: "ACTIVE",
    currentNcbPercent: 50,
    nextNcbPercent: 50,
    grossPremiumInr: 54900,
    defaultStatus: "ACTIVE",
    defaultNote: "50% NCB protected — send courtesy quote 20 days early.",
    documents: [
      {
        id: "doc-fort-rcf",
        type: "RC_FRONT",
        label: "RC Front",
        scopeLabel: "Vehicle Doc",
        fileName: "RJ14CD6104-rc-front.webp",
        fileSize: "142 KB",
        uploadedOn: "15 Feb 2026",
      },
      {
        id: "doc-fort-rcb",
        type: "RC_BACK",
        label: "RC Back",
        scopeLabel: "Vehicle Doc",
        fileName: "RJ14CD6104-rc-back.webp",
        fileSize: "139 KB",
        uploadedOn: "15 Feb 2026",
      },
      {
        id: "doc-fort-prev",
        type: "PREVIOUS_POLICY",
        label: "Previous Policy PDF",
        scopeLabel: "Vehicle Doc",
        fileName: "ICICI-Lombard-SAOD-2026.pdf",
        fileSize: "354 KB",
        uploadedOn: "15 Feb 2026",
      },
      {
        id: "doc-fort-pan",
        type: "PAN",
        label: "PAN Card",
        scopeLabel: "Client KYC",
        fileName: "anita-verma-pan.webp",
        fileSize: "91 KB",
        uploadedOn: "15 Feb 2026",
      },
    ],
  },
];

export const DEMO_SUMMARY = {
  urgentCount: DEMO_POLICIES.filter((p) => p.urgencyBucket === "URGENT_7D").length,
  breakInCount: DEMO_POLICIES.filter((p) => p.urgencyBucket === "LAPSED_BREAK_IN").length,
  monthPipelineInr: DEMO_POLICIES.reduce((sum, p) => sum + p.grossPremiumInr, 0),
  activeBookCount: DEMO_POLICIES.length,
} as const;

export interface DemoStaffAccount {
  id: string;
  fullName: string;
  email: string;
  role: "OWNER" | "STAFF";
  defaultActive: boolean;
  permissionNote: string;
}

export const DEMO_STAFF_ACCOUNTS: readonly DemoStaffAccount[] = [
  {
    id: "staff-owner",
    fullName: "Ajay Sharma",
    email: "ajay@sharmamotor.in",
    role: "OWNER",
    defaultActive: true,
    permissionNote: "Full access · Excel export & staff control",
  },
  {
    id: "staff-ramesh",
    fullName: "Ramesh Verma",
    email: "ramesh@sharmamotor.in",
    role: "STAFF",
    defaultActive: true,
    permissionNote: "Renewals & WhatsApp only · Bulk Excel export blocked",
  },
];

export interface DemoImportRow {
  rowNum: number;
  clientName: string;
  plate: string;
  vehicle: string;
  insurer: string;
  expiry: string;
  premiumInr: number;
}

export const DEMO_IMPORT_PREVIEW_ROWS: readonly DemoImportRow[] = [
  {
    rowNum: 1,
    clientName: "Deepak Malhotra",
    plate: "DL 3C BK 7291",
    vehicle: "Maruti Brezza ZXi",
    insurer: "HDFC ERGO",
    expiry: "18 Dec 2026",
    premiumInr: 14250,
  },
  {
    rowNum: 2,
    clientName: "Kavita Deshmukh",
    plate: "MH 14 GX 2045",
    vehicle: "Honda Activa 125",
    insurer: "Go Digit",
    expiry: "24 Dec 2026",
    premiumInr: 2140,
  },
  {
    rowNum: 3,
    clientName: "Harpreet Singh",
    plate: "PB 10 TR 6618",
    vehicle: "Ashok Leyland Dost",
    insurer: "New India Assurance",
    expiry: "29 Dec 2026",
    premiumInr: 27900,
  },
];

export interface FleetShowcaseItem {
  id: string;
  title: string;
  subtitle: string;
  registrationNumber: string;
  category: VehicleCategory;
  subtype?: VehicleSubtype;
  fuelType: FuelType;
  makeAndModel: string;
}

export const FLEET_SHOWCASE: readonly FleetShowcaseItem[] = [
  {
    id: "fleet-car",
    title: "Private Cars",
    subtitle: "Comprehensive, OD & TP",
    registrationNumber: "DL8CAF4921",
    category: "4W_PRIVATE",
    fuelType: "DIESEL",
    makeAndModel: "Toyota Fortuner",
  },
  {
    id: "fleet-2w",
    title: "Two-Wheelers",
    subtitle: "Scooters & bikes",
    registrationNumber: "KA01MJ7720",
    category: "2W",
    subtype: "SCOOTER",
    fuelType: "PETROL",
    makeAndModel: "Honda Activa 6G",
  },
  {
    id: "fleet-ev",
    title: "Electric Vehicles",
    subtitle: "Green-plate EVs",
    registrationNumber: "HR26EV3310",
    category: "2W",
    subtype: "SCOOTER",
    fuelType: "EV",
    makeAndModel: "Ather EV Scooter",
  },
  {
    id: "fleet-gcv",
    title: "Commercial Trucks",
    subtitle: "GCV · Permit & Fitness",
    registrationNumber: "MH12TR8841",
    category: "GCV",
    fuelType: "DIESEL",
    makeAndModel: "Tata Ace Gold",
  },
  {
    id: "fleet-pcv",
    title: "Auto, Cab & Misc-D",
    subtitle: "PCV, taxis & JCBs",
    registrationNumber: "UP16AB9012",
    category: "PCV",
    subtype: "AUTO",
    fuelType: "CNG",
    makeAndModel: "Bajaj Auto",
  },
];
