import "dotenv/config";
import path from "node:path";
import { Client } from "pg";
import { indexDb2Tables, parseDb2File } from "../scripts/seed/parse-db2";

type PgColMeta = {
  name: string;
  dataType: string;
  udtName: string;
  isNullable: boolean;
  maxLength: number | null;
};

const COLUMN_ALIASES: Record<string, Record<string, string>> = {
  manpower_trainings: {
    traininig_end_date: "training_end_date",
  },
};

const SNAPSHOT_TABLES = new Set([
  "payments_backup_01072026",
  "payments_backup_18062026",
  "payments_backup_20260625_0214pm",
  "payments_backup_210620261147am",
  "payments_bk",
  "payment_requests_backup_01072026",
]);

function coercePgValue(raw: string | null, meta: PgColMeta): unknown {
  if (raw === null) return null;
  const trimmed = raw.trim();

  if (meta.dataType === "integer" || meta.dataType === "smallint" || meta.dataType === "bigint") {
    if (!trimmed) return null;
    if (/^-?\d+$/.test(trimmed)) return trimmed;
    return null;
  }

  if (meta.dataType === "numeric" || meta.dataType === "decimal" || meta.dataType === "double precision" || meta.dataType === "real") {
    if (!trimmed) return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return trimmed;
    return null;
  }

  if (meta.dataType === "boolean") {
    if (!trimmed) return null;
    const low = trimmed.toLowerCase();
    if (low === "1" || low === "true" || low === "t" || low === "yes") return true;
    if (low === "0" || low === "false" || low === "f" || low === "no") return false;
    return null;
  }

  if (meta.dataType === "date") {
    if (!trimmed || trimmed.startsWith("0000-00-00")) return null;
    return trimmed.slice(0, 10);
  }

  if (meta.dataType.startsWith("timestamp")) {
    if (!trimmed || trimmed.startsWith("0000-00-00")) return null;
    return trimmed;
  }

  if (meta.dataType === "time without time zone" || meta.dataType === "time with time zone") {
    if (!trimmed) return null;
    return trimmed;
  }

  if (meta.dataType === "json" || meta.dataType === "jsonb") {
    if (!trimmed) return null;
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      return JSON.stringify(raw);
    }
  }

  return raw;
}

