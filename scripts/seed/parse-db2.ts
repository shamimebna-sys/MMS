import fs from "node:fs";
import readline from "node:readline";

export type Db2TableDef = {
  table: string;
  columns: string[];
};

export type Db2Row = Record<string, string | null>;

export type Db2ParseHandlers = {
  onTableStart?: (def: Db2TableDef) => void | Promise<void>;
  onRow?: (table: string, columns: string[], values: (string | null)[]) => void | Promise<void>;
  onTableEnd?: (table: string, rowCount: number) => void | Promise<void>;
};

export function normalizeDb2ColumnName(raw: string): string {
  return raw
    .trim()
    .replace(/^\/\/\*\*(.+)\*\*\/\/$/, "$1")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .trim();
}

function splitRowCells(rawLine: string, expectedCols: number): string[] {
  const withoutLeadingPipe = rawLine.startsWith("|") ? rawLine.slice(1) : rawLine;
  const parts = withoutLeadingPipe.split("|");
  if (parts.length <= expectedCols) return parts;
  // If a text field contains extra literal '|' characters, keep the last columns intact or fold excess.
  const head = parts.slice(0, expectedCols - 1);
  const tail = parts.slice(expectedCols - 1).join("|");
  return [...head, tail];
}

export type Db2TableRange = {
  table: string;
  start: number;
  end: number;
};

/**
 * Indexes byte ranges `[start, end)` of every `== Table structure for table ...` section
 * so tables can be streamed in arbitrary topological order with minimal memory.
 */
export async function indexDb2Tables(filePath: string): Promise<Map<string, Db2TableRange>> {
  const ranges = new Map<string, Db2TableRange>();
  const marker = Buffer.from("== Table structure for table ");
  const fd = await fs.promises.open(filePath, "r");
  const stat = await fd.stat();
  const fileSize = stat.size;
  const chunkSize = 4 * 1024 * 1024;
  const overlap = 256;
  const buf = Buffer.allocUnsafe(chunkSize + overlap);

  let filePos = 0;
  let carry = 0;
  let prevTable: string | null = null;
  let prevStart = 0;

  try {
    while (filePos < fileSize) {
      const bytesRead = (await fd.read(buf, carry, chunkSize, filePos)).bytesRead;
      if (bytesRead === 0) break;
      const totalLen = carry + bytesRead;
      const baseFileOffset = filePos - carry;
      const searchLimit = filePos + bytesRead < fileSize ? totalLen - overlap : totalLen;

      let idx = 0;
      while (idx < searchLimit) {
        const found = buf.indexOf(marker, idx);
        if (found === -1 || found >= searchLimit) break;
        const atLineStart = found === 0 || buf[found - 1] === 0x0a;
        if (atLineStart) {
          const lineEnd = buf.indexOf(0x0a, found);
          const endPos = lineEnd === -1 ? totalLen : lineEnd;
          const lineStr = buf.subarray(found, endPos).toString("utf8").replace(/\r$/, "");
          const tableName = lineStr.slice(marker.length).trim();
          const absStart = baseFileOffset + found;
          if (prevTable !== null) {
            ranges.set(prevTable, { table: prevTable, start: prevStart, end: absStart });
          }
          prevTable = tableName;
          prevStart = absStart;
        }
        idx = found + marker.length;
      }

      filePos += bytesRead;
      if (filePos < fileSize) {
        const keep = Math.min(overlap, totalLen);
        buf.copy(buf, 0, totalLen - keep, totalLen);
        carry = keep;
      } else {
        carry = 0;
      }
    }
    if (prevTable !== null) {
      ranges.set(prevTable, { table: prevTable, start: prevStart, end: fileSize });
    }
  } finally {
    await fd.close();
  }

  return ranges;
}

/**
 * Streams and parses a phpMyAdmin Markdown-style dump (`docs/db2.txt`), or a byte slice `[start, end)`.
 */
export async function parseDb2File(
  filePath: string,
  handlers: Db2ParseHandlers,
  range?: { start: number; end: number },
): Promise<Map<string, number>> {
  const stream = range
    ? fs.createReadStream(filePath, { encoding: "utf8", start: range.start, end: Math.max(range.start, range.end - 1) })
    : fs.createReadStream(filePath, { encoding: "utf8" });
  const rl = readline.createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  const counts = new Map<string, number>();
  let mode: "seek" | "struct" | "data" = "seek";
  let currentTable: string | null = null;
  let tableCols: string[] = [];
  let rowCount = 0;
  let pendingLine: string | null = null;
  let structStarted = false;

  async function flushTable() {
    if (!currentTable) return;
    if (pendingLine !== null && tableCols.length > 0) {
      const cells = splitRowCells(pendingLine, tableCols.length);
      while (cells.length < tableCols.length) cells.push("");
      const values = cells.map((v) => (v === "NULL" ? null : v));
      await handlers.onRow?.(currentTable, tableCols, values);
      rowCount++;
      pendingLine = null;
    }
    counts.set(currentTable, rowCount);
    await handlers.onTableEnd?.(currentTable, rowCount);
  }

  for await (const line of rl) {
    const structMatch = /^== Table structure for table (.+)$/.exec(line);
    if (structMatch) {
      await flushTable();
      currentTable = structMatch[1].trim();
      tableCols = [];
      rowCount = 0;
      pendingLine = null;
      structStarted = false;
      mode = "struct";
      continue;
    }

    const dumpMatch = /^== Dumping data for table (.+)$/.exec(line);
    if (dumpMatch) {
      const dumpTable = dumpMatch[1].trim();
      if (currentTable !== dumpTable) {
        await flushTable();
        currentTable = dumpTable;
        tableCols = [];
        rowCount = 0;
        pendingLine = null;
      }
      await handlers.onTableStart?.({ table: currentTable, columns: tableCols });
      mode = "data";
      pendingLine = null;
      continue;
    }

    if (mode === "struct") {
      if (line.startsWith("|Column|")) {
        structStarted = true;
        continue;
      }
      if (!structStarted || line.startsWith("|--")) continue;
      if (line.startsWith("|")) {
        const parts = line.slice(1).split("|");
        const colName = normalizeDb2ColumnName(parts[0] ?? "");
        if (colName) tableCols.push(colName);
      }
      continue;
    }

    if (mode === "data" && currentTable && tableCols.length > 0) {
      if (pendingLine !== null) {
        pendingLine += "\n" + line;
        const parts = pendingLine.slice(1).split("|");
        if (parts.length >= tableCols.length) {
          const cells = splitRowCells(pendingLine, tableCols.length);
          const values = cells.map((v) => (v === "NULL" ? null : v));
          await handlers.onRow?.(currentTable, tableCols, values);
          rowCount++;
          pendingLine = null;
        }
      } else if (line.startsWith("|")) {
        const parts = line.slice(1).split("|");
        if (parts.length >= tableCols.length) {
          const cells = splitRowCells(line, tableCols.length);
          const values = cells.map((v) => (v === "NULL" ? null : v));
          await handlers.onRow?.(currentTable, tableCols, values);
          rowCount++;
        } else {
          pendingLine = line;
        }
      }
    }
  }

  await flushTable();
  return counts;
}
