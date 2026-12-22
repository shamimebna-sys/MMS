import { publicCandidateFilter } from "@/lib/auth/public-candidate";
import { formatLocalDate } from "@/lib/date-time-defaults";
import { pool } from "@/lib/db";
import { isJobPostExpired, sortPublicJobsActiveFirst } from "@/lib/job-posts";

export type PublicJob = {
  id: number;
  code: string;
  name: string;
  description: string;
  startDate: string | null;
  expiredDate: string | null;
  isExpired: boolean;
};

type RawPublicJobRow = {
  id: number;
  code: string;
  name: string;
  description: string;
  start_date: string | null;
  expired_date: string | null;
};

const JOB_DATES_LATERAL_SQL = `
  LEFT JOIN LATERAL (
    SELECT
      NULLIF(btrim(al.metadata->>'startDate'), '') AS start_date,
      NULLIF(btrim(al.metadata->>'expiredDate'), '') AS expired_date,
      al.created_at AS published_at
    FROM audit_logs al
    WHERE al.entity_type = 'class_groups'
      AND al.entity_id = g.id::text
      AND al.action IN ('create_job_post', 'update_job_post')
    ORDER BY al.id DESC
    LIMIT 1
  ) meta ON true
`;

function mapPublicJob(row: RawPublicJobRow, today: string): PublicJob {
  const startDate = row.start_date?.trim() || null;
  const expiredDate = row.expired_date?.trim() || null;
  return {
    id: Number(row.id),
    code: row.code ?? "",
    name: row.name,
    description: row.description ?? "",
    startDate,
    expiredDate,
    isExpired: isJobPostExpired(expiredDate, today),
  };
}
export type PublicPost = { title: string; slug: string; excerpt: string; body: string; date: string; image: string };
export type PublicCandidate = { id: number; name: string; role: string; abroad: number; local: number; english: number | null; photo: string };

export type PublicHome = {
  candidates: number;
  jobs: number;
  employers: number;
  selected: number;
  posts: PublicPost[];
  hotJobs: PublicJob[];
};

