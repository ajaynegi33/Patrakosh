-- Patrakosh Stage 1: Repair existing split-cover (SAOD + TP_ONLY) policy records:
-- 1. Strip Own-Damage-only add-ons from any existing TP_ONLY policies (triggers sync policy_addon_stats).
-- 2. Break any invalid cross-type previous_policy_id links (SAOD <-> TP_ONLY do not renew each other).
-- 3. Restore wrongly-RENEWED unexpired SAOD/TP_ONLY policies back to ACTIVE when no genuinely
--    superseding COMPREHENSIVE or newer same-type policy exists on the same vehicle.

UPDATE policies
SET addons = COALESCE(
    (
        SELECT ARRAY_AGG(clean_tag ORDER BY ord)
        FROM (
            SELECT TRIM(tag) AS clean_tag, ord
            FROM unnest(policies.addons) WITH ORDINALITY AS t(tag, ord)
            WHERE TRIM(tag) <> ''
              AND LOWER(TRIM(tag)) NOT IN (
                  'zero dep',
                  'zero depreciation',
                  'depreciation waiver',
                  'engine protect',
                  'rsa',
                  'roadside assistance',
                  'rti',
                  'return to invoice',
                  'return to invoice (rti)',
                  'consumables',
                  'key cover',
                  'key replacement',
                  'tyre & rim protect',
                  'tyre protect',
                  'rim damage cover',
                  'ncb protect',
                  'loss of personal belongings',
                  'imt-23',
                  'imt 23',
                  'battery & charger protect',
                  'ev motor & cable cover',
                  'daily allowance',
                  'emi protector',
                  'hydrostatic lock',
                  'windshield / glass cover',
                  'outstation emergency cover',
                  'emergency transport & hotel',
                  'repair of glass, fiber & plastic',
                  'pay as you drive (payd)',
                  'towing charges'
              )
        ) filtered
    ),
    '{}'::text[]
)
WHERE policy_type = 'TP_ONLY'
  AND cardinality(addons) > 0;

UPDATE policies AS child_p
SET previous_policy_id = NULL
FROM policies AS parent_p
WHERE child_p.previous_policy_id = parent_p.id
  AND (
      (child_p.policy_type = 'TP_ONLY' AND parent_p.policy_type = 'SAOD')
      OR (child_p.policy_type = 'SAOD' AND parent_p.policy_type = 'TP_ONLY')
  );

UPDATE policies AS old_p
SET renewal_status = 'ACTIVE'
WHERE old_p.policy_type IN ('SAOD', 'TP_ONLY')
  AND old_p.renewal_status = 'RENEWED'
  AND old_p.policy_expiry_date >= CURRENT_DATE
  AND NOT EXISTS (
      SELECT 1
      FROM policies AS child_p
      WHERE child_p.previous_policy_id = old_p.id
  )
  AND NOT EXISTS (
      SELECT 1
      FROM policies AS newer_p
      WHERE newer_p.vehicle_id = old_p.vehicle_id
        AND newer_p.id <> old_p.id
        AND newer_p.renewal_status <> 'LOST'
        AND newer_p.policy_expiry_date > old_p.policy_expiry_date
        AND (
            newer_p.policy_type = 'COMPREHENSIVE'
            OR newer_p.policy_type = old_p.policy_type
        )
  );
