import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { isLikelyMediaPath, legacyStorageUrl, normalizeMediaPath } from "@/lib/media";
import { getCurrentUser } from "@/server/current-user";
import { mimeTypeForPath, resolveLocalDiskMedia } from "@/server/local-media";
import { canReadMediaPath, canReadStoredFile, isPublishedMedia } from "@/server/media-access";
import { resolveStoredFile } from "@/server/uploads";

export const dynamic = "force-dynamic";

const LOCAL_STORED_PATH = /^\/?api\/files\/([a-f0-9]{32})$/i;

function decodeSafePath(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Same-origin stand-in for Voyager storage and local stored uploads. Public files stay public. Every other file needs a matching record in scope. */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("path") ?? "";
  const decoded = decodeSafePath(raw);
  if (decoded == null) return new NextResponse("Not found", { status: 404 });
  const mediaPath = normalizeMediaPath(decoded).replace(/^\/+/, "");
  if (!mediaPath || !isLikelyMediaPath(mediaPath)) return new NextResponse("Not found", { status: 404 });
  const user = await getCurrentUser();

  const localMatch = LOCAL_STORED_PATH.exec(mediaPath);
  if (localMatch) {
    const id = localMatch[1];
    const file = await resolveStoredFile(id);
    if (!file) return new NextResponse("Not found", { status: 404 });
    const allowed =
      (user && (!user.status || user.status === "A") && (await canReadStoredFile(user, { id, createdBy: file.createdBy }))) ||
      (await isPublishedMedia(mediaPath));
    if (!allowed) return new NextResponse("Not found", { status: 404 });
    try {
      const bytes = await fs.readFile(file.absolute);
      return new NextResponse(bytes, {
        headers: {
          "Content-Type": file.mimeType,
          "Content-Disposition": `inline; filename="${file.originalName.replace(/["\r\n]/g, "")}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  if (!(await canReadMediaPath(user, mediaPath))) {
    return new NextResponse("Not found", { status: 404 });
  }

  const localDisk = await resolveLocalDiskMedia(mediaPath);
  if (localDisk) {
    return new NextResponse(new Uint8Array(localDisk.bytes), {
      headers: {
        "Content-Type": localDisk.mimeType,
        "Content-Disposition": `inline; filename="${localDisk.name.replace(/["\r\n]/g, "")}"`,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const remoteUrl = legacyStorageUrl(mediaPath);
  if (!remoteUrl) return new NextResponse("Not found", { status: 404 });

  try {
    const upstream = await fetch(remoteUrl, { redirect: "follow" });
    if (upstream.ok && upstream.body) {
      const headerType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const type = headerType && headerType !== "application/octet-stream" ? headerType : mimeTypeForPath(mediaPath);
      return new NextResponse(upstream.body, {
        headers: {
          "Content-Type": type,
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (upstream.status === 404 || upstream.status === 410) {
      return new NextResponse("Not found", { status: 404 });
    }
  } catch {
    // Fall back to direct legacy storage URL when server-side fetch is unavailable.
  }
  return NextResponse.redirect(remoteUrl, 302);
}