function rowToObject(columns: string[], values: (string | null)[]): Record<string, string | null> {
  const obj: Record<string, string | null> = {};
  for (let i = 0; i < columns.length; i++) {
    obj[columns[i]!] = values[i] ?? null;
  }
  return obj;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const dumpPath = process.env.SEED_DUMP_PATH
    ? path.resolve(process.env.SEED_DUMP_PATH)
    : path.resolve(process.cwd(), "docs", "db2.txt");

  if (dryRun) {
    console.log(`[seed:dry-run] Parsing ${dumpPath}...`);
    const counts = await parseDb2File(dumpPath, {});
    let total = 0;
    for (const [table, cnt] of counts.entries()) {
      total += cnt;
      if (cnt > 0) console.log(`  ${table}: ${cnt}`);
    }
    console.log(`[seed:dry-run] Total tables: ${counts.size}, Total rows: ${total}`);
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to run prisma/seed.ts.");
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  const pgSchema = new Map<string, Map<string, PgColMeta>>();
  const colRes = await client.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
    character_maximum_length: number | null;
  }>(
    `SELECT table_name, column_name, data_type, udt_name, is_nullable, character_maximum_length
     FROM information_schema.columns
     WHERE table_schema = 'public'
     ORDER BY table_name, ordinal_position`,
  );
  for (const r of colRes.rows) {
    let map = pgSchema.get(r.table_name);
    if (!map) {
      map = new Map();
      pgSchema.set(r.table_name, map);
    }
    map.set(r.column_name, {
      name: r.column_name,
      dataType: r.data_type,
      udtName: r.udt_name,
      isNullable: r.is_nullable === "YES",
      maxLength: r.character_maximum_length,
    });
  }

  const existingSnapshots = new Set<string>();
  const snapRes = await client.query<{ snapshot_name: string; source_id: number | null }>(
    `SELECT snapshot_name, source_id FROM payment_snapshots`,
  );
  for (const r of snapRes.rows) {
    existingSnapshots.add(`${r.snapshot_name}:${r.source_id ?? ""}`);
  }

  const fkRes = await client.query<{
    child_table: string;
    parent_table: string;
    child_col: string;
    parent_col: string;
  }>(
    `SELECT c.conrelid::regclass::text AS child_table,
            c.confrelid::regclass::text AS parent_table,
            a.attname AS child_col,
            af.attname AS parent_col
     FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
     JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = ANY(c.confkey)
     WHERE c.contype = 'f'
       AND c.connamespace = 'public'::regnamespace`,
  );

  const selfFkColsByTable = new Map<string, Set<string>>();
  const parentsOf = new Map<string, Set<string>>();
  const childrenOf = new Map<string, Set<string>>();
  for (const fk of fkRes.rows) {
    const child = fk.child_table.replace(/^public\./, "").replace(/^"|"$/g, "");
    const parent = fk.parent_table.replace(/^public\./, "").replace(/^"|"$/g, "");
    if (child === parent) {
      let set = selfFkColsByTable.get(child);
      if (!set) {
        set = new Set();
        selfFkColsByTable.set(child, set);
      }
      set.add(fk.child_col);
      continue;
    }
    if (!parentsOf.has(child)) parentsOf.set(child, new Set());
    parentsOf.get(child)!.add(parent);
    if (!childrenOf.has(parent)) childrenOf.set(parent, new Set());
    childrenOf.get(parent)!.add(child);
  }

  let hasMigrationRun = false;
  const runId = "db2-seed-import";

  const sourceCounts = new Map<string, number>();
  const deferredSelfFks: Array<{ table: string; col: string; rowId: unknown; val: unknown }> = [];
  const transformations: string[] = [
    "manpower_trainings.traininig_end_date -> training_end_date",
    "payments_backup_* / payments_bk / payment_requests_backup_* -> payment_snapshots (lossless JSON)",
    "migrations -> migration_quarantine (lossless JSON under run_id='db2-seed-import')",
  ];

  let batchTable = "";
  let batchCols: PgColMeta[] = [];
  let batchColIndexes: number[] = [];
  let batchRows: unknown[][] = [];

  const truncatedColumns = new Map<string, number>();

  async function ensureMigrationRun() {
    if (hasMigrationRun) return;
    await client.query(
      `INSERT INTO migration_runs (id, source_file, source_sha256, status, started_at, finished_at)
       VALUES ($1, 'docs/db2.txt', 'db2-seed-import', 'completed', NOW(), NOW())
       ON CONFLICT (id) DO NOTHING`,
      [runId],
    );
    hasMigrationRun = true;
  }

  async function flushDirectBatch() {
    if (!batchTable || batchTable.startsWith("__quarantine__:") || batchRows.length === 0) {
      batchRows = [];
      return;
    }
    const colList = batchCols.map((c) => `"${c.name}"`).join(", ");
    const colCount = batchCols.length;
    const placeholders: string[] = [];
    const params: unknown[] = [];
    for (let r = 0; r < batchRows.length; r++) {
      const row = batchRows[r]!;
      const rowPh: string[] = [];
      for (let c = 0; c < colCount; c++) {
        let val = row[c];
        const meta = batchCols[c]!;
        if (typeof val === "string" && meta.maxLength != null && val.length > meta.maxLength) {
          const key = `${batchTable}.${meta.name} (max ${meta.maxLength}, got ${val.length})`;
          truncatedColumns.set(key, (truncatedColumns.get(key) ?? 0) + 1);
          await ensureMigrationRun();
          const rowObj: Record<string, unknown> = {};
          for (let k = 0; k < colCount; k++) rowObj[batchCols[k]!.name] = row[k];
          await client.query(
            `INSERT INTO migration_quarantine (run_id, source_table, source_pk, reason, row_data, created_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, NOW())`,
            [runId, batchTable, String(rowObj.id ?? ""), `truncated_${meta.name}_over_${meta.maxLength}`, JSON.stringify(rowObj)],
          );
          val = val.slice(0, meta.maxLength);
        }
        params.push(val);
        rowPh.push(`$${params.length}`);
      }
      placeholders.push(`(${rowPh.join(", ")})`);
    }
    await client.query(
      `INSERT INTO "${batchTable}" (${colList}) VALUES ${placeholders.join(", ")} ON CONFLICT DO NOTHING`,
      params,
    );
    batchRows = [];
  }

  let snapshotBatch: Array<{ name: string; sourceId: number | null; payload: string }> = [];
  async function flushSnapshotBatch() {
    if (snapshotBatch.length === 0) return;
    const placeholders: string[] = [];
    const params: unknown[] = [];
    for (const item of snapshotBatch) {
      params.push(item.name, item.sourceId, item.payload);
      placeholders.push(`($${params.length - 2}, $${params.length - 1}, $${params.length}::jsonb, NOW())`);
    }
    await client.query(
      `INSERT INTO payment_snapshots (snapshot_name, source_id, payload, created_at) VALUES ${placeholders.join(", ")}`,
      params,
    );
    snapshotBatch = [];
  }

  try {
    console.log(`[seed] Indexing ${dumpPath} for topological (origin-mode) import...`);
    const tableRanges = await indexDb2Tables(dumpPath);
    const allDumpTables = [...tableRanges.keys()].sort((a, b) => a.localeCompare(b));
    const inDump = new Set(allDumpTables);

    // Kahn's topological sort (parents before children)
    const inDegree = new Map<string, number>();
    for (const t of allDumpTables) {
      const parents = [...(parentsOf.get(t) ?? [])].filter((p) => inDump.has(p));
      inDegree.set(t, parents.length);
    }
    const queue = allDumpTables.filter((t) => (inDegree.get(t) ?? 0) === 0).sort((a, b) => a.localeCompare(b));
    const orderedTables: string[] = [];
    const visited = new Set<string>();
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);
      orderedTables.push(current);
      for (const child of childrenOf.get(current) ?? []) {
        if (!inDump.has(child) || visited.has(child)) continue;
        const nextDeg = (inDegree.get(child) ?? 1) - 1;
        inDegree.set(child, nextDeg);
        if (nextDeg <= 0) {
          queue.push(child);
          queue.sort((a, b) => a.localeCompare(b));
        }
      }
    }
    for (const t of allDumpTables) {
      if (!visited.has(t)) orderedTables.push(t);
    }

    console.log(`[seed] Streaming ${orderedTables.length} tables in parent-first order (origin mode)...`);
    for (const targetTable of orderedTables) {
      const range = tableRanges.get(targetTable);
      if (!range) continue;
      await parseDb2File(
        dumpPath,
        {
          onTableStart: async ({ table, columns }) => {
            await flushDirectBatch();
            await flushSnapshotBatch();
            batchTable = "";
            batchCols = [];
            batchColIndexes = [];

            if (!SNAPSHOT_TABLES.has(table) && table !== "migrations") {
              const targetMap = pgSchema.get(table);
              if (!targetMap) {
                batchTable = "__quarantine__:" + table;
                return;
              }
              const aliases = COLUMN_ALIASES[table] ?? {};
              for (let i = 0; i < columns.length; i++) {
                const mappedName = aliases[columns[i]!] ?? columns[i]!;
                const meta = targetMap.get(mappedName);
                if (!meta) {
                  throw new Error(`Column "${table}.${columns[i]}" (mapped: "${mappedName}") missing in PostgreSQL.`);
                }
                batchCols.push(meta);
                batchColIndexes.push(i);
              }
              batchTable = table;
            }
          },
          onRow: async (table, columns, values) => {
            sourceCounts.set(table, (sourceCounts.get(table) ?? 0) + 1);

            if (batchTable === "__quarantine__:" + table) {
              await ensureMigrationRun();
              const obj = rowToObject(columns, values);
              const srcRowId = obj.id ?? null;
              await client.query(
                `INSERT INTO migration_quarantine (run_id, source_table, source_pk, reason, row_data, created_at)
                 VALUES ($1, $2, $3, 'legacy_unmapped_table', $4::jsonb, NOW())`,
                [runId, table, srcRowId, JSON.stringify(obj)],
              );
              return;
            }

            if (SNAPSHOT_TABLES.has(table)) {
              const obj = rowToObject(columns, values);
              const sourceId = obj.id && /^\d+$/.test(obj.id) ? Number(obj.id) : null;
              const key = `${table}:${sourceId ?? ""}`;
              if (existingSnapshots.has(key)) return;
              existingSnapshots.add(key);
              snapshotBatch.push({ name: table, sourceId, payload: JSON.stringify(obj) });
              if (snapshotBatch.length >= 500) await flushSnapshotBatch();
              return;
            }

            if (table === "migrations") {
              if (!hasMigrationRun) {
                await client.query(
                  `INSERT INTO migration_runs (id, source_file, source_sha256, status, started_at, finished_at)
                   VALUES ($1, 'docs/db2.txt', 'db2-seed-import', 'completed', NOW(), NOW())
                   ON CONFLICT (id) DO NOTHING`,
                  [runId],
                );
                hasMigrationRun = true;
              }
              const obj = rowToObject(columns, values);
              const srcRowId = obj.id ?? null;
              const existsRes = await client.query(
                `SELECT 1 FROM migration_quarantine WHERE run_id = $1 AND source_table = 'migrations' AND source_pk = $2 LIMIT 1`,
                [runId, srcRowId],
              );
              if (existsRes.rows.length === 0) {
                await client.query(
                  `INSERT INTO migration_quarantine (run_id, source_table, source_pk, reason, row_data, created_at)
                   VALUES ($1, 'migrations', $2, 'legacy_laravel_migrations_table', $3::jsonb, NOW())`,
                  [runId, srcRowId, JSON.stringify(obj)],
                );
              }
              return;
            }

            const selfFkCols = selfFkColsByTable.get(table);
            const idColIdx = batchCols.findIndex((c) => c.name === "id");
            const coercedRow = batchCols.map((meta, idx) => coercePgValue(values[batchColIndexes[idx]!] ?? null, meta));
            if (selfFkCols && idColIdx >= 0) {
              const rowIdVal = coercedRow[idColIdx];
              for (let cIdx = 0; cIdx < batchCols.length; cIdx++) {
                const colName = batchCols[cIdx]!.name;
                if (selfFkCols.has(colName) && coercedRow[cIdx] != null) {
                  deferredSelfFks.push({ table, col: colName, rowId: rowIdVal, val: coercedRow[cIdx] });
                  coercedRow[cIdx] = null;
                }
              }
            }
            batchRows.push(coercedRow);
            const maxRowsPerBatch = Math.max(1, Math.min(1000, Math.floor(55000 / Math.max(1, batchCols.length))));
            if (batchRows.length >= maxRowsPerBatch) {
              await flushDirectBatch();
            }
          },
          onTableEnd: async () => {
            await flushDirectBatch();
            await flushSnapshotBatch();
          },
        },
        range,
      );
    }

    // Pass 2: Restore deferred self-referencing FKs
    for (const item of deferredSelfFks) {
      await client.query(
        `UPDATE "${item.table}" SET "${item.col}" = $1 WHERE "id" = $2`,
        [item.val, item.rowId],
      );
    }

    // Reset all serial / identity sequences to MAX(id)
    for (const [table, cols] of pgSchema.entries()) {
      const idMeta = cols.get("id");
      if (
        table === "_prisma_migrations" ||
        !idMeta ||
        (idMeta.dataType !== "integer" && idMeta.dataType !== "bigint" && idMeta.dataType !== "smallint")
      ) {
        continue;
      }
      await client.query(
        `SELECT setval(
           pg_get_serial_sequence($1, 'id'),
           GREATEST(COALESCE((SELECT MAX(id) FROM "${table}"), 1), 1),
           (SELECT COUNT(*) > 0 FROM "${table}")
         ) WHERE pg_get_serial_sequence($1, 'id') IS NOT NULL`,
        [`public."${table}"`],
      );
    }

    // Parity verification report
    console.log("\n=== DB2 SEED PARITY REPORT ===");
    let totalSource = 0;
    let totalMissing = 0;
    for (const [table, srcCount] of [...sourceCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      totalSource += srcCount;
      let dbCount = 0;
      if (SNAPSHOT_TABLES.has(table)) {
        const res = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM payment_snapshots WHERE snapshot_name = $1`,
          [table],
        );
        dbCount = res.rows[0]?.cnt ?? 0;
      } else if (table === "migrations") {
        const res = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM migration_quarantine WHERE run_id = $1 AND source_table = 'migrations'`,
          [runId],
        );
        dbCount = res.rows[0]?.cnt ?? 0;
      } else {
        const res = await client.query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM "${table}"`);
        dbCount = res.rows[0]?.cnt ?? 0;
      }
      const delta = dbCount - srcCount;
      if (delta < 0) totalMissing += Math.abs(delta);
      if (srcCount > 0 || dbCount > 0) {
        console.log(`${table.padEnd(36)} source=${String(srcCount).padStart(7)}  db=${String(dbCount).padStart(7)}  delta=${delta}`);
      }
    }
    console.log(`\nTotal source rows: ${totalSource} | Total missing rows: ${totalMissing}`);
    console.log("Transformations / preserved mappings:");
    for (const t of transformations) console.log(`  - ${t}`);
    if (truncatedColumns.size > 0) {
      console.log("Truncated columns (full original rows preserved in migration_quarantine):");
      for (const [k, v] of truncatedColumns.entries()) console.log(`  - ${k}: ${v} row(s)`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[seed] Fatal error:", err);
  process.exit(1);
});
