package motor

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const summaryCacheTTL = 30 * time.Second

var (
	ErrNotFound              = errors.New("record not found")
	ErrDuplicateMobile       = errors.New("a client with this mobile number already exists")
	ErrDuplicateRegistration = errors.New("a vehicle with this registration number already exists")
	ErrHasDependentRecords   = errors.New("cannot delete record while linked vehicles or policies exist")
	ErrAlreadyRenewed        = errors.New("this policy has already been renewed")
	ErrInvalidDateRange      = errors.New("policyExpiryDate cannot be before policyStartDate")
	ErrInvalidPremium        = errors.New("invalid policy premium")
)

type cachedDashboardEntry struct {
	dayKey    string
	summary   DashboardSummary
	expiresAt time.Time
}

type cachedClientSummaryEntry struct {
	dayKey    string
	summary   ClientDirectorySummary
	expiresAt time.Time
}

// Store provides PostgreSQL persistence for Patrakosh Stage 1 motor insurance records.
type Store struct {
	pool          *pgxpool.Pool
	cacheMu       sync.RWMutex
	dashboardMemo *cachedDashboardEntry
	clientMemo    *cachedClientSummaryEntry
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InvalidateSummaryCaches clears short-lived KPI and client segment summary caches after any mutation.
func (s *Store) InvalidateSummaryCaches() {
	s.cacheMu.Lock()
	s.dashboardMemo = nil
	s.clientMemo = nil
	s.cacheMu.Unlock()
}

func mapPGError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505":
			if strings.Contains(pgErr.ConstraintName, "mobile") {
				return ErrDuplicateMobile
			}
			if strings.Contains(pgErr.ConstraintName, "registration") {
				return ErrDuplicateRegistration
			}
		case "23503":
			if strings.Contains(pgErr.Message, "still referenced") || strings.Contains(pgErr.Detail, "still referenced") {
				return ErrHasDependentRecords
			}
			return ErrNotFound
		case "23514":
			if strings.Contains(pgErr.ConstraintName, "expiry_after_start") {
				return ErrInvalidDateRange
			}
		}
	}
	return err
}

func enrichPolicy(p *Policy, startDate, expiryDate time.Time, tpExpiry *time.Time, nextFollowup *time.Time, todayIST time.Time) {
	p.PolicyStartDate = FormatISODate(startDate)
	p.PolicyExpiryDate = FormatISODate(expiryDate)
	if tpExpiry != nil {
		formatted := FormatISODate(*tpExpiry)
		p.ThirdPartyExpiryDate = &formatted
	}
	if nextFollowup != nil {
		formatted := FormatISODate(*nextFollowup)
		p.NextFollowupDate = &formatted
	}
	if p.Addons == nil {
		p.Addons = []string{}
	}

	daysRemaining, urgencyBucket := ClassifyRenewalUrgency(expiryDate, todayIST)
	p.DaysRemaining = daysRemaining
	p.UrgencyBucket = urgencyBucket

	daysLapsed := 0
	if daysRemaining < 0 {
		daysLapsed = -daysRemaining
	}
	p.SuggestedNextNCB = SuggestNextNCBPercent(p.NoClaimBonusPercent, p.PolicyType, p.ClaimTakenPreviousYear, daysLapsed)
}

