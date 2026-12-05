-- Patrakosh Stage 1: Data repair for historical policy rows:
-- 1. Backfill net_premium_inr and gross_premium_inr for rows previously saved with OD/TP/GST > 0
--    before UpdatePolicy recalculated totals.
-- 2. Mark older policies RENEWED when the same vehicle already has a strictly newer compatible
--    non-LOST policy (preserving valid concurrent SAOD + TP_ONLY pairs).

UPDATE policies
SET
    net_premium_inr = ROUND(own_damage_premium_inr + third_party_premium_inr, 2),
    gross_premium_inr = ROUND(own_damage_premium_inr + third_party_premium_inr + gst_amount_inr, 2)
WHERE (own_damage_premium_inr + third_party_premium_inr) > 0
  AND (
      net_premium_inr = 0
      OR gross_premium_inr = 0
      OR ABS(net_premium_inr - ROUND(own_damage_premium_inr + third_party_premium_inr, 2)) > 0.01
  );

UPDATE policies AS old_p
SET renewal_status = 'RENEWED'
WHERE old_p.renewal_status NOT IN ('RENEWED', 'LOST')
  AND EXISTS (
      SELECT 1
      FROM policies AS newer_p
      WHERE newer_p.vehicle_id = old_p.vehicle_id
        AND newer_p.id <> old_p.id
        AND newer_p.renewal_status <> 'LOST'
        AND newer_p.policy_expiry_date > old_p.policy_expiry_date
        AND NOT (old_p.policy_type = 'SAOD' AND newer_p.policy_type = 'TP_ONLY')
        AND NOT (old_p.policy_type = 'TP_ONLY' AND newer_p.policy_type = 'SAOD')
  );
