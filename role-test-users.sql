-- ============================================================================
-- MMS Role Test Users — Idempotent Seed SQL Script
-- ============================================================================
-- Plain test password for ALL 13 accounts : Test@12345
-- Stored bcrypt hash (bcryptjs, 12 rounds): $2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC
--
-- Included Roles & Logins (13 total):
--   1.  Super Admin   (sadmin,    role_id=1)   -> test.sadmin@example.com
--   2.  Administrator (admin,     role_id=2)   -> test.admin@example.com
--   3.  Normal User   (User,      role_id=100) -> test.user@example.com
--   4.  Agent         (Agent,     role_id=101) -> test.agent@example.com      (agent_id=1)
--   5.  Candidate     (Candidate, role_id=102) -> test.candidate@example.com  (candidate_id=18)
--   6.  Teacher       (Teacher,   role_id=103) -> test.teacher@example.com
--   7.  Employee      (Employee,  role_id=104) -> test.employee@example.com
--   8.  Employer      (Employer,  role_id=105) -> test.employer@example.com
--   9.  owner         (owner,     role_id=106) -> test.owner@example.com
--   10. Company       (Company,   role_id=107) -> test.company@example.com    (companier_id=4)
--   11. Agency        (Agency,    role_id=108) -> test.agency@example.com     (agencier_id=1)
--   12. Sub Agent     (Sub Agent, role_id=109) -> test.sub-agent@example.com  (sub_agent_id=1)
--   13. Others        (others,    role_id=110) -> test.others@example.com
--
-- SQL Dialect & Safety Notes:
--   * This Next.js + Prisma application runs on PostgreSQL, while the legacy
--     schema (docs/db.txt) is MariaDB/MySQL (phpMyAdmin).
--   * Every statement below uses ANSI-compatible:
--       INSERT INTO users (...) SELECT ... FROM (SELECT 1) AS _seed
--       WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = '...');
--     so it runs idempotently WITHOUT duplicate-key errors on BOTH PostgreSQL
--     (psql / pgAdmin) AND MySQL / MariaDB (phpMyAdmin).
--   * `id` is intentionally omitted so the database assigns the next sequence
--     / AUTO_INCREMENT value without colliding with existing live users.
--   * Ensure the referenced role IDs (1, 2, 100..110) and linked party records
--     (agent_id=1, candidate_id=18, companier_id=4, agencier_id=1, sub_agent_id=1)
--     exist in the target database (or set those FK columns to NULL if absent).
--   * DO NOT COMMIT this file with test credentials to a public repository.
-- ============================================================================

-- 1. Super Admin (sadmin, role_id=1)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  1, 'Test Super Admin', 'test.sadmin@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.sadmin@example.com');

-- 2. Administrator (admin, role_id=2)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  2, 'Test Administrator', 'test.admin@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.admin@example.com');

-- 3. Normal User (User, role_id=100)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  100, 'Test Normal User', 'test.user@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.user@example.com');

-- 4. Agent (Agent, role_id=101, agent_id=1)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  101, 'Test Agent', 'test.agent@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  1, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.agent@example.com');

-- 5. Candidate (Candidate, role_id=102, candidate_id=18)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  102, 'Test Candidate', 'test.candidate@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, 18, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.candidate@example.com');

-- 6. Teacher (Teacher, role_id=103)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  103, 'Test Teacher', 'test.teacher@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.teacher@example.com');

-- 7. Employee (Employee, role_id=104)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  104, 'Test Employee', 'test.employee@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.employee@example.com');

-- 8. Employer (Employer, role_id=105)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  105, 'Test Employer', 'test.employer@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.employer@example.com');

-- 9. owner (owner, role_id=106)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  106, 'Test owner', 'test.owner@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.owner@example.com');

-- 10. Company (Company, role_id=107, companier_id=4)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  107, 'Test Company', 'test.company@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, 4,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.company@example.com');

-- 11. Agency (Agency, role_id=108, agencier_id=1)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  108, 'Test Agency', 'test.agency@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, 1, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.agency@example.com');

-- 12. Sub Agent (Sub Agent, role_id=109, sub_agent_id=1)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  109, 'Test Sub Agent', 'test.sub-agent@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, 1, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.sub-agent@example.com');

-- 13. Others (others, role_id=110)
INSERT INTO users (
  role_id, name, email, password, status,
  agent_id, sub_agent_id, candidate_id, agencier_id, companier_id,
  created_at, updated_at
)
SELECT
  110, 'Test Others', 'test.others@example.com',
  '$2b$12$4i3JRGVm5YIXDUM7qlv/YeIKzqKkSrL19PL/.7/m2FXDHucjLI0MC', 'A',
  NULL, NULL, NULL, NULL, NULL,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (SELECT 1) AS _seed
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'test.others@example.com');
