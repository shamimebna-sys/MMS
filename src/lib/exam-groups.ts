/**
 * Parses single, comma-separated, or JSON-array group IDs stored in exams.class_group_id
 * into deduplicated positive integer strings (preserving order).
 */
export function parseExamGroupIds(raw: string | string[] | null | undefined): string[] {
  if (raw == null) return [];
  const items: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      for (const part of String(entry ?? "").split(",")) {
        items.push(part);
      }
    }
  } else {
    const trimmed = String(raw).trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parseExamGroupIds(parsed.map((v) => String(v ?? "")));
        }
      } catch {
        // Fall back to comma splitting below.
      }
    }
    for (const part of trimmed.split(",")) {
      items.push(part);
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!/^[1-9]\d*$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

/**
 * Formats selected group IDs for persistence in exams.class_group_id (varchar(200)).
 * Returns null when no valid group IDs are selected.
 */
export function formatExamGroupIds(raw: string | string[] | null | undefined): string | null {
  const ids = parseExamGroupIds(raw);
  if (ids.length === 0) return null;
  const joined = ids.join(",");
  if (joined.length > 200) {
    throw new Error("Too many groups selected for one exam.");
  }
  return joined;
}
