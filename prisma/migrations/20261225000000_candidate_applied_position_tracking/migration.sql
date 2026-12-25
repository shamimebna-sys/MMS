ALTER TABLE "candidates"
  ADD COLUMN IF NOT EXISTS "applied_position_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "applied_position_source" VARCHAR(40);
