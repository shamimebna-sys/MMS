import fs from "node:fs/promises";
import path from "node:path";

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv",
  ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip",
};

export function mimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath.split("?")[0] ?? "").toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

function localRoots(): string[] {
  const cwd = process.cwd();
  return [
    path.resolve(/*turbopackIgnore: true*/ cwd, "public", "storage"),
    path.resolve(/*turbopackIgnore: true*/ cwd, "public"),
    path.resolve(/*turbopackIgnore: true*/ cwd, "storage"),
    path.resolve(process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ cwd, "data", "uploads")),
  ];
}

export async function resolveLocalDiskMedia(
  relativePath: string,
): Promise<{ bytes: Buffer; mimeType: string; name: string } | null> {
  const clean = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\0")) return null;
  const segments = clean.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  for (const root of localRoots()) {
    const candidate = path.resolve(root, ...segments);
    if (!candidate.startsWith(root + path.sep)) continue;
    try {
      const stat = await fs.stat(candidate);
      if (!stat.isFile()) continue;
      const bytes = await fs.readFile(candidate);
      return {
        bytes,
        mimeType: mimeTypeForPath(candidate),
        name: segments[segments.length - 1] ?? "file",
      };
    } catch {
      // Try next local storage root.
    }
  }
  return null;
}
