import fs from "node:fs/promises";
import { isInlineViewableMime, renderInlineFileViewerHtml, wantsHtmlFileViewer } from "@/lib/file-viewer-html";
import { getCurrentUser } from "@/server/current-user";
import { canReadStoredFile } from "@/server/media-access";
import { resolveStoredFile } from "@/server/uploads";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await context.params;
  const file = await resolveStoredFile(id);
  if (!file || !(await canReadStoredFile(user, { id, createdBy: file.createdBy }))) {
    return new Response("Not found", { status: 404 });
  }
  const forceDownload = new URL(request.url).searchParams.get("download") === "1";
  const viewable = isInlineViewableMime(file.mimeType);
  if (!forceDownload && wantsHtmlFileViewer(request, file.mimeType)) {
    return new Response(
      renderInlineFileViewerHtml({
        requestUrl: request.url,
        fileName: file.originalName,
        mimeType: file.mimeType,
      }),
      {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }
  try {
    const bytes = await fs.readFile(file.absolute);
    const safeName = file.originalName.replace(/["\r\n]/g, "");
    const disposition = forceDownload || !viewable ? "attachment" : "inline";
    return new Response(bytes, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
