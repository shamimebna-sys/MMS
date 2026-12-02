import path from "node:path";
import { config } from "dotenv";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessUser } from "@/lib/auth/permissions";
import type { SqlClient } from "@/lib/payment-ledger";
import { arrangeEmployeeCreateFields } from "@/components/records/employee-sections";
import {
  allocateEmployeeCode,
  EMPLOYEE_CODE_EDIT_HINT,
  EMPLOYEE_CODE_EXHAUSTED_MESSAGE,
  EMPLOYEE_CODE_LOCK_KEY,
  nextEmployeeCode,
} from "@/lib/employee-code";
import { guardPool, scopedTestDatabaseUrl, testDatabaseUrl } from "../helpers/pg-test-guard";

config({ path: path.join(process.cwd(), ".env") });

const EMPLOYEE_ADD_FIELDS = [
  "code",
  "name",
  "email",
  "mobile",
  "nid",
  "nid_file_path",
  "passport_no",
  "passport_issue_date",
  "passport_expire_date",
  "passport_file_path",
  "dob",
  "full_photo_file_path",
  "half_photo_file_path",
  "father_name",
  "mother_name",
  "nationality",
  "gender",
  "blood_group",
  "present_address_house",
  "permanent_address_house",
  "cv_file_path",
  "status",
] as const;

describe("employee add sections", () => {
  it("keeps the stored field order and does not mark optional fields required", () => {
    const fields = EMPLOYEE_ADD_FIELDS.map((name) => ({
      name,
      input: name.endsWith("_file_path") ? "file" : name.endsWith("_house") ? "textarea" : "text",
      required: false,
    }));
    const arranged = arrangeEmployeeCreateFields(fields);
    expect(arranged.sections.flatMap((section) => section.items.map((item) => item.field.name))).toEqual([...EMPLOYEE_ADD_FIELDS]);
    expect(arranged.sections.map((section) => section.key)).toEqual([
      "basic",
      "contact",
      "identity",
      "documents",
      "details",
      "address",
      "documents",
      "status",
    ]);
    expect(arranged.sections.every((section) => section.items.every((item) => item.field.required === false))).toBe(true);
  });
});

describe("employee code sequence", () => {
  it("starts at 0001 and keeps four digits", () => {
    expect(nextEmployeeCode([])).toBe("0001");
    expect(nextEmployeeCode([null, "", "   "])).toBe("0001");
    expect(nextEmployeeCode(["0001"])).toBe("0002");
    expect(nextEmployeeCode(["0001", "0002"])).toBe("0003");
    expect(nextEmployeeCode(["0999"])).toBe("1000");
    expect(nextEmployeeCode(["1000"])).toBe("1001");
  });

  it("continues from the highest valid 4-digit code and ignores everything else", () => {
    expect(nextEmployeeCode(["2002", "2003", "2007"])).toBe("2008");
    expect(nextEmployeeCode(["2007", "2007"])).toBe("2008");
    expect(nextEmployeeCode([" 2007 "])).toBe("2008");
    expect(nextEmployeeCode(["ABC", "12", "12345", "2007"])).toBe("2008");
    expect(nextEmployeeCode(["0001", "2007"])).toBe("2008");
    expect(nextEmployeeCode(["9998"])).toBe("9999");
  });

  it("stops at 9999", () => {
    expect(() => nextEmployeeCode(["9999"])).toThrow(EMPLOYEE_CODE_EXHAUSTED_MESSAGE);
    expect(() => nextEmployeeCode(["9999", "2007"])).toThrow(EMPLOYEE_CODE_EXHAUSTED_MESSAGE);
  });
});

const query = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  pool: { query },
}));

vi.mock("@/server/audit", () => ({
  writeAudit: vi.fn(async () => undefined),
}));

vi.mock("@/server/payment-ledger", () => ({
  withPgTransaction: async (work: (db: SqlClient) => Promise<number>) => work({ query }),
  readPaymentFacts: vi.fn(),
  syncPaymentChange: vi.fn(),
}));

import { loadBreadForm, saveBreadRecord } from "@/server/bread-form";

const admin: AccessUser = {
  id: 1,
  name: "Admin",
  roleName: "admin",
  permissions: [],
  agentId: null,
  subAgentId: null,
  candidateId: null,
  agencierId: null,
  companierId: null,
  status: "A",
};

