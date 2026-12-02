const STORAGE_ROOT = (process.env.LEGACY_STORAGE_URL || "https://eujobbd.com/storage").replace(/\/$/, "");

export function normalizeMediaPath(raw: string | null | undefined): string {
  let value = (raw ?? "").trim().replace(/\\\//g, "/").replace(/\\/g, "/");
  if (!value) return "";
  if (value.startsWith(`${STORAGE_ROOT}/`)) {
    value = value.slice(STORAGE_ROOT.length + 1);
  } else {
    const storageOriginMatch = /^https?:\/\/[^/]+\/storage\/(.+)$/i.exec(value);
    if (storageOriginMatch) value = storageOriginMatch[1];
  }
  if (/^\/?api\/files\/[a-f0-9]{32}$/i.test(value)) {
    return value.startsWith("/") ? value : `/${value}`;
  }
  if (/^\/?api\/media\b/i.test(value)) {
    return value.startsWith("/") ? value : `/${value}`;
  }
  return value
    .replace(/^\/+/, "")
    .replace(/^(?:public\/storage\/|public\/|storage\/)+/i, "")
    .replace(/^\/+/, "");
}

function parseJsonEntry(entry: unknown): { path: string; name: string } | null {
  if (typeof entry === "string") {
    const path = normalizeMediaPath(entry);
    return path ? { path, name: path.split("/").pop() ?? path } : null;
  }
  if (entry && typeof entry === "object") {
    const record = entry as Record<string, unknown>;
    const rawPath = record.download_link ?? record.path ?? record.url ?? record.file_path ?? "";
    const path = normalizeMediaPath(typeof rawPath === "string" ? rawPath : "");
    if (!path) return null;
    const rawName = record.original_name ?? record.name ?? "";
    const name = typeof rawName === "string" && rawName.trim() ? rawName.trim() : (path.split("/").pop() ?? path);
    return { path, name };
  }
  return null;
}

export function storedFiles(value: string | null | undefined): Array<{ path: string; name: string }> {
  const text = (value ?? "").trim();
  if (!text || text === "[]" || text === "{}") return [];
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed.map(parseJsonEntry).filter((item): item is { path: string; name: string } => item !== null);
      }
      const single = parseJsonEntry(parsed);
      return single ? [single] : [];
    } catch {
      return [];
    }
  }
  const path = normalizeMediaPath(text);
  return path ? [{ path, name: path.split("/").pop() ?? path }] : [];
}

export function legacyStorageUrl(path: string | null | undefined): string {
  const relative = normalizeMediaPath(path).replace(/^\/+/, "");
  if (!relative || relative.includes("..") || relative.startsWith("api/")) return "";
  const encoded = relative.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return `${STORAGE_ROOT}/${encoded}`;
}

/** Voyager stores files as `candidates/May2025/file.jpg`. Serve them from this app so the content policy allows the image. */
export function mediaUrl(path: string | null | undefined): string {
  const raw = (path ?? "").trim();
  if (!raw || raw === "[]" || raw === "{}") return "";
  const unwrapped = storedFiles(raw)[0]?.path ?? normalizeMediaPath(raw);
  if (!unwrapped) return "";
  if (unwrapped.startsWith("/api/")) return unwrapped;
  if (unwrapped.includes("..") || unwrapped.startsWith("http://") || unwrapped.startsWith("https://")) return "";
  return `/api/media?path=${encodeURIComponent(unwrapped)}`;
}

export function isImagePath(path: string | null | undefined): boolean {
  const unwrapped = storedFiles(path)[0]?.path ?? normalizeMediaPath(path);
  return /\.(jpe?g|png|webp|gif|bmp|svg)(\?|#|$)/i.test(unwrapped);
}
