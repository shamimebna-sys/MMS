ALTER TABLE "companiers" ADD COLUMN IF NOT EXISTS "created_by_user_id" INTEGER;
CREATE INDEX IF NOT EXISTS "companiers_created_by_user_id_idx" ON "companiers"("created_by_user_id");