function compact(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

const employeeRows = [
  { field: "code", type: "text", display_name: "Code", required: 0, details: null },
  { field: "name", type: "text", display_name: "Name", required: 1, details: null },
];

const columns = [
  ["id", "integer"],
  ["code", "character varying"],
  ["name", "character varying"],
  ["updated_at", "timestamp with time zone"],
  ["created_at", "timestamp with time zone"],
];

describe("employee create stores a server code", () => {
  let stored: string[];
  let failInsert: boolean;
  let nextId: number;

  beforeEach(() => {
    stored = ["2002", "2003", "2007"];
    failInsert = false;
    nextId = 10;
    query.mockReset();
    query.mockImplementation(async (sql: unknown, params?: unknown[]) => {
      const statement = compact(String(sql));
      const bound = params ?? [];
      if (statement.includes("FROM data_types")) {
        return { rows: [{ id: 4, slug: "employees", name: "employees", display_name_singular: "Employee" }], rowCount: 1 };
      }
      if (statement.includes("FROM data_rows")) return { rows: employeeRows, rowCount: employeeRows.length };
      if (statement.includes("information_schema.columns")) {
        const requested = Array.isArray(bound[0]) ? bound[0].map(String) : [String(bound[0] ?? "employees")];
        const rows = requested.flatMap((table_name) => columns.map(([column_name, data_type]) => ({ table_name, column_name, data_type })));
        return { rows, rowCount: rows.length };
      }
      if (statement.includes("pg_advisory_xact_lock")) return { rows: [{ locked: "1" }], rowCount: 1 };
      if (statement.includes("btrim(code::text)") && statement.includes("FROM employees")) {
        return { rows: stored.map((code) => ({ code })), rowCount: stored.length };
      }
      if (/^INSERT INTO "employees"/i.test(statement)) {
        if (failInsert) throw new Error("save failed");
        const code = bound.find((value): value is string => typeof value === "string" && /^\d{4}$/.test(value));
        if (code) stored.push(code);
        const id = nextId;
        nextId += 1;
        return { rows: [{ id }], rowCount: 1 };
      }
      if (/^UPDATE "employees"/i.test(statement)) return { rows: [], rowCount: 1 };
      if (statement.includes('FROM "employees"')) {
        return {
          rows: [{ id: "2", code: "2007", name: "Existing", updated_at: "2026-01-01", created_at: "2026-01-01" }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    });
  });

  function statements(): string[] {
    return query.mock.calls.map((call) => compact(String(call[0])));
  }

  function insertedCode(): string {
    const insert = query.mock.calls.find((call) => /^INSERT INTO "employees"/i.test(compact(String(call[0]))));
    const code = (insert?.[1] as unknown[] | undefined)?.find((value): value is string => typeof value === "string" && /^\d{4}$/.test(value));
    if (!code) throw new Error("Insert did not store an employee code.");
    return code;
  }

  it("shows a read-only generated code on add and the stored code on edit", async () => {
    const created = await loadBreadForm("employees", "add", null, admin);
    const createdCode = created?.fields.find((field) => field.name === "code");
    expect(created?.fields.map((field) => field.name)).toEqual(["code", "name"]);
    expect(createdCode).toMatchObject({
      readOnly: true,
      required: false,
      value: "",
      placeholder: "#######",
    });
    expect(createdCode?.hint).toBeUndefined();
    const edited = await loadBreadForm("employees", "edit", 2, admin);
    expect(edited?.fields.find((field) => field.name === "code")).toMatchObject({
      readOnly: true,
      required: false,
      value: "2007",
      hint: EMPLOYEE_CODE_EDIT_HINT,
    });
  });

  it("assigns 2008 from the stored maximum and ignores a submitted code", async () => {
    const id = await saveBreadRecord(admin, "employees", null, { name: "New employee", code: "MANUAL" }, null);
    expect(id).toBe(10);
    expect(insertedCode()).toBe("2008");
    const insert = query.mock.calls.find((call) => /^INSERT INTO "employees"/i.test(compact(String(call[0]))));
    expect(insert?.[1]).not.toContain("MANUAL");
    const order = statements();
    const lockAt = order.findIndex((sql) => sql.includes("pg_advisory_xact_lock"));
    const readAt = order.findIndex((sql) => sql.includes("btrim(code::text)"));
    const insertAt = order.findIndex((sql) => sql.startsWith('INSERT INTO "employees"'));
    expect(lockAt).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(lockAt);
    expect(insertAt).toBeGreaterThan(readAt);
  });

  it("assigns the next code on the following create", async () => {
    await saveBreadRecord(admin, "employees", null, { name: "First", code: "0001" }, null);
    await saveBreadRecord(admin, "employees", null, { name: "Second", code: "0002" }, null);
    const inserts = query.mock.calls.filter((call) => /^INSERT INTO "employees"/i.test(compact(String(call[0]))));
    const codes = inserts.map((call) => (call[1] as unknown[]).find((value) => typeof value === "string" && /^\d{4}$/.test(value)));
    expect(codes).toEqual(["2008", "2009"]);
  });

  it("formats the first code when no valid code exists", async () => {
    stored = ["ABC", "12"];
    const id = await saveBreadRecord(admin, "employees", null, { name: "First", code: "9" }, null);
    expect(id).toBe(10);
    expect(insertedCode()).toBe("0001");
  });

  it("does not insert when the sequence is exhausted", async () => {
    stored = ["9999"];
    await expect(saveBreadRecord(admin, "employees", null, { name: "Full", code: "10000" }, null)).rejects.toThrow(EMPLOYEE_CODE_EXHAUSTED_MESSAGE);
    expect(statements().some((sql) => sql.startsWith("INSERT"))).toBe(false);
  });

  it("does not keep a code when the insert fails", async () => {
    failInsert = true;
    await expect(saveBreadRecord(admin, "employees", null, { name: "Broken", code: "2008" }, null)).rejects.toThrow("save failed");
    expect(stored).toEqual(["2002", "2003", "2007"]);
    failInsert = false;
    await saveBreadRecord(admin, "employees", null, { name: "Retry", code: "2008" }, null);
    expect(stored).toEqual(["2002", "2003", "2007", "2008"]);
  });

  it("does not change the code when an employee is edited", async () => {
    await saveBreadRecord(admin, "employees", 2, { name: "Existing", code: "CHANGED" }, null);
    const update = query.mock.calls.find((call) => /^UPDATE "employees"/i.test(compact(String(call[0]))));
    expect(update).toBeTruthy();
    expect(compact(String(update?.[0]))).not.toContain('"code"');
    expect(update?.[1]).not.toContain("CHANGED");
    expect(update?.[1]).not.toContain("2007");
    expect(statements().some((sql) => sql.includes("pg_advisory_xact_lock"))).toBe(false);
  });
});

const SCHEMA = "mp_employee_code";
const codeSql = {
  allowedSchemas: [SCHEMA],
  allowedUnqualifiedRelations: ["employees"],
};

describe("employee code concurrency", () => {
  let connectionString = "";
  let adminClient: pg.Client | undefined;

  function client(): pg.Client {
    if (!adminClient) throw new Error("PostgreSQL test client is not open.");
    return adminClient;
  }

  async function openClient(): Promise<pg.Client> {
    const opened = guardPool(new pg.Client({ connectionString }), codeSql);
    await opened.connect();
    return opened;
  }

  beforeAll(async () => {
    connectionString = scopedTestDatabaseUrl(testDatabaseUrl(), SCHEMA);
    adminClient = await openClient();
    const database = await client().query<{ db: string }>(`SELECT current_database()::text AS db`);
    if (database.rows[0]?.db !== "mms_test") throw new Error(`Refusing employee-code database ${database.rows[0]?.db ?? ""}`);
    await client().query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await client().query(`CREATE SCHEMA ${SCHEMA}`);
    await client().query(`SET search_path TO ${SCHEMA}`);
    await client().query(`
      CREATE TABLE ${SCHEMA}.employees (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        code varchar(100),
        name varchar(250)
      )
    `);
  });

  afterAll(async () => {
    if (!adminClient) return;
    await adminClient.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await adminClient.end();
  });

  function dbFor(connection: pg.Client): SqlClient {
    return {
      query: async (sql, params) => {
        const result = await connection.query(sql, params);
        return { rows: result.rows, rowCount: result.rowCount };
      },
    };
  }

  async function createEmployee(name: string): Promise<{ id: number; code: string }> {
    const connection = await openClient();
    try {
      await connection.query("BEGIN");
      const code = await allocateEmployeeCode(dbFor(connection));
      const inserted = await connection.query<{ id: number }>(
        `INSERT INTO employees (name, code) VALUES ($1, $2) RETURNING id`,
        [name, code],
      );
      await connection.query("COMMIT");
      return { id: Number(inserted.rows[0]?.id), code };
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      await connection.end();
    }
  }

  it("allocates distinct padded codes, keeps a failed code unspent, and waits on the lock", async () => {
    const first = await createEmployee("First");
    const second = await createEmployee("Second");
    expect([first.code, second.code]).toEqual(["0001", "0002"]);

    const failed = await openClient();
    let abandoned = "";
    try {
      await failed.query("BEGIN");
      abandoned = await allocateEmployeeCode(dbFor(failed));
      await failed.query(`INSERT INTO employees (name, code) VALUES ('Broken', $1)`, [abandoned]);
      throw new Error("save failed");
    } catch (error) {
      await failed.query("ROLLBACK");
      if (!(error instanceof Error) || error.message !== "save failed") throw error;
    } finally {
      await failed.end();
    }
    expect(abandoned).toBe("0003");
    const leaked = await client().query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM employees WHERE code = '0003'`);
    expect(leaked.rows[0]?.n).toBe(0);

    const retried = await createEmployee("Retry");
    expect(retried.code).toBe("0003");

    await client().query(`INSERT INTO employees (code, name) VALUES ('2002', 'Historical'), ('2003', 'Historical'), ('2007', 'Historical'), ('2007', 'Duplicate')`);
    const continued = await createEmployee("After history");
    expect(continued.code).toBe("2008");

    const concurrent = await Promise.all([
      createEmployee("A"),
      createEmployee("B"),
      createEmployee("C"),
      createEmployee("D"),
    ]);
    expect(concurrent.map((row) => row.code).sort()).toEqual(["2009", "2010", "2011", "2012"]);
    const distinct = await client().query<{ code: string; n: number }>(
      `SELECT code, COUNT(*)::int AS n FROM employees WHERE code IS NOT NULL GROUP BY code HAVING COUNT(*) > 1`,
    );
    expect(distinct.rows).toEqual([{ code: "2007", n: 2 }]);

    const exhausted = await openClient();
    try {
      await exhausted.query("BEGIN");
      await exhausted.query(`INSERT INTO employees (name, code) VALUES ('Ceiling', '9999')`);
      await expect(allocateEmployeeCode(dbFor(exhausted))).rejects.toThrow(EMPLOYEE_CODE_EXHAUSTED_MESSAGE);
      await exhausted.query("ROLLBACK");
    } finally {
      await exhausted.end();
    }
    const ceiling = await client().query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM employees WHERE code = '9999'`);
    expect(ceiling.rows[0]?.n).toBe(0);

    const holder = await openClient();
    const racer = await openClient();
    let finished = false;
    try {
      await holder.query("BEGIN");
      await holder.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [EMPLOYEE_CODE_LOCK_KEY]);
      await holder.query(`INSERT INTO employees (name, code) VALUES ('Held', '2013')`);
      const race = (async () => {
        await racer.query("BEGIN");
        try {
          return await allocateEmployeeCode(dbFor(racer));
        } finally {
          finished = true;
        }
      })();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(finished).toBe(false);
      await holder.query("COMMIT");
      await expect(race).resolves.toBe("2014");
      await racer.query("ROLLBACK");
    } finally {
      await holder.end().catch(() => undefined);
      await racer.end().catch(() => undefined);
    }
    const held = await client().query<{ code: string }>(`SELECT code FROM employees WHERE name = 'Held'`);
    expect(held.rows.map((row) => row.code)).toEqual(["2013"]);
    const generated = await client().query<{ code: string }>(
      `SELECT code FROM employees WHERE name <> 'Historical' AND name <> 'Duplicate' AND name <> 'Held' ORDER BY id`,
    );
    expect(generated.rows.map((row) => row.code)).toEqual(["0001", "0002", "0003", "2008", "2009", "2010", "2011", "2012"]);
  }, 15_000);
});