function plain(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export async function loadPublicHome(): Promise<PublicHome> {
  const today = formatLocalDate();
  const [counts, posts, jobs] = await Promise.all([
    pool.query(
      `SELECT
         (SELECT count(*)::int FROM candidates WHERE deleted_at IS NULL) AS candidates,
         (SELECT count(*)::int FROM class_groups WHERE btrim(coalesce(name, '')) <> '' AND (status IS NULL OR btrim(status) LIKE 'A%')) AS jobs,
         (SELECT count(*)::int FROM employers) AS employers,
         (SELECT count(*)::int FROM selected_candidates) AS selected`,
    ),
    pool.query(
      `SELECT title, slug, coalesce(excerpt, '') AS excerpt, body, coalesce(to_char(created_at, 'DD Mon YYYY'), '') AS date, coalesce(image, '') AS image
       FROM posts WHERE status = 'PUBLISHED' ORDER BY id DESC LIMIT 3`,
    ),
    pool.query<RawPublicJobRow>(
      `SELECT g.id, coalesce(g.code, '') AS code, g.name, coalesce(g.description, '') AS description,
              meta.start_date, meta.expired_date
       FROM class_groups g
       ${JOB_DATES_LATERAL_SQL}
       WHERE meta.published_at IS NOT NULL
         AND btrim(coalesce(g.name, '')) <> ''
         AND (g.status IS NULL OR btrim(g.status) LIKE 'A%')
         AND (meta.expired_date IS NULL OR NOT (meta.expired_date ~ '^\\d{4}-\\d{2}-\\d{2}$' AND meta.expired_date < $1))
       ORDER BY COALESCE(meta.published_at, g.created_at) DESC NULLS LAST, g.id DESC
       LIMIT 6`,
      [today],
    ),
  ]);
  const row = counts.rows[0] as { candidates: number; jobs: number; employers: number; selected: number };
  return {
    candidates: row.candidates,
    jobs: row.jobs,
    employers: row.employers,
    selected: row.selected,
    posts: (posts.rows as PublicPost[]).map((post) => ({ ...post, excerpt: plain(post.excerpt), body: plain(post.body), image: post.image ?? "" })),
    hotJobs: jobs.rows.map((r) => mapPublicJob(r, today)),
  };
}

export async function listPublicJobs(q: string): Promise<PublicJob[]> {
  const today = formatLocalDate();
  const rows = await pool.query<RawPublicJobRow>(
    `SELECT g.id, coalesce(g.code, '') AS code, g.name, coalesce(g.description, '') AS description,
            meta.start_date, meta.expired_date
     FROM class_groups g
     ${JOB_DATES_LATERAL_SQL}
     WHERE btrim(coalesce(g.name, '')) <> ''
       AND (g.status IS NULL OR btrim(g.status) LIKE 'A%')
       AND ($1 = '' OR g.name ILIKE $2 OR coalesce(g.code, '') ILIKE $2)
     ORDER BY
       CASE WHEN meta.expired_date ~ '^\\d{4}-\\d{2}-\\d{2}$' AND meta.expired_date < $3 THEN 1 ELSE 0 END ASC,
       g.id DESC
     LIMIT 60`,
    [q, `%${q}%`, today],
  );
  return sortPublicJobsActiveFirst(
    rows.rows.map((r) => mapPublicJob(r, today)),
    today,
  );
}

export async function readPublicJob(id: number): Promise<PublicJob | null> {
  const today = formatLocalDate();
  const rows = await pool.query<RawPublicJobRow>(
    `SELECT g.id, coalesce(g.code, '') AS code, g.name, coalesce(g.description, '') AS description,
            meta.start_date, meta.expired_date
     FROM class_groups g
     ${JOB_DATES_LATERAL_SQL}
     WHERE g.id = $1 AND btrim(coalesce(g.name, '')) <> ''`,
    [id],
  );
  const row = rows.rows[0];
  return row ? mapPublicJob(row, today) : null;
}

/**
 * Counts non-deleted candidates linked to each job post (class_group_id).
 * Call only for authorized Owner / Admin / Super Admin users.
 */
export async function countApplicantsByJobIds(jobIds: number[]): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  const validIds = Array.from(new Set(jobIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (validIds.length === 0) return counts;

  const res = await pool.query<{ class_group_id: number; count: number }>(
    `SELECT class_group_id, COUNT(*)::int AS count
     FROM candidates
     WHERE deleted_at IS NULL
       AND class_group_id = ANY($1::int[])
     GROUP BY class_group_id`,
    [validIds],
  );
  for (const row of res.rows) {
    counts.set(Number(row.class_group_id), Number(row.count));
  }
  return counts;
}

export async function listPublicPosts(): Promise<PublicPost[]> {
  const rows = await pool.query(
    `SELECT title, slug, coalesce(excerpt, '') AS excerpt, body, coalesce(to_char(created_at, 'DD Mon YYYY'), '') AS date, coalesce(image, '') AS image
     FROM posts WHERE status = 'PUBLISHED' ORDER BY id DESC`,
  );
  return (rows.rows as PublicPost[]).map((post) => ({ ...post, excerpt: plain(post.excerpt), body: plain(post.body), image: post.image ?? "" }));
}

export async function readPublicPost(slug: string): Promise<PublicPost | null> {
  const rows = await pool.query(
    `SELECT title, slug, coalesce(excerpt, '') AS excerpt, body, coalesce(to_char(created_at, 'DD Mon YYYY'), '') AS date, coalesce(image, '') AS image
     FROM posts WHERE slug = $1 AND status = 'PUBLISHED'`,
    [slug],
  );
  const post = rows.rows[0] as PublicPost | undefined;
  if (!post) return null;
  return { ...post, excerpt: plain(post.excerpt), body: plain(post.body), image: post.image ?? "" };
}

export async function listPublicCandidates(q: string, page: number): Promise<{ rows: PublicCandidate[]; total: number }> {
  const size = 12;
  const offset = Math.max(page - 1, 0) * size;
  const filter = q ? `%${q}%` : "";
  const published = publicCandidateFilter("c");
  const total = await pool.query(
    `SELECT count(*)::int AS total FROM candidates c
     WHERE ${published}
       AND ($1 = '' OR c.name ILIKE $2)`,
    [q, filter],
  );
  const rows = await pool.query(
    `SELECT c.id, c.name,
            coalesce(nullif(btrim(c.position), ''), g.name, 'Open role') AS role,
            coalesce(c.abroad_ex, 0) AS abroad,
            coalesce(c.local_ex, 0) AS local,
            (SELECT english FROM exam_results er WHERE er.candidate_id = c.id AND english IS NOT NULL ORDER BY er.id DESC LIMIT 1) AS english,
            coalesce(nullif(btrim(c.half_photo_file_path), ''), nullif(btrim(c.full_photo_file_path), ''), '') AS photo
     FROM candidates c
     LEFT JOIN class_groups g ON g.id = c.class_group_id
     WHERE ${published}
       AND ($1 = '' OR c.name ILIKE $2)
     ORDER BY c.id DESC
     LIMIT $3 OFFSET $4`,
    [q, filter, size, offset],
  );
  return { rows: rows.rows as PublicCandidate[], total: Number(total.rows[0]?.total ?? 0) };
}
