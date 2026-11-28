-- Patrakosh Stage 1: Indian Motor Vehicle Insurance Schema (Single Agency)
-- PostgreSQL 15+ (uses native gen_random_uuid() and pg_trgm for instant partial search)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Agency Users (Owner & Staff/Telecallers)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    email TEXT NOT NULL CHECK (char_length(trim(email)) >= 5),
    mobile_number TEXT CHECK (mobile_number IS NULL OR mobile_number ~ '^[6-9][0-9]{9}$'),
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('OWNER', 'STAFF')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique
    ON users (LOWER(email));

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- 2. Revocable Auth Sessions (supports cross-origin Authorization: Bearer across free domains)
CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_sha256 TEXT NOT NULL UNIQUE CHECK (token_sha256 ~ '^[a-f0-9]{64}$'),
    user_agent TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_active_user
    ON sessions (user_id, expires_at)
    WHERE revoked_at IS NULL;

-- 3. Clients (Vehicle Owners / Fleet Operators)
CREATE TABLE IF NOT EXISTS clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    mobile_number TEXT NOT NULL UNIQUE CHECK (mobile_number ~ '^[6-9][0-9]{9}$'),
    whatsapp_number TEXT CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[6-9][0-9]{9}$'),
    city TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    sub_agent_name TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_full_name_trgm
    ON clients USING GIN (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_clients_mobile_number_trgm
    ON clients USING GIN (mobile_number gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_clients_updated_at ON clients;
CREATE TRIGGER trg_clients_updated_at
    BEFORE UPDATE ON clients
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- 4. Vehicles (Vehicle-first center of Indian motor insurance)
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    registration_number TEXT NOT NULL CHECK (
        registration_number = UPPER(trim(registration_number))
        AND char_length(registration_number) >= 3
    ),
    is_unregistered_new BOOLEAN NOT NULL DEFAULT FALSE,
    vehicle_category TEXT NOT NULL CHECK (
        vehicle_category IN ('2W', '4W_PRIVATE', 'GCV', 'PCV', 'MISC_D')
    ),
    make_and_model TEXT NOT NULL CHECK (char_length(trim(make_and_model)) >= 2),
    fuel_type TEXT NOT NULL DEFAULT 'PETROL' CHECK (
        fuel_type IN ('PETROL', 'DIESEL', 'CNG', 'EV', 'HYBRID', 'LPG')
    ),
    manufacturing_year SMALLINT CHECK (
        manufacturing_year IS NULL OR manufacturing_year BETWEEN 1970 AND 2100
    ),
    engine_number TEXT NOT NULL DEFAULT '',
    chassis_number TEXT NOT NULL DEFAULT '',
    hypothecation_financer TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Allow multiple unregistered brand-new vehicles ("NEW" / "TEMP") while keeping permanent RC numbers unique
CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicles_permanent_registration_unique
    ON vehicles (registration_number)
    WHERE is_unregistered_new = FALSE;

CREATE INDEX IF NOT EXISTS idx_vehicles_client_id
    ON vehicles (client_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_registration_trgm
    ON vehicles USING GIN (registration_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_vehicles_chassis_trgm
    ON vehicles USING GIN (chassis_number gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON vehicles;
CREATE TRIGGER trg_vehicles_updated_at
    BEFORE UPDATE ON vehicles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- 5. Motor Insurance Policies (Year-by-Year Renewal History)
CREATE TABLE IF NOT EXISTS policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    previous_policy_id UUID REFERENCES policies(id) ON DELETE SET NULL,
    insurer_name TEXT NOT NULL CHECK (char_length(trim(insurer_name)) >= 2),
    policy_number TEXT NOT NULL DEFAULT '',
    policy_type TEXT NOT NULL CHECK (policy_type IN ('COMPREHENSIVE', 'SAOD', 'TP_ONLY')),
    policy_start_date DATE NOT NULL,
    policy_expiry_date DATE NOT NULL,
    third_party_expiry_date DATE,
    insured_declared_value_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (insured_declared_value_inr >= 0),
    no_claim_bonus_percent SMALLINT NOT NULL DEFAULT 0 CHECK (no_claim_bonus_percent IN (0, 20, 25, 35, 45, 50)),
    claim_taken_previous_year BOOLEAN NOT NULL DEFAULT FALSE,
    addons TEXT[] NOT NULL DEFAULT '{}',
    own_damage_premium_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (own_damage_premium_inr >= 0),
    third_party_premium_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (third_party_premium_inr >= 0),
    net_premium_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (net_premium_inr >= 0),
    gst_amount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (gst_amount_inr >= 0),
    gross_premium_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (gross_premium_inr >= 0),
    renewal_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
        renewal_status IN ('ACTIVE', 'PENDING', 'CONTACTED', 'QUOTE_SENT', 'RENEWED', 'LOST')
    ),
    next_followup_date DATE,
    last_whatsapp_reminded_at TIMESTAMPTZ,
    followup_notes TEXT NOT NULL DEFAULT '',
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_policies_expiry_after_start CHECK (policy_expiry_date >= policy_start_date),
    CONSTRAINT chk_policies_tp_expiry_after_start CHECK (
        third_party_expiry_date IS NULL OR third_party_expiry_date >= policy_start_date
    )
);

CREATE INDEX IF NOT EXISTS idx_policies_expiry_status
    ON policies (policy_expiry_date, renewal_status);
CREATE INDEX IF NOT EXISTS idx_policies_followup_date
    ON policies (next_followup_date)
    WHERE next_followup_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_policies_vehicle_id
    ON policies (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_policies_policy_number_trgm
    ON policies USING GIN (policy_number gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_policies_updated_at ON policies;
CREATE TRIGGER trg_policies_updated_at
    BEFORE UPDATE ON policies
    FOR EACH ROW EXECUTE FUNCTION set_updated_at_timestamp();

-- 6. Private Cloudflare R2 Document Vault Metadata
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
    vehicle_id UUID REFERENCES vehicles(id) ON DELETE CASCADE,
    policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL CHECK (
        document_type IN (
            'RC_FRONT',
            'RC_BACK',
            'PREVIOUS_POLICY',
            'NEW_POLICY',
            'PAN',
            'MASKED_AADHAAR',
            'DRIVING_LICENSE',
            'INSPECTION_PHOTO',
            'PERMIT',
            'FITNESS',
            'OTHER'
        )
    ),
    r2_object_key TEXT NOT NULL UNIQUE,
    original_file_name TEXT NOT NULL CHECK (char_length(trim(original_file_name)) >= 1),
    mime_type TEXT NOT NULL,
    compressed_size_bytes BIGINT NOT NULL CHECK (compressed_size_bytes > 0),
    sha256_hash TEXT NOT NULL CHECK (sha256_hash ~ '^[a-f0-9]{64}$'),
    -- UIDAI / DPDP safeguard: structurally impossible to store a 12-digit unmasked Aadhaar number
    aadhaar_last_four_digits TEXT CHECK (
        aadhaar_last_four_digits IS NULL OR aadhaar_last_four_digits ~ '^[0-9]{4}$'
    ),
    uploaded_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_documents_owner_present CHECK (
        client_id IS NOT NULL OR vehicle_id IS NOT NULL OR policy_id IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_documents_client_id ON documents (client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_documents_vehicle_id ON documents (vehicle_id) WHERE vehicle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_documents_policy_id ON documents (policy_id) WHERE policy_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_documents_sha256_hash ON documents (sha256_hash);

-- 7. Security Audit Trail (protects agency owner against unauthorized access/export)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs (actor_user_id, created_at DESC);
