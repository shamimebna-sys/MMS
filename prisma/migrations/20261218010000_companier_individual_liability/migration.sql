ALTER TABLE "companiers"
ADD COLUMN IF NOT EXISTS "id_no" VARCHAR(100),
ADD COLUMN IF NOT EXISTS "id_file_path" TEXT,
ADD COLUMN IF NOT EXISTS "employer_liability_expire_date" DATE,
ADD COLUMN IF NOT EXISTS "employer_liability_file_path" TEXT;