// GetDashboardSummary computes all Stage 1 morning dashboard KPIs against the IST calendar date,
// using a short-lived 30s cache (invalidated immediately on writes) so 1L-scale books never re-scan repeatedly.
func (s *Store) GetDashboardSummary(ctx context.Context, todayIST time.Time) (DashboardSummary, error) {
	dayKey := FormatISODate(todayIST)
	now := time.Now()
	s.cacheMu.RLock()
	if s.dashboardMemo != nil && s.dashboardMemo.dayKey == dayKey && now.Before(s.dashboardMemo.expiresAt) {
		cached := s.dashboardMemo.summary
		s.cacheMu.RUnlock()
		return cached, nil
	}
	s.cacheMu.RUnlock()

	monthStart := time.Date(todayIST.Year(), todayIST.Month(), 1, 0, 0, 0, 0, time.UTC)
	monthEnd := monthStart.AddDate(0, 1, -1)

	summary := DashboardSummary{
		AsOfDateIST: dayKey,
	}

	const kpiSQL = `
		SELECT
			(SELECT COUNT(*) FROM clients) AS total_clients,
			(SELECT COUNT(*) FROM vehicles) AS total_vehicles,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date >= $1) AS active_policies,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date BETWEEN $1 AND ($1::date + 7)) AS expiring_7d,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date BETWEEN ($1::date + 8) AND ($1::date + 30)) AS expiring_8_30d,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date BETWEEN ($1::date - 90) AND ($1::date - 1)) AS lapsed_break_in,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date < ($1::date - 90)) AS lapsed_expired,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND next_followup_date IS NOT NULL AND next_followup_date <= $1) AS followups_due_today,
			COALESCE(SUM(gross_premium_inr) FILTER (WHERE renewal_status <> 'LOST' AND policy_expiry_date BETWEEN $2 AND $3), 0)::float8 AS month_pipeline_inr,
			COUNT(*) FILTER (WHERE renewal_status = 'RENEWED' AND policy_expiry_date BETWEEN $2 AND $3) AS month_renewed,
			COUNT(*) FILTER (WHERE renewal_status NOT IN ('RENEWED', 'LOST') AND policy_expiry_date BETWEEN $2 AND $3) AS month_pending
		FROM policies
	`

	err := s.pool.QueryRow(ctx, kpiSQL, todayIST, monthStart, monthEnd).Scan(
		&summary.TotalClients,
		&summary.TotalVehicles,
		&summary.ActivePolicies,
		&summary.ExpiringIn7DaysCount,
		&summary.ExpiringIn8To30DaysCount,
		&summary.LapsedBreakInCount,
		&summary.LapsedExpiredCount,
		&summary.FollowupsDueTodayCount,
		&summary.CurrentMonthRenewalPipeline,
		&summary.CurrentMonthRenewedCount,
		&summary.CurrentMonthPendingCount,
	)
	if err != nil {
		return DashboardSummary{}, fmt.Errorf("query dashboard KPIs: %w", err)
	}

	const categorySQL = `
		SELECT v.vehicle_category, COUNT(*)
		FROM policies p
		INNER JOIN vehicles v ON v.id = p.vehicle_id
		WHERE p.renewal_status NOT IN ('RENEWED', 'LOST')
		  AND p.policy_expiry_date >= $1
		GROUP BY v.vehicle_category
	`
	rows, err := s.pool.Query(ctx, categorySQL, todayIST)
	if err != nil {
		return DashboardSummary{}, fmt.Errorf("query category breakdown: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var cat string
		var count int
		if err := rows.Scan(&cat, &count); err != nil {
			return DashboardSummary{}, fmt.Errorf("scan category breakdown: %w", err)
		}
		switch cat {
		case VehicleCategory2W:
			summary.ActiveCategoryBreakdown.TwoWheeler = count
		case VehicleCategory4WPrivate:
			summary.ActiveCategoryBreakdown.PrivateCar = count
		case VehicleCategoryGCV:
			summary.ActiveCategoryBreakdown.GCV = count
		case VehicleCategoryPCV:
			summary.ActiveCategoryBreakdown.PCV = count
		case VehicleCategoryMiscD:
			summary.ActiveCategoryBreakdown.MiscD = count
		}
	}
	if err := rows.Err(); err != nil {
		return DashboardSummary{}, fmt.Errorf("iterate category breakdown: %w", err)
	}

	s.cacheMu.Lock()
	s.dashboardMemo = &cachedDashboardEntry{
		dayKey:    dayKey,
		summary:   summary,
		expiresAt: time.Now().Add(summaryCacheTTL),
	}
	s.cacheMu.Unlock()

	return summary, nil
}

// SearchOmnibox performs fast partial matching across vehicles, clients, and policies.
// Uses indexed B-tree prefix scans for 2-character inputs and pg_trgm GIN indexes for 3+ chars,
// capping each branch to `limit` before merging so 1L+ tables never sort tens of thousands of rows.
func (s *Store) SearchOmnibox(ctx context.Context, rawQuery string, limit int) ([]OmniboxMatch, error) {
	if limit < 1 || limit > MaxOmniboxItems {
		limit = MaxOmniboxItems
	}
	trimmed := strings.TrimSpace(rawQuery)
	if trimmed == "" {
		return []OmniboxMatch{}, nil
	}

	var rows pgx.Rows
	var err error

	if len([]rune(trimmed)) < 3 {
		prefixUpper := strings.ToUpper(NormalizeCompactSearch(trimmed)) + "%"
		prefixLower := strings.ToLower(trimmed) + "%"
		prefixRaw := trimmed + "%"

		const prefixSQL = `
			SELECT entity_type, entity_id, title, subtitle, client_id, vehicle_id
			FROM (
				(
					SELECT
						'VEHICLE' AS entity_type,
						v.id::text AS entity_id,
						v.registration_number AS title,
						v.make_and_model || ' · ' || c.full_name || ' (' || c.mobile_number || ')' AS subtitle,
						c.id::text AS client_id,
						v.id::text AS vehicle_id,
						1 AS priority
					FROM vehicles v
					INNER JOIN clients c ON c.id = v.client_id
					WHERE v.registration_number LIKE $1
					ORDER BY v.registration_number ASC
					LIMIT $4
				)
				UNION ALL
				(
					SELECT
						'CLIENT' AS entity_type,
						c.id::text AS entity_id,
						c.full_name AS title,
						c.mobile_number || CASE WHEN c.city <> '' THEN ' · ' || c.city ELSE '' END AS subtitle,
						c.id::text AS client_id,
						'' AS vehicle_id,
						2 AS priority
					FROM clients c
					WHERE LOWER(c.full_name) LIKE $2 OR c.mobile_number LIKE $3
					ORDER BY LOWER(c.full_name) ASC
					LIMIT $4
				)
			) combined
			ORDER BY priority ASC, title ASC
			LIMIT $4
		`
		rows, err = s.pool.Query(ctx, prefixSQL, prefixUpper, prefixLower, prefixRaw, limit)
	} else {
		pattern := "%" + trimmed + "%"
		compact := NormalizeCompactSearch(trimmed)
		compactPattern := pattern
		if compact != "" {
			compactPattern = "%" + compact + "%"
		}

		const trgmSQL = `
			SELECT entity_type, entity_id, title, subtitle, client_id, vehicle_id
			FROM (
				(
					SELECT
						'VEHICLE' AS entity_type,
						v.id::text AS entity_id,
						v.registration_number AS title,
						v.make_and_model || ' · ' || c.full_name || ' (' || c.mobile_number || ')' AS subtitle,
						c.id::text AS client_id,
						v.id::text AS vehicle_id,
						1 AS priority
					FROM vehicles v
					INNER JOIN clients c ON c.id = v.client_id
					WHERE v.registration_number ILIKE $2 OR v.chassis_number ILIKE $2
					ORDER BY v.registration_number ASC
					LIMIT $3
				)
				UNION ALL
				(
					SELECT
						'CLIENT' AS entity_type,
						c.id::text AS entity_id,
						c.full_name AS title,
						c.mobile_number || CASE WHEN c.city <> '' THEN ' · ' || c.city ELSE '' END AS subtitle,
						c.id::text AS client_id,
						'' AS vehicle_id,
						2 AS priority
					FROM clients c
					WHERE c.full_name ILIKE $1 OR c.mobile_number ILIKE $1
					ORDER BY c.full_name ASC
					LIMIT $3
				)
				UNION ALL
				(
					SELECT
						'POLICY' AS entity_type,
						p.id::text AS entity_id,
						p.policy_number AS title,
						v.registration_number || ' · ' || p.insurer_name || ' (' || c.full_name || ')' AS subtitle,
						c.id::text AS client_id,
						v.id::text AS vehicle_id,
						3 AS priority
					FROM policies p
					INNER JOIN vehicles v ON v.id = p.vehicle_id
					INNER JOIN clients c ON c.id = v.client_id
					WHERE p.policy_number <> '' AND p.policy_number ILIKE $1
					ORDER BY p.policy_number ASC
					LIMIT $3
				)
			) combined
			ORDER BY priority ASC, title ASC
			LIMIT $3
		`
		rows, err = s.pool.Query(ctx, trgmSQL, pattern, compactPattern, limit)
	}
	if err != nil {
		return nil, fmt.Errorf("omnibox search: %w", err)
	}
	defer rows.Close()

	matches := make([]OmniboxMatch, 0, limit)
	for rows.Next() {
		var m OmniboxMatch
		if err := rows.Scan(&m.EntityType, &m.EntityID, &m.Title, &m.Subtitle, &m.ClientID, &m.VehicleID); err != nil {
			return nil, fmt.Errorf("scan omnibox match: %w", err)
		}
		matches = append(matches, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate omnibox matches: %w", err)
	}
	return matches, nil
}

// SearchClientsQuick powers the /policies/new client picker with a lightweight indexed query
// that skips rollups, document counts, and vehicle previews (<5ms at 1L clients).
func (s *Store) SearchClientsQuick(ctx context.Context, rawQuery string, limit int) ([]ClientQuickMatch, int, error) {
	if limit < 1 || limit > 50 {
		limit = 20
	}
	q := strings.TrimSpace(rawQuery)
	if len([]rune(q)) < 2 {
		return []ClientQuickMatch{}, 0, nil
	}

	var whereSQL string
	var args []any
	if len([]rune(q)) < 3 {
		prefixLower := strings.ToLower(q) + "%"
		prefixRaw := q + "%"
		prefixUpper := strings.ToUpper(NormalizeCompactSearch(q)) + "%"
		args = []any{prefixLower, prefixRaw, prefixUpper}
		whereSQL = `(
			LOWER(c.full_name) LIKE $1
			OR c.mobile_number LIKE $2
			OR EXISTS (
				SELECT 1 FROM vehicles v
				WHERE v.client_id = c.id AND v.registration_number LIKE $3
			)
		)`
	} else {
		like := "%" + q + "%"
		compact := NormalizeCompactSearch(q)
		compactLike := like
		if compact != "" {
			compactLike = "%" + compact + "%"
		}
		args = []any{like, compactLike}
		whereSQL = `(
			c.full_name ILIKE $1
			OR c.mobile_number ILIKE $1
			OR c.city ILIKE $1
			OR EXISTS (
				SELECT 1 FROM vehicles v
				WHERE v.client_id = c.id
				  AND (v.registration_number ILIKE $2 OR v.make_and_model ILIKE $1)
			)
		)`
	}

	var totalCount int
	if err := s.pool.QueryRow(ctx, "SELECT COUNT(*) FROM clients c WHERE "+whereSQL, args...).Scan(&totalCount); err != nil {
		return nil, 0, fmt.Errorf("count quick clients: %w", err)
	}

	pageArgs := append(append([]any{}, args...), limit)
	limitIdx := len(pageArgs)
	listSQL := fmt.Sprintf(`
		SELECT
			c.id, c.full_name, c.mobile_number, c.city, c.sub_agent_name,
			COALESCE(r.vehicle_count, 0)::int AS vehicle_count
		FROM clients c
		LEFT JOIN client_rollups r ON r.client_id = c.id
		WHERE %s
		ORDER BY LOWER(c.full_name) ASC, c.id ASC
		LIMIT $%d
	`, whereSQL, limitIdx)

	rows, err := s.pool.Query(ctx, listSQL, pageArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("search quick clients: %w", err)
	}
	defer rows.Close()

	items := make([]ClientQuickMatch, 0, limit)
	for rows.Next() {
		var m ClientQuickMatch
		if err := rows.Scan(&m.ID, &m.FullName, &m.MobileNumber, &m.City, &m.SubAgentName, &m.VehicleCount); err != nil {
			return nil, 0, fmt.Errorf("scan quick client: %w", err)
		}
		items = append(items, m)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate quick clients: %w", err)
	}
	return items, totalCount, nil
}

// ListClients returns a paginated, enriched client list backed by the trigger-maintained
// client_rollups table: filters/sorts/paginates first, then enriches only the 25 returned rows.
func (s *Store) ListClients(ctx context.Context, rawFilter ClientFilter, todayIST time.Time) ([]ClientListItem, int, ClientDirectorySummary, error) {
	filter := NormalizeClientFilter(rawFilter)
	dayKey := FormatISODate(todayIST)
	args := []any{todayIST}
	baseWhere := []string{"1=1"}

	if filter.Search != "" {
		if len([]rune(filter.Search)) < 3 {
			args = append(args, strings.ToLower(filter.Search)+"%", filter.Search+"%")
			lowerIdx := len(args) - 1
			rawIdx := len(args)
			compactUpper := strings.ToUpper(NormalizeCompactSearch(filter.Search))
			if compactUpper != "" {
				args = append(args, compactUpper+"%")
				upperIdx := len(args)
				baseWhere = append(baseWhere, fmt.Sprintf(`(
					LOWER(c.full_name) LIKE $%d
					OR c.mobile_number LIKE $%d
					OR EXISTS (
						SELECT 1 FROM vehicles v
						WHERE v.client_id = c.id AND v.registration_number LIKE $%d
					)
				)`, lowerIdx, rawIdx, upperIdx))
			} else {
				baseWhere = append(baseWhere, fmt.Sprintf(`(
					LOWER(c.full_name) LIKE $%d
					OR c.mobile_number LIKE $%d
				)`, lowerIdx, rawIdx))
			}
		} else {
			args = append(args, "%"+filter.Search+"%")
			likeIdx := len(args)
			compact := NormalizeCompactSearch(filter.Search)
			if compact != "" {
				args = append(args, "%"+compact+"%")
				compactIdx := len(args)
				baseWhere = append(baseWhere, fmt.Sprintf(`(
					c.full_name ILIKE $%d
					OR c.mobile_number ILIKE $%d
					OR c.city ILIKE $%d
					OR c.sub_agent_name ILIKE $%d
					OR EXISTS (
						SELECT 1 FROM vehicles v
						WHERE v.client_id = c.id
						  AND (v.registration_number ILIKE $%d OR v.make_and_model ILIKE $%d)
					)
				)`, likeIdx, likeIdx, likeIdx, likeIdx, compactIdx, likeIdx))
			} else {
				baseWhere = append(baseWhere, fmt.Sprintf(`(
					c.full_name ILIKE $%d
					OR c.mobile_number ILIKE $%d
					OR c.city ILIKE $%d
					OR c.sub_agent_name ILIKE $%d
				)`, likeIdx, likeIdx, likeIdx, likeIdx))
			}
		}
	}
	if filter.SubAgent != "" {
		args = append(args, filter.SubAgent)
		baseWhere = append(baseWhere, fmt.Sprintf("LOWER(c.sub_agent_name) = LOWER($%d)", len(args)))
	}

	baseWhereSQL := strings.Join(baseWhere, " AND ")
	isUnfiltered := filter.Search == "" && filter.SubAgent == ""

	var summary ClientDirectorySummary
	summaryHit := false
	if isUnfiltered {
		now := time.Now()
		s.cacheMu.RLock()
		if s.clientMemo != nil && s.clientMemo.dayKey == dayKey && now.Before(s.clientMemo.expiresAt) {
			summary = s.clientMemo.summary
			summaryHit = true
		}
		s.cacheMu.RUnlock()
	}

	if !summaryHit {
		var summarySQL string
		if isUnfiltered {
			summarySQL = `
				SELECT
					COUNT(*)::int AS total_clients,
					COUNT(*) FILTER (WHERE nearest_expiry_date IS NOT NULL AND nearest_expiry_date <= ($1::date + 30))::int AS action_needed_count,
					COUNT(*) FILTER (WHERE vehicle_count >= 2)::int AS fleet_count,
					COUNT(*) FILTER (WHERE vehicle_count = 0 OR open_policy_count = 0)::int AS needs_setup_count
				FROM client_rollups
			`
		} else {
			summarySQL = fmt.Sprintf(`
				SELECT
					COUNT(*)::int AS total_clients,
					COUNT(*) FILTER (WHERE r.nearest_expiry_date IS NOT NULL AND r.nearest_expiry_date <= ($1::date + 30))::int AS action_needed_count,
					COUNT(*) FILTER (WHERE r.vehicle_count >= 2)::int AS fleet_count,
					COUNT(*) FILTER (WHERE r.vehicle_count = 0 OR r.open_policy_count = 0)::int AS needs_setup_count
				FROM clients c
				INNER JOIN client_rollups r ON r.client_id = c.id
				WHERE %s
			`, baseWhereSQL)
		}

		if err := s.pool.QueryRow(ctx, summarySQL, args...).Scan(
			&summary.TotalClients,
			&summary.ActionNeededCount,
			&summary.FleetCount,
			&summary.NeedsSetupCount,
		); err != nil {
			return nil, 0, ClientDirectorySummary{}, fmt.Errorf("count clients summary: %w", err)
		}

		if isUnfiltered {
			s.cacheMu.Lock()
			s.clientMemo = &cachedClientSummaryEntry{
				dayKey:    dayKey,
				summary:   summary,
				expiresAt: time.Now().Add(summaryCacheTTL),
			}
			s.cacheMu.Unlock()
		}
	}

	segmentWhere := "1=1"
	totalCount := summary.TotalClients
	switch filter.Segment {
	case "action_needed":
		segmentWhere = "(r.nearest_expiry_date IS NOT NULL AND r.nearest_expiry_date <= ($1::date + 30))"
		totalCount = summary.ActionNeededCount
	case "fleet":
		segmentWhere = "r.vehicle_count >= 2"
		totalCount = summary.FleetCount
	case "needs_setup":
		segmentWhere = "(r.vehicle_count = 0 OR r.open_policy_count = 0)"
		totalCount = summary.NeedsSetupCount
	}

	orderBy := "c.created_at DESC, c.id DESC"
	switch filter.Sort {
	case "expiry_asc":
		orderBy = "r.nearest_expiry_date ASC NULLS LAST, c.created_at DESC, c.id DESC"
	case "premium_desc":
		orderBy = "r.total_book_premium_inr DESC, r.vehicle_count DESC, c.created_at DESC, c.id DESC"
	case "name_asc":
		orderBy = "LOWER(c.full_name) ASC, c.id ASC"
	}

	pageArgs := append(append([]any{}, args...), filter.Limit, filter.Offset)
	limitIdx := len(pageArgs) - 1
	offsetIdx := len(pageArgs)

	listSQL := fmt.Sprintf(`
		WITH page_clients AS (
			SELECT
				c.id, c.full_name, c.mobile_number, c.whatsapp_number, c.city, c.address,
				c.sub_agent_name, c.notes, c.created_at, c.updated_at,
				r.vehicle_count, r.nearest_expiry_date,
				r.total_book_premium_inr::float8 AS total_book_premium_inr,
				r.document_count
			FROM clients c
			INNER JOIN client_rollups r ON r.client_id = c.id
			WHERE %s AND %s
			ORDER BY %s
			LIMIT $%d OFFSET $%d
		)
		SELECT
			pc.id, pc.full_name, pc.mobile_number, pc.whatsapp_number, pc.city, pc.address,
			pc.sub_agent_name, pc.notes, pc.created_at, pc.updated_at,
			pc.vehicle_count,
			COALESCE(pstats.active_policy_count, 0)::int AS active_policy_count,
			COALESCE(pstats.lapsed_policy_count, 0)::int AS lapsed_policy_count,
			COALESCE(pstats.expiring_soon_count, 0)::int AS expiring_soon_count,
			pc.nearest_expiry_date,
			pc.total_book_premium_inr,
			pc.document_count,
			COALESCE((
				SELECT json_agg(vp_row)
				FROM (
					SELECT
						v.id AS "id",
						v.registration_number AS "registrationNumber",
						v.is_unregistered_new AS "isUnregisteredNew",
						v.vehicle_category AS "vehicleCategory",
						v.vehicle_subtype AS "vehicleSubtype",
						v.fuel_type AS "fuelType",
						v.make_and_model AS "makeAndModel"
					FROM vehicles v
					WHERE v.client_id = pc.id
					ORDER BY v.created_at DESC
					LIMIT 3
				) vp_row
			), '[]'::json) AS vehicle_previews
		FROM page_clients pc
		LEFT JOIN LATERAL (
			SELECT
				COUNT(*) FILTER (WHERE p.policy_expiry_date >= $1::date) AS active_policy_count,
				COUNT(*) FILTER (WHERE p.policy_expiry_date < $1::date) AS lapsed_policy_count,
				COUNT(*) FILTER (WHERE p.policy_expiry_date >= $1::date AND p.policy_expiry_date <= ($1::date + 30)) AS expiring_soon_count
			FROM policies p
			INNER JOIN vehicles vp ON vp.id = p.vehicle_id
			WHERE vp.client_id = pc.id
			  AND p.renewal_status NOT IN ('RENEWED', 'LOST')
		) pstats ON TRUE
	`, baseWhereSQL, segmentWhere, orderBy, limitIdx, offsetIdx)

	rows, err := s.pool.Query(ctx, listSQL, pageArgs...)
	if err != nil {
		return nil, 0, ClientDirectorySummary{}, fmt.Errorf("list clients: %w", err)
	}
	defer rows.Close()

	items := make([]ClientListItem, 0, filter.Limit)
	for rows.Next() {
		var item ClientListItem
		var nearestExp *time.Time
		var previewsRaw []byte
		if err := rows.Scan(
			&item.ID, &item.FullName, &item.MobileNumber, &item.WhatsAppNumber,
			&item.City, &item.Address, &item.SubAgentName, &item.Notes,
			&item.CreatedAt, &item.UpdatedAt,
			&item.VehicleCount, &item.ActivePolicyCount, &item.LapsedPolicyCount, &item.ExpiringSoonCount,
			&nearestExp, &item.TotalBookPremiumINR, &item.DocumentCount,
			&previewsRaw,
		); err != nil {
			return nil, 0, ClientDirectorySummary{}, fmt.Errorf("scan client list item: %w", err)
		}
		if nearestExp != nil {
			iso := FormatISODate(*nearestExp)
			item.NearestExpiryDate = &iso
			days, bucket := ClassifyRenewalUrgency(*nearestExp, todayIST)
			item.DaysToNearestExpiry = &days
			item.NearestUrgencyBucket = bucket
		}
		item.VehiclePreviews = make([]ClientVehiclePreview, 0)
		if len(previewsRaw) > 0 {
			if err := json.Unmarshal(previewsRaw, &item.VehiclePreviews); err != nil {
				return nil, 0, ClientDirectorySummary{}, fmt.Errorf("decode vehicle previews: %w", err)
			}
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, ClientDirectorySummary{}, fmt.Errorf("iterate clients: %w", err)
	}

	return items, totalCount, summary, nil
}

func (s *Store) CreateClient(ctx context.Context, input CreateClientInput) (Client, error) {
	const insertSQL = `
		INSERT INTO clients (full_name, mobile_number, whatsapp_number, city, address, sub_agent_name, notes, created_by_user_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, full_name, mobile_number, whatsapp_number, city, address, sub_agent_name, notes, created_at, updated_at
	`
	var c Client
	err := s.pool.QueryRow(
		ctx,
		insertSQL,
		input.FullName, input.MobileNumber, input.WhatsAppNumber,
		input.City, input.Address, input.SubAgentName, input.Notes, input.CreatedByUser,
	).Scan(
		&c.ID, &c.FullName, &c.MobileNumber, &c.WhatsAppNumber,
		&c.City, &c.Address, &c.SubAgentName, &c.Notes, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return Client{}, mapPGError(err)
	}
	s.InvalidateSummaryCaches()
	return c, nil
}

func (s *Store) GetClientDetail(ctx context.Context, clientID string, todayIST time.Time) (ClientDetail, error) {
	var detail ClientDetail
	err := s.pool.QueryRow(
		ctx,
		`SELECT id, full_name, mobile_number, whatsapp_number, city, address, sub_agent_name, notes, created_at, updated_at
		 FROM clients WHERE id = $1`,
		clientID,
	).Scan(
		&detail.ID, &detail.FullName, &detail.MobileNumber, &detail.WhatsAppNumber,
		&detail.City, &detail.Address, &detail.SubAgentName, &detail.Notes,
		&detail.CreatedAt, &detail.UpdatedAt,
	)
	if err != nil {
		return ClientDetail{}, mapPGError(err)
	}

	// Fetch all vehicles owned by this client alongside each vehicle's most recent policy.
	const vehiclesSQL = `
		SELECT
			v.id, v.client_id, v.registration_number, v.is_unregistered_new, v.vehicle_category, v.vehicle_subtype,
			v.make_and_model, v.fuel_type, v.manufacturing_year, v.engine_number, v.chassis_number,
			v.hypothecation_financer, v.created_at, v.updated_at,
			lp.id, lp.previous_policy_id, lp.insurer_name, lp.policy_number, lp.policy_type,
			lp.policy_start_date, lp.policy_expiry_date, lp.third_party_expiry_date,
			lp.insured_declared_value_inr::float8, lp.no_claim_bonus_percent, lp.claim_taken_previous_year,
			lp.addons, lp.own_damage_premium_inr::float8, lp.third_party_premium_inr::float8,
			lp.net_premium_inr::float8, lp.gst_amount_inr::float8, lp.gross_premium_inr::float8,
			lp.renewal_status, lp.next_followup_date, lp.last_whatsapp_reminded_at, lp.followup_notes,
			lp.created_at, lp.updated_at
		FROM vehicles v
		LEFT JOIN LATERAL (
			SELECT * FROM policies p WHERE p.vehicle_id = v.id
			ORDER BY p.policy_expiry_date DESC, p.created_at DESC
			LIMIT 1
		) lp ON TRUE
		WHERE v.client_id = $1
		ORDER BY v.created_at DESC
	`
	rows, err := s.pool.Query(ctx, vehiclesSQL, clientID)
	if err != nil {
		return ClientDetail{}, fmt.Errorf("load client vehicles: %w", err)
	}
	defer rows.Close()

	detail.Vehicles = make([]VehicleWithLatestPolicy, 0)
	for rows.Next() {
		var v VehicleWithLatestPolicy
		var (
			policyID        *string
			prevPolicyID    *string
			insurerName     *string
			policyNumber    *string
			policyType      *string
			startDate       *time.Time
			expiryDate      *time.Time
			tpExpiry        *time.Time
			idv             *float64
			ncb             *int
			claimTaken      *bool
			addons          []string
			odPrem          *float64
			tpPrem          *float64
			netPrem         *float64
			gstAmt          *float64
			grossPrem       *float64
			renewalStatus   *string
			nextFollowup    *time.Time
			lastWA          *time.Time
			followupNotes   *string
			policyCreatedAt *time.Time
			policyUpdatedAt *time.Time
		)
		if err := rows.Scan(
			&v.ID, &v.ClientID, &v.RegistrationNumber, &v.IsUnregisteredNew, &v.VehicleCategory, &v.VehicleSubtype,
			&v.MakeAndModel, &v.FuelType, &v.ManufacturingYear, &v.EngineNumber, &v.ChassisNumber,
			&v.HypothecationFinancer, &v.CreatedAt, &v.UpdatedAt,
			&policyID, &prevPolicyID, &insurerName, &policyNumber, &policyType,
			&startDate, &expiryDate, &tpExpiry,
			&idv, &ncb, &claimTaken,
			&addons, &odPrem, &tpPrem,
			&netPrem, &gstAmt, &grossPrem,
			&renewalStatus, &nextFollowup, &lastWA, &followupNotes,
			&policyCreatedAt, &policyUpdatedAt,
		); err != nil {
			return ClientDetail{}, fmt.Errorf("scan client vehicle: %w", err)
		}

		if policyID != nil && startDate != nil && expiryDate != nil {
			p := &Policy{
				ID:                     *policyID,
				VehicleID:              v.ID,
				PreviousPolicyID:       prevPolicyID,
				InsurerName:            derefString(insurerName),
				PolicyNumber:           derefString(policyNumber),
				PolicyType:             derefString(policyType),
				InsuredDeclaredValue:   derefFloat(idv),
				NoClaimBonusPercent:    derefInt(ncb),
				ClaimTakenPreviousYear: derefBool(claimTaken),
				Addons:                 addons,
				OwnDamagePremiumINR:    derefFloat(odPrem),
				ThirdPartyPremiumINR:   derefFloat(tpPrem),
				NetPremiumINR:          derefFloat(netPrem),
				GSTAmountINR:           derefFloat(gstAmt),
				GrossPremiumINR:        derefFloat(grossPrem),
				RenewalStatus:          derefString(renewalStatus),
				LastWhatsAppRemindedAt: lastWA,
				FollowupNotes:          derefString(followupNotes),
				CreatedAt:              derefTime(policyCreatedAt),
				UpdatedAt:              derefTime(policyUpdatedAt),
			}
			enrichPolicy(p, *startDate, *expiryDate, tpExpiry, nextFollowup, todayIST)
			v.LatestPolicy = p
		}
		v.ActivePolicies = make([]Policy, 0)
		detail.Vehicles = append(detail.Vehicles, v)
	}
	if err := rows.Err(); err != nil {
		return ClientDetail{}, fmt.Errorf("iterate client vehicles: %w", err)
	}

	// Batch-load all open (non-RENEWED, non-LOST) policies for every vehicle in one query so
	// concurrent split-insurer policies (e.g. SAOD from Company A + TP_ONLY from Company B) both render.
	if len(detail.Vehicles) > 0 {
		vehicleIndexByID := make(map[string]int, len(detail.Vehicles))
		vehicleIDs := make([]string, 0, len(detail.Vehicles))
		for i := range detail.Vehicles {
			vehicleIndexByID[detail.Vehicles[i].ID] = i
			vehicleIDs = append(vehicleIDs, detail.Vehicles[i].ID)
		}

		const activePoliciesSQL = `
			SELECT
				id, vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
				policy_start_date, policy_expiry_date, third_party_expiry_date,
				insured_declared_value_inr::float8, no_claim_bonus_percent, claim_taken_previous_year,
				addons, own_damage_premium_inr::float8, third_party_premium_inr::float8,
				net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
				renewal_status, next_followup_date, last_whatsapp_reminded_at, followup_notes,
				created_at, updated_at
			FROM policies
			WHERE vehicle_id = ANY($1::uuid[])
			  AND renewal_status NOT IN ('RENEWED', 'LOST')
			ORDER BY policy_expiry_date ASC, created_at DESC
		`
		activeRows, activeErr := s.pool.Query(ctx, activePoliciesSQL, vehicleIDs)
		if activeErr != nil {
			return ClientDetail{}, fmt.Errorf("load active vehicle policies: %w", activeErr)
		}
		defer activeRows.Close()

		for activeRows.Next() {
			p, scanErr := scanPolicyRow(activeRows, todayIST)
			if scanErr != nil {
				return ClientDetail{}, fmt.Errorf("scan active vehicle policy: %w", scanErr)
			}
			if idx, ok := vehicleIndexByID[p.VehicleID]; ok {
				detail.Vehicles[idx].ActivePolicies = append(detail.Vehicles[idx].ActivePolicies, p)
			}
		}
		if err := activeRows.Err(); err != nil {
			return ClientDetail{}, fmt.Errorf("iterate active vehicle policies: %w", err)
		}
	}

	_ = s.pool.QueryRow(
		ctx,
		`SELECT COUNT(*) FROM documents d
		 WHERE d.client_id = $1
		    OR d.vehicle_id IN (SELECT id FROM vehicles WHERE client_id = $1)`,
		clientID,
	).Scan(&detail.DocumentCount)

	return detail, nil
}

func (s *Store) UpdateClient(ctx context.Context, clientID string, input UpdateClientInput) (Client, error) {
	sets := make([]string, 0, 7)
	args := []any{clientID}

	if input.FullName != nil {
		args = append(args, *input.FullName)
		sets = append(sets, fmt.Sprintf("full_name = $%d", len(args)))
	}
	if input.MobileNumber != nil {
		args = append(args, *input.MobileNumber)
		sets = append(sets, fmt.Sprintf("mobile_number = $%d", len(args)))
	}
	if input.ClearWhatsApp {
		sets = append(sets, "whatsapp_number = NULL")
	} else if input.WhatsAppNumber != nil {
		args = append(args, *input.WhatsAppNumber)
		sets = append(sets, fmt.Sprintf("whatsapp_number = $%d", len(args)))
	}
	if input.City != nil {
		args = append(args, *input.City)
		sets = append(sets, fmt.Sprintf("city = $%d", len(args)))
	}
	if input.Address != nil {
		args = append(args, *input.Address)
		sets = append(sets, fmt.Sprintf("address = $%d", len(args)))
	}
	if input.SubAgentName != nil {
		args = append(args, *input.SubAgentName)
		sets = append(sets, fmt.Sprintf("sub_agent_name = $%d", len(args)))
	}
	if input.Notes != nil {
		args = append(args, *input.Notes)
		sets = append(sets, fmt.Sprintf("notes = $%d", len(args)))
	}

	if len(sets) == 0 {
		var c Client
		err := s.pool.QueryRow(ctx,
			`SELECT id, full_name, mobile_number, whatsapp_number, city, address, sub_agent_name, notes, created_at, updated_at FROM clients WHERE id = $1`,
			clientID,
		).Scan(&c.ID, &c.FullName, &c.MobileNumber, &c.WhatsAppNumber, &c.City, &c.Address, &c.SubAgentName, &c.Notes, &c.CreatedAt, &c.UpdatedAt)
		return c, mapPGError(err)
	}

	updateSQL := fmt.Sprintf(
		`UPDATE clients SET %s WHERE id = $1
		 RETURNING id, full_name, mobile_number, whatsapp_number, city, address, sub_agent_name, notes, created_at, updated_at`,
		strings.Join(sets, ", "),
	)
	var c Client
	err := s.pool.QueryRow(ctx, updateSQL, args...).Scan(
		&c.ID, &c.FullName, &c.MobileNumber, &c.WhatsAppNumber,
		&c.City, &c.Address, &c.SubAgentName, &c.Notes, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return c, mapPGError(err)
	}
	s.InvalidateSummaryCaches()
	return c, nil
}

func (s *Store) DeleteClient(ctx context.Context, clientID string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM clients WHERE id = $1`, clientID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	s.InvalidateSummaryCaches()
	return nil
}

func (s *Store) CreateVehicle(ctx context.Context, input CreateVehicleInput) (Vehicle, error) {
	const insertSQL = `
		INSERT INTO vehicles (
			client_id, registration_number, is_unregistered_new, vehicle_category, vehicle_subtype,
			make_and_model, fuel_type, manufacturing_year, engine_number, chassis_number, hypothecation_financer
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		RETURNING id, client_id, registration_number, is_unregistered_new, vehicle_category, vehicle_subtype,
		          make_and_model, fuel_type, manufacturing_year, engine_number, chassis_number,
		          hypothecation_financer, created_at, updated_at
	`
	var v Vehicle
	err := s.pool.QueryRow(
		ctx,
		insertSQL,
		input.ClientID, input.RegistrationNumber, input.IsUnregisteredNew, input.VehicleCategory, input.VehicleSubtype,
		input.MakeAndModel, input.FuelType, input.ManufacturingYear, input.EngineNumber,
		input.ChassisNumber, input.HypothecationFinancer,
	).Scan(
		&v.ID, &v.ClientID, &v.RegistrationNumber, &v.IsUnregisteredNew, &v.VehicleCategory, &v.VehicleSubtype,
		&v.MakeAndModel, &v.FuelType, &v.ManufacturingYear, &v.EngineNumber, &v.ChassisNumber,
		&v.HypothecationFinancer, &v.CreatedAt, &v.UpdatedAt,
	)
	if err != nil {
		return v, mapPGError(err)
	}
	s.InvalidateSummaryCaches()
	return v, nil
}

func (s *Store) GetVehicleDetail(ctx context.Context, vehicleID string, todayIST time.Time) (VehicleDetail, error) {
	var detail VehicleDetail
	err := s.pool.QueryRow(
		ctx,
		`SELECT
			v.id, v.client_id, v.registration_number, v.is_unregistered_new, v.vehicle_category, v.vehicle_subtype,
			v.make_and_model, v.fuel_type, v.manufacturing_year, v.engine_number, v.chassis_number,
			v.hypothecation_financer, v.created_at, v.updated_at,
			c.id, c.full_name, c.mobile_number, c.whatsapp_number, c.city, c.address,
			c.sub_agent_name, c.notes, c.created_at, c.updated_at
		 FROM vehicles v
		 INNER JOIN clients c ON c.id = v.client_id
		 WHERE v.id = $1`,
		vehicleID,
	).Scan(
		&detail.ID, &detail.ClientID, &detail.RegistrationNumber, &detail.IsUnregisteredNew, &detail.VehicleCategory, &detail.VehicleSubtype,
		&detail.MakeAndModel, &detail.FuelType, &detail.ManufacturingYear, &detail.EngineNumber, &detail.ChassisNumber,
		&detail.HypothecationFinancer, &detail.CreatedAt, &detail.UpdatedAt,
		&detail.Client.ID, &detail.Client.FullName, &detail.Client.MobileNumber, &detail.Client.WhatsAppNumber,
		&detail.Client.City, &detail.Client.Address, &detail.Client.SubAgentName, &detail.Client.Notes,
		&detail.Client.CreatedAt, &detail.Client.UpdatedAt,
	)
	if err != nil {
		return VehicleDetail{}, mapPGError(err)
	}

	rows, err := s.pool.Query(
		ctx,
		`SELECT
			id, vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
			policy_start_date, policy_expiry_date, third_party_expiry_date,
			insured_declared_value_inr::float8, no_claim_bonus_percent, claim_taken_previous_year,
			addons, own_damage_premium_inr::float8, third_party_premium_inr::float8,
			net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
			renewal_status, next_followup_date, last_whatsapp_reminded_at, followup_notes,
			created_at, updated_at
		 FROM policies
		 WHERE vehicle_id = $1
		 ORDER BY policy_expiry_date DESC, created_at DESC`,
		vehicleID,
	)
	if err != nil {
		return VehicleDetail{}, fmt.Errorf("load vehicle policies: %w", err)
	}
	defer rows.Close()

	detail.Policies = make([]Policy, 0)
	for rows.Next() {
		p, err := scanPolicyRow(rows, todayIST)
		if err != nil {
			return VehicleDetail{}, err
		}
		detail.Policies = append(detail.Policies, p)
	}
	if err := rows.Err(); err != nil {
		return VehicleDetail{}, fmt.Errorf("iterate vehicle policies: %w", err)
	}

	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM documents WHERE vehicle_id = $1`, vehicleID).Scan(&detail.DocumentCount)
	return detail, nil
}

func (s *Store) UpdateVehicle(ctx context.Context, vehicleID string, input UpdateVehicleInput) (Vehicle, error) {
	sets := make([]string, 0, 10)
	args := []any{vehicleID}

	if input.RegistrationNumber != nil {
		args = append(args, *input.RegistrationNumber)
		sets = append(sets, fmt.Sprintf("registration_number = $%d", len(args)))
	}
	if input.IsUnregisteredNew != nil {
		args = append(args, *input.IsUnregisteredNew)
		sets = append(sets, fmt.Sprintf("is_unregistered_new = $%d", len(args)))
	}
	if input.VehicleCategory != nil {
		args = append(args, *input.VehicleCategory)
		sets = append(sets, fmt.Sprintf("vehicle_category = $%d", len(args)))
		if input.VehicleSubtype == nil {
			// Prevent stale cross-category subtype (e.g. SCOOTER on 4W_PRIVATE) when category changes.
			sets = append(sets, "vehicle_subtype = ''")
		}
	}
	if input.VehicleSubtype != nil {
		args = append(args, *input.VehicleSubtype)
		sets = append(sets, fmt.Sprintf("vehicle_subtype = $%d", len(args)))
	}
	if input.MakeAndModel != nil {
		args = append(args, *input.MakeAndModel)
		sets = append(sets, fmt.Sprintf("make_and_model = $%d", len(args)))
	}
	if input.FuelType != nil {
		args = append(args, *input.FuelType)
		sets = append(sets, fmt.Sprintf("fuel_type = $%d", len(args)))
	}
	if input.ClearManufacturingYr {
		sets = append(sets, "manufacturing_year = NULL")
	} else if input.ManufacturingYear != nil {
		args = append(args, *input.ManufacturingYear)
		sets = append(sets, fmt.Sprintf("manufacturing_year = $%d", len(args)))
	}
	if input.EngineNumber != nil {
		args = append(args, *input.EngineNumber)
		sets = append(sets, fmt.Sprintf("engine_number = $%d", len(args)))
	}
	if input.ChassisNumber != nil {
		args = append(args, *input.ChassisNumber)
		sets = append(sets, fmt.Sprintf("chassis_number = $%d", len(args)))
	}
	if input.HypothecationFinancer != nil {
		args = append(args, *input.HypothecationFinancer)
		sets = append(sets, fmt.Sprintf("hypothecation_financer = $%d", len(args)))
	}

	if len(sets) == 0 {
		var v Vehicle
		err := s.pool.QueryRow(ctx,
			`SELECT id, client_id, registration_number, is_unregistered_new, vehicle_category, vehicle_subtype,
			        make_and_model, fuel_type, manufacturing_year, engine_number, chassis_number,
			        hypothecation_financer, created_at, updated_at
			 FROM vehicles WHERE id = $1`,
			vehicleID,
		).Scan(&v.ID, &v.ClientID, &v.RegistrationNumber, &v.IsUnregisteredNew, &v.VehicleCategory, &v.VehicleSubtype,
			&v.MakeAndModel, &v.FuelType, &v.ManufacturingYear, &v.EngineNumber, &v.ChassisNumber,
			&v.HypothecationFinancer, &v.CreatedAt, &v.UpdatedAt)
		return v, mapPGError(err)
	}

	updateSQL := fmt.Sprintf(
		`UPDATE vehicles SET %s WHERE id = $1
		 RETURNING id, client_id, registration_number, is_unregistered_new, vehicle_category, vehicle_subtype,
		           make_and_model, fuel_type, manufacturing_year, engine_number, chassis_number,
		           hypothecation_financer, created_at, updated_at`,
		strings.Join(sets, ", "),
	)
	var v Vehicle
	err := s.pool.QueryRow(ctx, updateSQL, args...).Scan(
		&v.ID, &v.ClientID, &v.RegistrationNumber, &v.IsUnregisteredNew, &v.VehicleCategory, &v.VehicleSubtype,
		&v.MakeAndModel, &v.FuelType, &v.ManufacturingYear, &v.EngineNumber, &v.ChassisNumber,
		&v.HypothecationFinancer, &v.CreatedAt, &v.UpdatedAt,
	)
	if err != nil {
		return v, mapPGError(err)
	}
	s.InvalidateSummaryCaches()
	return v, nil
}

func (s *Store) DeleteVehicle(ctx context.Context, vehicleID string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM vehicles WHERE id = $1`, vehicleID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	s.InvalidateSummaryCaches()
	return nil
}

// ListRenewals powers the Renewals Queue with IST expiry window filters, category/insurer/status filters, and pagination.
func (s *Store) ListRenewals(ctx context.Context, filter RenewalFilter, todayIST time.Time) ([]RenewalQueueItem, int, error) {
	whereClauses := []string{"1=1"}
	args := make([]any, 0, 8)

	// Exclude superseded historical policies unless the caller explicitly requests RENEWED status.
	if filter.Status != "" {
		args = append(args, filter.Status)
		whereClauses = append(whereClauses, fmt.Sprintf("p.renewal_status = $%d", len(args)))
	} else {
		whereClauses = append(whereClauses, "p.renewal_status <> 'RENEWED'")
	}

	switch filter.Window {
	case "7d":
		args = append(args, todayIST)
		idx := len(args)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date BETWEEN $%d::date AND ($%d::date + 7)", idx, idx))
	case "30d":
		args = append(args, todayIST)
		idx := len(args)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date BETWEEN $%d::date AND ($%d::date + 30)", idx, idx))
	case "break_in":
		args = append(args, todayIST)
		idx := len(args)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date BETWEEN ($%d::date - 90) AND ($%d::date - 1)", idx, idx))
	case "lapsed":
		args = append(args, todayIST)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date < $%d::date", len(args)))
	case "followup_today":
		args = append(args, todayIST)
		whereClauses = append(whereClauses, fmt.Sprintf("p.next_followup_date IS NOT NULL AND p.next_followup_date <= $%d::date", len(args)))
	}

	if filter.FromDate != nil {
		args = append(args, *filter.FromDate)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date >= $%d::date", len(args)))
	}
	if filter.ToDate != nil {
		args = append(args, *filter.ToDate)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date <= $%d::date", len(args)))
	}
	if filter.Category != "" {
		args = append(args, filter.Category)
		whereClauses = append(whereClauses, fmt.Sprintf("v.vehicle_category = $%d", len(args)))
	}
	if filter.Insurer != "" {
		args = append(args, "%"+filter.Insurer+"%")
		whereClauses = append(whereClauses, fmt.Sprintf("p.insurer_name ILIKE $%d", len(args)))
	}
	if filter.SubAgent != "" {
		args = append(args, filter.SubAgent)
		whereClauses = append(whereClauses, fmt.Sprintf("LOWER(c.sub_agent_name) = LOWER($%d)", len(args)))
	}
	if filter.Search != "" {
		trimmedSearch := strings.TrimSpace(filter.Search)
		if len([]rune(trimmedSearch)) < 3 {
			prefixUpper := strings.ToUpper(NormalizeCompactSearch(trimmedSearch)) + "%"
			prefixLower := strings.ToLower(trimmedSearch) + "%"
			prefixRaw := trimmedSearch + "%"
			args = append(args, prefixUpper, prefixLower, prefixRaw)
			uIdx := len(args) - 2
			lIdx := len(args) - 1
			rIdx := len(args)
			whereClauses = append(whereClauses, fmt.Sprintf(`(
				p.vehicle_id IN (
					SELECT v_s.id FROM vehicles v_s WHERE v_s.registration_number LIKE $%d
					UNION
					SELECT v_c.id FROM vehicles v_c INNER JOIN clients c_s ON c_s.id = v_c.client_id
					WHERE LOWER(c_s.full_name) LIKE $%d OR c_s.mobile_number LIKE $%d
				)
			)`, uIdx, lIdx, rIdx))
		} else {
			like := "%" + trimmedSearch + "%"
			compact := NormalizeCompactSearch(trimmedSearch)
			compactLike := like
			if compact != "" {
				compactLike = "%" + compact + "%"
			}
			args = append(args, like, compactLike)
			likeIdx := len(args) - 1
			compactIdx := len(args)
			whereClauses = append(whereClauses, fmt.Sprintf(`(
				p.vehicle_id IN (
					SELECT v_s.id FROM vehicles v_s WHERE v_s.registration_number ILIKE $%d
					UNION
					SELECT v_c.id FROM vehicles v_c INNER JOIN clients c_s ON c_s.id = v_c.client_id
					WHERE c_s.full_name ILIKE $%d OR c_s.mobile_number ILIKE $%d
				)
				OR (p.policy_number <> '' AND p.policy_number ILIKE $%d)
			)`, compactIdx, likeIdx, likeIdx, likeIdx))
		}
	}

	whereSQL := strings.Join(whereClauses, " AND ")

	const joinsSQL = `
		FROM policies p
		INNER JOIN vehicles v ON v.id = p.vehicle_id
		INNER JOIN clients c ON c.id = v.client_id
	`

	var totalCount int
	if err := s.pool.QueryRow(ctx, "SELECT COUNT(*) "+joinsSQL+" WHERE "+whereSQL, args...).Scan(&totalCount); err != nil {
		return nil, 0, fmt.Errorf("count renewals: %w", err)
	}

	args = append(args, filter.Limit, filter.Offset)
	limitIdx := len(args) - 1
	offsetIdx := len(args)

	listSQL := fmt.Sprintf(`
		SELECT
			p.id, p.vehicle_id, p.previous_policy_id, p.insurer_name, p.policy_number, p.policy_type,
			p.policy_start_date, p.policy_expiry_date, p.third_party_expiry_date,
			p.insured_declared_value_inr::float8, p.no_claim_bonus_percent, p.claim_taken_previous_year,
			p.addons, p.own_damage_premium_inr::float8, p.third_party_premium_inr::float8,
			p.net_premium_inr::float8, p.gst_amount_inr::float8, p.gross_premium_inr::float8,
			p.renewal_status, p.next_followup_date, p.last_whatsapp_reminded_at, p.followup_notes,
			p.created_at, p.updated_at,
			v.registration_number, v.is_unregistered_new, v.vehicle_category, v.vehicle_subtype, v.make_and_model, v.fuel_type,
			c.id, c.full_name, c.mobile_number, c.whatsapp_number, c.sub_agent_name
		%s
		WHERE %s
		ORDER BY p.policy_expiry_date ASC, p.created_at DESC
		LIMIT $%d OFFSET $%d
	`, joinsSQL, whereSQL, limitIdx, offsetIdx)

	rows, err := s.pool.Query(ctx, listSQL, args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list renewals: %w", err)
	}
	defer rows.Close()

	items := make([]RenewalQueueItem, 0, filter.Limit)
	for rows.Next() {
		var (
			item         RenewalQueueItem
			startDate    time.Time
			expiryDate   time.Time
			tpExpiry     *time.Time
			nextFollowup *time.Time
		)
		if err := rows.Scan(
			&item.ID, &item.VehicleID, &item.PreviousPolicyID, &item.InsurerName, &item.PolicyNumber, &item.PolicyType,
			&startDate, &expiryDate, &tpExpiry,
			&item.InsuredDeclaredValue, &item.NoClaimBonusPercent, &item.ClaimTakenPreviousYear,
			&item.Addons, &item.OwnDamagePremiumINR, &item.ThirdPartyPremiumINR,
			&item.NetPremiumINR, &item.GSTAmountINR, &item.GrossPremiumINR,
			&item.RenewalStatus, &nextFollowup, &item.LastWhatsAppRemindedAt, &item.FollowupNotes,
			&item.CreatedAt, &item.UpdatedAt,
			&item.VehicleRegistrationNumber, &item.IsUnregisteredNew, &item.VehicleCategory, &item.VehicleSubtype, &item.MakeAndModel, &item.FuelType,
			&item.ClientID, &item.ClientFullName, &item.ClientMobileNumber, &item.ClientWhatsAppNumber, &item.SubAgentName,
		); err != nil {
			return nil, 0, fmt.Errorf("scan renewal row: %w", err)
		}
		enrichPolicy(&item.Policy, startDate, expiryDate, tpExpiry, nextFollowup, todayIST)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate renewals: %w", err)
	}

	return items, totalCount, nil
}

func (s *Store) CreatePolicy(ctx context.Context, input CreatePolicyInput, todayIST time.Time) (Policy, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Policy{}, fmt.Errorf("begin create policy tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	p, err := insertPolicyRow(ctx, tx, input, todayIST)
	if err != nil {
		return Policy{}, err
	}

	if input.RenewalStatus != RenewalStatusLost {
		if err := markSupersededPoliciesRenewed(ctx, tx, input.VehicleID, p.ID, input.PolicyType, input.PolicyExpiryDate); err != nil {
			return Policy{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Policy{}, fmt.Errorf("commit create policy tx: %w", err)
	}
	s.InvalidateSummaryCaches()
	return p, nil
}

// CreateSplitPolicies atomically creates a concurrent Standalone OD (SAOD) policy from Company A
// and Third-Party (TP_ONLY) policy from Company B on the same vehicle inside one transaction.
func (s *Store) CreateSplitPolicies(
	ctx context.Context,
	odInput CreatePolicyInput,
	tpInput CreatePolicyInput,
	todayIST time.Time,
) (Policy, Policy, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Policy{}, Policy{}, fmt.Errorf("begin create split policies tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	odInput.PolicyType = PolicyTypeSAOD
	tpInput.PolicyType = PolicyTypeTPOnly
	if odInput.ThirdPartyExpiryDate == nil {
		tpExp := tpInput.PolicyExpiryDate
		odInput.ThirdPartyExpiryDate = &tpExp
	}

	tpPolicy, err := insertPolicyRow(ctx, tx, tpInput, todayIST)
	if err != nil {
		return Policy{}, Policy{}, err
	}
	odPolicy, err := insertPolicyRow(ctx, tx, odInput, todayIST)
	if err != nil {
		return Policy{}, Policy{}, err
	}

	if odInput.RenewalStatus != RenewalStatusLost {
		if err := markSupersededPoliciesRenewed(ctx, tx, odInput.VehicleID, odPolicy.ID, PolicyTypeSAOD, odInput.PolicyExpiryDate); err != nil {
			return Policy{}, Policy{}, err
		}
	}
	if tpInput.RenewalStatus != RenewalStatusLost {
		if err := markSupersededPoliciesRenewed(ctx, tx, tpInput.VehicleID, tpPolicy.ID, PolicyTypeTPOnly, tpInput.PolicyExpiryDate); err != nil {
			return Policy{}, Policy{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Policy{}, Policy{}, fmt.Errorf("commit create split policies tx: %w", err)
	}
	s.InvalidateSummaryCaches()
	return odPolicy, tpPolicy, nil
}

// restoreComplementarySplitPolicies breaks cross-type (SAOD <-> TP_ONLY) renewal links and
// restores any unexpired complementary split-cover policy that was mistakenly marked RENEWED
// before the edited policy was corrected to SAOD or TP_ONLY.
func restoreComplementarySplitPolicies(
	ctx context.Context,
	execer policyExecer,
	vehicleID string,
	policyID string,
	policyType string,
	todayIST time.Time,
) error {
	var compType string
	switch policyType {
	case PolicyTypeSAOD:
		compType = PolicyTypeTPOnly
	case PolicyTypeTPOnly:
		compType = PolicyTypeSAOD
	default:
		return nil
	}

	// Break invalid cross-type previous_policy_id links in either direction.
	if _, err := execer.Exec(
		ctx,
		`UPDATE policies
		 SET previous_policy_id = NULL
		 WHERE id = $1
		   AND previous_policy_id IN (
		       SELECT id FROM policies WHERE vehicle_id = $2 AND policy_type = $3
		   )`,
		policyID, vehicleID, compType,
	); err != nil {
		return fmt.Errorf("clear cross-type previous_policy_id: %w", err)
	}

	if _, err := execer.Exec(
		ctx,
		`UPDATE policies
		 SET previous_policy_id = NULL
		 WHERE vehicle_id = $1
		   AND policy_type = $2
		   AND previous_policy_id = $3`,
		vehicleID, compType, policyID,
	); err != nil {
		return fmt.Errorf("clear reverse cross-type previous_policy_id: %w", err)
	}

	// Restore any unexpired complementary policy stuck in RENEWED with no genuinely superseding policy.
	if _, err := execer.Exec(
		ctx,
		`UPDATE policies AS old_p
		 SET renewal_status = 'ACTIVE'
		 WHERE old_p.vehicle_id = $1
		   AND old_p.id <> $2
		   AND old_p.policy_type = $3
		   AND old_p.renewal_status = 'RENEWED'
		   AND old_p.policy_expiry_date >= $4::date
		   AND NOT EXISTS (
		       SELECT 1 FROM policies AS child_p
		       WHERE child_p.previous_policy_id = old_p.id
		   )
		   AND NOT EXISTS (
		       SELECT 1 FROM policies AS newer_p
		       WHERE newer_p.vehicle_id = old_p.vehicle_id
		         AND newer_p.id <> old_p.id
		         AND newer_p.renewal_status <> 'LOST'
		         AND newer_p.policy_expiry_date > old_p.policy_expiry_date
		         AND (newer_p.policy_type = 'COMPREHENSIVE' OR newer_p.policy_type = old_p.policy_type)
		   )`,
		vehicleID, policyID, compType, todayIST,
	); err != nil {
		return fmt.Errorf("restore complementary split policies: %w", err)
	}
	return nil
}

type policyExecer interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
}

// markSupersededPoliciesRenewed marks earlier expiring compatible policies on the same vehicle as RENEWED
// so adding a newer policy via + Add Policy or CSV Import never leaves ghost Break-in rows on the Renewals Desk.
func markSupersededPoliciesRenewed(
	ctx context.Context,
	execer policyExecer,
	vehicleID string,
	newPolicyID string,
	newPolicyType string,
	newExpiryDate time.Time,
) error {
	_, err := execer.Exec(
		ctx,
		`UPDATE policies
		 SET renewal_status = 'RENEWED'
		 WHERE vehicle_id = $1
		   AND id <> $2
		   AND renewal_status NOT IN ('RENEWED', 'LOST')
		   AND policy_expiry_date < $3
		   AND NOT (policy_type = 'SAOD' AND $4 = 'TP_ONLY')
		   AND NOT (policy_type = 'TP_ONLY' AND $4 = 'SAOD')`,
		vehicleID,
		newPolicyID,
		newExpiryDate,
		newPolicyType,
	)
	if err != nil {
		return fmt.Errorf("mark superseded policies renewed: %w", err)
	}
	return nil
}

type policyQueryRower interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func insertPolicyRow(ctx context.Context, q policyQueryRower, input CreatePolicyInput, todayIST time.Time) (Policy, error) {
	const insertSQL = `
		INSERT INTO policies (
			vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
			policy_start_date, policy_expiry_date, third_party_expiry_date,
			insured_declared_value_inr, no_claim_bonus_percent, claim_taken_previous_year, addons,
			own_damage_premium_inr, third_party_premium_inr, net_premium_inr, gst_amount_inr, gross_premium_inr,
			renewal_status, next_followup_date, followup_notes, created_by_user_id
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
		RETURNING
			id, vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
			policy_start_date, policy_expiry_date, third_party_expiry_date,
			insured_declared_value_inr::float8, no_claim_bonus_percent, claim_taken_previous_year,
			addons, own_damage_premium_inr::float8, third_party_premium_inr::float8,
			net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
			renewal_status, next_followup_date, last_whatsapp_reminded_at, followup_notes,
			created_at, updated_at
	`
	row := q.QueryRow(
		ctx,
		insertSQL,
		input.VehicleID, input.PreviousPolicyID, input.InsurerName, input.PolicyNumber, input.PolicyType,
		input.PolicyStartDate, input.PolicyExpiryDate, input.ThirdPartyExpiryDate,
		input.InsuredDeclaredValue, input.NoClaimBonusPercent, input.ClaimTakenPreviousYear, input.Addons,
		input.OwnDamagePremiumINR, input.ThirdPartyPremiumINR, input.NetPremiumINR, input.GSTAmountINR, input.GrossPremiumINR,
		input.RenewalStatus, input.NextFollowupDate, input.FollowupNotes, input.CreatedByUser,
	)
	p, err := scanPolicyRow(row, todayIST)
	return p, mapPGError(err)
}

func (s *Store) GetPolicyDetail(ctx context.Context, policyID string, todayIST time.Time) (PolicyDetail, error) {
	var (
		detail       PolicyDetail
		startDate    time.Time
		expiryDate   time.Time
		tpExpiry     *time.Time
		nextFollowup *time.Time
	)
	err := s.pool.QueryRow(
		ctx,
		`SELECT
			p.id, p.vehicle_id, p.previous_policy_id, p.insurer_name, p.policy_number, p.policy_type,
			p.policy_start_date, p.policy_expiry_date, p.third_party_expiry_date,
			p.insured_declared_value_inr::float8, p.no_claim_bonus_percent, p.claim_taken_previous_year,
			p.addons, p.own_damage_premium_inr::float8, p.third_party_premium_inr::float8,
			p.net_premium_inr::float8, p.gst_amount_inr::float8, p.gross_premium_inr::float8,
			p.renewal_status, p.next_followup_date, p.last_whatsapp_reminded_at, p.followup_notes,
			p.created_at, p.updated_at,
			v.id, v.client_id, v.registration_number, v.is_unregistered_new, v.vehicle_category, v.vehicle_subtype,
			v.make_and_model, v.fuel_type, v.manufacturing_year, v.engine_number, v.chassis_number,
			v.hypothecation_financer, v.created_at, v.updated_at,
			c.id, c.full_name, c.mobile_number, c.whatsapp_number, c.city, c.address,
			c.sub_agent_name, c.notes, c.created_at, c.updated_at
		 FROM policies p
		 INNER JOIN vehicles v ON v.id = p.vehicle_id
		 INNER JOIN clients c ON c.id = v.client_id
		 WHERE p.id = $1`,
		policyID,
	).Scan(
		&detail.ID, &detail.VehicleID, &detail.PreviousPolicyID, &detail.InsurerName, &detail.PolicyNumber, &detail.PolicyType,
		&startDate, &expiryDate, &tpExpiry,
		&detail.InsuredDeclaredValue, &detail.NoClaimBonusPercent, &detail.ClaimTakenPreviousYear,
		&detail.Addons, &detail.OwnDamagePremiumINR, &detail.ThirdPartyPremiumINR,
		&detail.NetPremiumINR, &detail.GSTAmountINR, &detail.GrossPremiumINR,
		&detail.RenewalStatus, &nextFollowup, &detail.LastWhatsAppRemindedAt, &detail.FollowupNotes,
		&detail.CreatedAt, &detail.UpdatedAt,
		&detail.Vehicle.ID, &detail.Vehicle.ClientID, &detail.Vehicle.RegistrationNumber, &detail.Vehicle.IsUnregisteredNew,
		&detail.Vehicle.VehicleCategory, &detail.Vehicle.VehicleSubtype, &detail.Vehicle.MakeAndModel, &detail.Vehicle.FuelType,
		&detail.Vehicle.ManufacturingYear, &detail.Vehicle.EngineNumber, &detail.Vehicle.ChassisNumber,
		&detail.Vehicle.HypothecationFinancer, &detail.Vehicle.CreatedAt, &detail.Vehicle.UpdatedAt,
		&detail.Client.ID, &detail.Client.FullName, &detail.Client.MobileNumber, &detail.Client.WhatsAppNumber,
		&detail.Client.City, &detail.Client.Address, &detail.Client.SubAgentName, &detail.Client.Notes,
		&detail.Client.CreatedAt, &detail.Client.UpdatedAt,
	)
	if err != nil {
		return PolicyDetail{}, mapPGError(err)
	}
	enrichPolicy(&detail.Policy, startDate, expiryDate, tpExpiry, nextFollowup, todayIST)
	return detail, nil
}

func (s *Store) UpdatePolicy(ctx context.Context, policyID string, input UpdatePolicyInput, todayIST time.Time) (Policy, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Policy{}, fmt.Errorf("begin update policy tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var existing ExistingPolicyState
	var existingVehicleID string
	var existingStatus string
	var existingAddons []string
	err = tx.QueryRow(
		ctx,
		`SELECT vehicle_id, renewal_status, policy_type, policy_start_date, policy_expiry_date, third_party_expiry_date,
		        own_damage_premium_inr::float8, third_party_premium_inr::float8,
		        net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
		        addons
		 FROM policies WHERE id = $1 FOR UPDATE`,
		policyID,
	).Scan(
		&existingVehicleID,
		&existingStatus,
		&existing.PolicyType,
		&existing.PolicyStartDate,
		&existing.PolicyExpiryDate,
		&existing.ThirdPartyExpiryDate,
		&existing.OwnDamagePremiumINR,
		&existing.ThirdPartyPremiumINR,
		&existing.NetPremiumINR,
		&existing.GSTAmountINR,
		&existing.GrossPremiumINR,
		&existingAddons,
	)
	if err != nil {
		return Policy{}, mapPGError(err)
	}

	if err := ValidateMergedPolicyDates(existing, input); err != nil {
		return Policy{}, err
	}

	financials, err := ResolveUpdatedPolicyFinancials(existing, input)
	if err != nil {
		return Policy{}, err
	}

	finalPolicyType := existing.PolicyType
	if input.PolicyType != nil && strings.TrimSpace(*input.PolicyType) != "" {
		finalPolicyType = strings.ToUpper(strings.TrimSpace(*input.PolicyType))
	}

	sets := make([]string, 0, 18)
	args := []any{policyID}

	if input.InsurerName != nil {
		args = append(args, *input.InsurerName)
		sets = append(sets, fmt.Sprintf("insurer_name = $%d", len(args)))
	}
	if input.PolicyNumber != nil {
		args = append(args, *input.PolicyNumber)
		sets = append(sets, fmt.Sprintf("policy_number = $%d", len(args)))
	}
	if input.PolicyType != nil {
		args = append(args, *input.PolicyType)
		sets = append(sets, fmt.Sprintf("policy_type = $%d", len(args)))
	}
	if input.PolicyStartDate != nil {
		args = append(args, *input.PolicyStartDate)
		sets = append(sets, fmt.Sprintf("policy_start_date = $%d", len(args)))
	}
	if input.PolicyExpiryDate != nil {
		args = append(args, *input.PolicyExpiryDate)
		sets = append(sets, fmt.Sprintf("policy_expiry_date = $%d", len(args)))
	}
	if input.ClearTPExpiry {
		sets = append(sets, "third_party_expiry_date = NULL")
	} else if input.ThirdPartyExpiryDate != nil {
		args = append(args, *input.ThirdPartyExpiryDate)
		sets = append(sets, fmt.Sprintf("third_party_expiry_date = $%d", len(args)))
	}
	if input.InsuredDeclaredValue != nil {
		args = append(args, *input.InsuredDeclaredValue)
		sets = append(sets, fmt.Sprintf("insured_declared_value_inr = $%d", len(args)))
	}
	if input.NoClaimBonusPercent != nil {
		args = append(args, *input.NoClaimBonusPercent)
		sets = append(sets, fmt.Sprintf("no_claim_bonus_percent = $%d", len(args)))
	}
	if input.ClaimTakenPreviousYear != nil {
		args = append(args, *input.ClaimTakenPreviousYear)
		sets = append(sets, fmt.Sprintf("claim_taken_previous_year = $%d", len(args)))
	}
	if input.HasAddons {
		args = append(args, FilterAddonsForPolicyType(finalPolicyType, input.Addons))
		sets = append(sets, fmt.Sprintf("addons = $%d", len(args)))
	} else if finalPolicyType == PolicyTypeTPOnly && existing.PolicyType != PolicyTypeTPOnly && len(existingAddons) > 0 {
		args = append(args, FilterAddonsForPolicyType(PolicyTypeTPOnly, existingAddons))
		sets = append(sets, fmt.Sprintf("addons = $%d", len(args)))
	}
	if financials.Updated {
		args = append(args, financials.OwnDamagePremiumINR)
		sets = append(sets, fmt.Sprintf("own_damage_premium_inr = $%d", len(args)))
		args = append(args, financials.ThirdPartyPremiumINR)
		sets = append(sets, fmt.Sprintf("third_party_premium_inr = $%d", len(args)))
		args = append(args, financials.NetPremiumINR)
		sets = append(sets, fmt.Sprintf("net_premium_inr = $%d", len(args)))
		args = append(args, financials.GSTAmountINR)
		sets = append(sets, fmt.Sprintf("gst_amount_inr = $%d", len(args)))
		args = append(args, financials.GrossPremiumINR)
		sets = append(sets, fmt.Sprintf("gross_premium_inr = $%d", len(args)))
	}
	if input.RenewalStatus != nil {
		args = append(args, *input.RenewalStatus)
		sets = append(sets, fmt.Sprintf("renewal_status = $%d", len(args)))
	}
	if input.ClearFollowupDate {
		sets = append(sets, "next_followup_date = NULL")
	} else if input.NextFollowupDate != nil {
		args = append(args, *input.NextFollowupDate)
		sets = append(sets, fmt.Sprintf("next_followup_date = $%d", len(args)))
	}
	if input.FollowupNotes != nil {
		args = append(args, *input.FollowupNotes)
		sets = append(sets, fmt.Sprintf("followup_notes = $%d", len(args)))
	}

	if len(sets) == 0 {
		detail, err := s.GetPolicyDetail(ctx, policyID, todayIST)
		return detail.Policy, err
	}

	updateSQL := fmt.Sprintf(`
		UPDATE policies SET %s WHERE id = $1
		RETURNING
			id, vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
			policy_start_date, policy_expiry_date, third_party_expiry_date,
			insured_declared_value_inr::float8, no_claim_bonus_percent, claim_taken_previous_year,
			addons, own_damage_premium_inr::float8, third_party_premium_inr::float8,
			net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
			renewal_status, next_followup_date, last_whatsapp_reminded_at, followup_notes,
			created_at, updated_at`,
		strings.Join(sets, ", "),
	)
	p, err := scanPolicyRow(tx.QueryRow(ctx, updateSQL, args...), todayIST)
	if err != nil {
		return Policy{}, mapPGError(err)
	}

	effectiveStatus := existingStatus
	if input.RenewalStatus != nil && strings.TrimSpace(*input.RenewalStatus) != "" {
		effectiveStatus = strings.ToUpper(strings.TrimSpace(*input.RenewalStatus))
	}
	effectiveExpiry := existing.PolicyExpiryDate
	if input.PolicyExpiryDate != nil {
		effectiveExpiry = *input.PolicyExpiryDate
	}

	// Self-heal split-cover status when a policy is corrected to SAOD or TP_ONLY
	// (e.g. mistakenly entered as COMPREHENSIVE, which superseded its sibling half).
	if finalPolicyType != existing.PolicyType {
		if finalPolicyType == PolicyTypeSAOD || finalPolicyType == PolicyTypeTPOnly {
			if err := restoreComplementarySplitPolicies(ctx, tx, existingVehicleID, policyID, finalPolicyType, todayIST); err != nil {
				return Policy{}, err
			}
		} else if finalPolicyType == PolicyTypeComprehensive && effectiveStatus != RenewalStatusLost && effectiveStatus != RenewalStatusRenewed {
			if err := markSupersededPoliciesRenewed(ctx, tx, existingVehicleID, policyID, finalPolicyType, effectiveExpiry); err != nil {
				return Policy{}, err
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Policy{}, fmt.Errorf("commit update policy tx: %w", err)
	}
	s.InvalidateSummaryCaches()
	return p, nil
}

// UpdatePolicyFollowup handles fast status/note updates and 1-click WhatsApp reminder timestamping.
func (s *Store) UpdatePolicyFollowup(ctx context.Context, policyID string, input UpdateFollowupInput, todayIST time.Time) (Policy, error) {
	sets := make([]string, 0, 4)
	args := []any{policyID}

	if input.RenewalStatus != nil {
		args = append(args, *input.RenewalStatus)
		sets = append(sets, fmt.Sprintf("renewal_status = $%d", len(args)))
	} else if input.MarkWhatsAppReminded {
		sets = append(sets, "renewal_status = CASE WHEN renewal_status IN ('ACTIVE', 'PENDING') THEN 'CONTACTED' ELSE renewal_status END")
	}

	if input.MarkWhatsAppReminded {
		sets = append(sets, "last_whatsapp_reminded_at = NOW()")
	}
	if input.ClearFollowupDate {
		sets = append(sets, "next_followup_date = NULL")
	} else if input.NextFollowupDate != nil {
		args = append(args, *input.NextFollowupDate)
		sets = append(sets, fmt.Sprintf("next_followup_date = $%d", len(args)))
	}
	if input.FollowupNotes != nil {
		args = append(args, *input.FollowupNotes)
		sets = append(sets, fmt.Sprintf("followup_notes = $%d", len(args)))
	}

	if len(sets) == 0 {
		detail, err := s.GetPolicyDetail(ctx, policyID, todayIST)
		return detail.Policy, err
	}

	updateSQL := fmt.Sprintf(`
		UPDATE policies SET %s WHERE id = $1
		RETURNING
			id, vehicle_id, previous_policy_id, insurer_name, policy_number, policy_type,
			policy_start_date, policy_expiry_date, third_party_expiry_date,
			insured_declared_value_inr::float8, no_claim_bonus_percent, claim_taken_previous_year,
			addons, own_damage_premium_inr::float8, third_party_premium_inr::float8,
			net_premium_inr::float8, gst_amount_inr::float8, gross_premium_inr::float8,
			renewal_status, next_followup_date, last_whatsapp_reminded_at, followup_notes,
			created_at, updated_at`,
		strings.Join(sets, ", "),
	)
	p, err := scanPolicyRow(s.pool.QueryRow(ctx, updateSQL, args...), todayIST)
	if err != nil {
		return p, mapPGError(err)
	}
	s.InvalidateSummaryCaches()
	return p, nil
}

// RenewPolicy atomically marks the existing policy RENEWED and creates the next-year policy linked via previous_policy_id.
func (s *Store) RenewPolicy(ctx context.Context, oldPolicyID string, input RenewPolicyInput, todayIST time.Time) (Policy, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Policy{}, fmt.Errorf("begin renew policy tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		oldVehicleID     string
		oldInsurerName   string
		oldPolicyType    string
		oldExpiryDate    time.Time
		oldTPExpiry      *time.Time
		oldIDV           float64
		oldNCB           int
		oldAddons        []string
		oldRenewalStatus string
	)
	err = tx.QueryRow(
		ctx,
		`SELECT vehicle_id, insurer_name, policy_type, policy_expiry_date, third_party_expiry_date,
		        insured_declared_value_inr::float8, no_claim_bonus_percent, addons, renewal_status
		 FROM policies WHERE id = $1 FOR UPDATE`,
		oldPolicyID,
	).Scan(
		&oldVehicleID, &oldInsurerName, &oldPolicyType, &oldExpiryDate, &oldTPExpiry,
		&oldIDV, &oldNCB, &oldAddons, &oldRenewalStatus,
	)
	if err != nil {
		return Policy{}, mapPGError(err)
	}
	if oldRenewalStatus == RenewalStatusRenewed {
		return Policy{}, ErrAlreadyRenewed
	}

	insurerName := oldInsurerName
	if input.InsurerName != nil && strings.TrimSpace(*input.InsurerName) != "" {
		insurerName = strings.TrimSpace(*input.InsurerName)
	}
	policyType := oldPolicyType
	if input.PolicyType != nil && *input.PolicyType != "" {
		policyType = *input.PolicyType
	}

	daysRemaining, _ := ClassifyRenewalUrgency(oldExpiryDate, todayIST)
	daysLapsed := 0
	if daysRemaining < 0 {
		daysLapsed = -daysRemaining
	}

	var startDate time.Time
	if input.PolicyStartDate != nil {
		startDate = *input.PolicyStartDate
	} else if daysLapsed > 0 {
		startDate = todayIST
	} else {
		startDate = oldExpiryDate.AddDate(0, 0, 1)
	}

	var expiryDate time.Time
	if input.PolicyExpiryDate != nil {
		expiryDate = *input.PolicyExpiryDate
	} else {
		expiryDate = CalculateOneYearExpiryDate(startDate)
	}
	if expiryDate.Before(startDate) {
		return Policy{}, ErrInvalidDateRange
	}

	tpExpiry := input.ThirdPartyExpiryDate
	if tpExpiry == nil && policyType == PolicyTypeSAOD {
		if oldTPExpiry != nil && !oldTPExpiry.Before(startDate) {
			tpExpiry = oldTPExpiry
		} else {
			var activeTPExpiry time.Time
			if err := tx.QueryRow(
				ctx,
				`SELECT policy_expiry_date
				 FROM policies
				 WHERE vehicle_id = $1
				   AND policy_type = 'TP_ONLY'
				   AND renewal_status NOT IN ('RENEWED', 'LOST')
				   AND policy_expiry_date >= $2::date
				 ORDER BY policy_expiry_date DESC
				 LIMIT 1`,
				oldVehicleID, startDate,
			).Scan(&activeTPExpiry); err == nil {
				tpExpiry = &activeTPExpiry
			}
		}
	}

	idv := oldIDV
	if input.InsuredDeclaredValue != nil {
		idv = *input.InsuredDeclaredValue
	}

	ncbPercent := SuggestNextNCBPercent(oldNCB, policyType, input.ClaimTakenPreviousYear, daysLapsed)
	if input.NoClaimBonusPercent != nil {
		ncbPercent = *input.NoClaimBonusPercent
	}

	addons := oldAddons
	if input.HasAddons {
		addons = input.Addons
	}
	addons = FilterAddonsForPolicyType(policyType, addons)

	odINR, tpINR := NormalizePolicyPremiumComponents(policyType, input.OwnDamagePremiumINR, input.ThirdPartyPremiumINR)
	netINR, gstINR, grossINR, err := ComputePremiumTotals(
		odINR,
		tpINR,
		input.GSTOverride,
		input.GrossOverride,
	)
	if err != nil {
		return Policy{}, err
	}
	if err := ValidatePolicyPremium(policyType, odINR, tpINR, netINR, gstINR, grossINR, false); err != nil {
		return Policy{}, err
	}

	if _, err := tx.Exec(ctx, `UPDATE policies SET renewal_status = 'RENEWED' WHERE id = $1`, oldPolicyID); err != nil {
		return Policy{}, fmt.Errorf("mark old policy renewed: %w", err)
	}

	prevID := oldPolicyID
	newPolicy, err := insertPolicyRow(ctx, tx, CreatePolicyInput{
		VehicleID:              oldVehicleID,
		PreviousPolicyID:       &prevID,
		InsurerName:            insurerName,
		PolicyNumber:           input.PolicyNumber,
		PolicyType:             policyType,
		PolicyStartDate:        startDate,
		PolicyExpiryDate:       expiryDate,
		ThirdPartyExpiryDate:   tpExpiry,
		InsuredDeclaredValue:   idv,
		NoClaimBonusPercent:    ncbPercent,
		ClaimTakenPreviousYear: input.ClaimTakenPreviousYear,
		Addons:                 addons,
		OwnDamagePremiumINR:    odINR,
		ThirdPartyPremiumINR:   tpINR,
		NetPremiumINR:          netINR,
		GSTAmountINR:           gstINR,
		GrossPremiumINR:        grossINR,
		RenewalStatus:          RenewalStatusActive,
		FollowupNotes:          input.FollowupNotes,
		CreatedByUser:          input.CreatedByUser,
	}, todayIST)
	if err != nil {
		return Policy{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return Policy{}, fmt.Errorf("commit renew policy tx: %w", err)
	}
	s.InvalidateSummaryCaches()
	return newPolicy, nil
}

func (s *Store) DeletePolicy(ctx context.Context, policyID string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM policies WHERE id = $1`, policyID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	s.InvalidateSummaryCaches()
	return nil
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanPolicyRow(scanner rowScanner, todayIST time.Time) (Policy, error) {
	var (
		p            Policy
		startDate    time.Time
		expiryDate   time.Time
		tpExpiry     *time.Time
		nextFollowup *time.Time
	)
	err := scanner.Scan(
		&p.ID, &p.VehicleID, &p.PreviousPolicyID, &p.InsurerName, &p.PolicyNumber, &p.PolicyType,
		&startDate, &expiryDate, &tpExpiry,
		&p.InsuredDeclaredValue, &p.NoClaimBonusPercent, &p.ClaimTakenPreviousYear,
		&p.Addons, &p.OwnDamagePremiumINR, &p.ThirdPartyPremiumINR,
		&p.NetPremiumINR, &p.GSTAmountINR, &p.GrossPremiumINR,
		&p.RenewalStatus, &nextFollowup, &p.LastWhatsAppRemindedAt, &p.FollowupNotes,
		&p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		return Policy{}, err
	}
	enrichPolicy(&p, startDate, expiryDate, tpExpiry, nextFollowup, todayIST)
	return p, nil
}

// ListPolicyAddonSuggestions reads from the trigger-maintained policy_addon_stats table (<1ms at 10L policies).
func (s *Store) ListPolicyAddonSuggestions(ctx context.Context, insurerName string) (PolicyAddonSuggestions, error) {
	result := PolicyAddonSuggestions{
		InsurerAddons: make([]string, 0),
		AgencyAddons:  make([]string, 0),
	}

	const agencySQL = `
		SELECT addon_name
		FROM policy_addon_stats
		GROUP BY addon_name
		ORDER BY SUM(usage_count) DESC, addon_name ASC
		LIMIT 50
	`
	agencyRows, err := s.pool.Query(ctx, agencySQL)
	if err != nil {
		return PolicyAddonSuggestions{}, fmt.Errorf("list agency policy addons: %w", err)
	}
	defer agencyRows.Close()
	for agencyRows.Next() {
		var tag string
		if err := agencyRows.Scan(&tag); err != nil {
			return PolicyAddonSuggestions{}, fmt.Errorf("scan agency policy addon: %w", err)
		}
		result.AgencyAddons = append(result.AgencyAddons, tag)
	}
	if err := agencyRows.Err(); err != nil {
		return PolicyAddonSuggestions{}, fmt.Errorf("iterate agency policy addons: %w", err)
	}

	insurer := strings.ToLower(strings.TrimSpace(insurerName))
	if insurer != "" {
		const insurerSQL = `
			SELECT addon_name
			FROM policy_addon_stats
			WHERE insurer_key = $1
			ORDER BY usage_count DESC, addon_name ASC
			LIMIT 30
		`
		insurerRows, err := s.pool.Query(ctx, insurerSQL, insurer)
		if err != nil {
			return PolicyAddonSuggestions{}, fmt.Errorf("list insurer policy addons: %w", err)
		}
		defer insurerRows.Close()
		for insurerRows.Next() {
			var tag string
			if err := insurerRows.Scan(&tag); err != nil {
				return PolicyAddonSuggestions{}, fmt.Errorf("scan insurer policy addon: %w", err)
			}
			result.InsurerAddons = append(result.InsurerAddons, tag)
		}
		if err := insurerRows.Err(); err != nil {
			return PolicyAddonSuggestions{}, fmt.Errorf("iterate insurer policy addons: %w", err)
		}
	}

	return result, nil
}

func derefString(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func derefFloat(v *float64) float64 {
	if v == nil {
		return 0
	}
	return *v
}

func derefInt(v *int) int {
	if v == nil {
		return 0
	}
	return *v
}

func derefBool(v *bool) bool {
	if v == nil {
		return false
	}
	return *v
}

func derefTime(v *time.Time) time.Time {
	if v == nil {
		return time.Time{}
	}
	return *v
}
