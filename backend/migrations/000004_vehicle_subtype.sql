-- Patrakosh Stage 1: Explicit optional vehicle sub-type (Bike vs Scooter, Auto/Bus/Taxi, Tractor/JCB)
-- Keeps the 5 canonical IRDAI vehicle_category values intact while eliminating keyword-guessing ambiguity.

ALTER TABLE vehicles
    ADD COLUMN IF NOT EXISTS vehicle_subtype TEXT NOT NULL DEFAULT ''
    CHECK (vehicle_subtype IN ('', 'BIKE', 'SCOOTER', 'TAXI', 'AUTO', 'BUS', 'TRACTOR', 'JCB'));
