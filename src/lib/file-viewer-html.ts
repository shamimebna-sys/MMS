function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function isInlineViewableMime(mimeType: string): boolean {
  const normalized = mimeType.split(";")[0].trim().toLowerCase();
  return normalized.startsWith("image/") || normalized === "application/pdf" || normalized.startsWith("text/");
}

export function isHtmlViewerMime(mimeType: string): boolean {
  const normalized = mimeType.split(";")[0].trim().toLowerCase();
  return normalized.startsWith("image/") || normalized.startsWith("text/");
}

export function wantsHtmlFileViewer(request: Request, mimeType?: string): boolean {
  if (mimeType && !isHtmlViewerMime(mimeType)) {
    return false;
  }
  const url = new URL(request.url);
  if (url.searchParams.get("download") === "1" || url.searchParams.get("raw") === "1") {
    return false;
  }
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  return accept.includes("text/html");
}

function appendQueryFlag(basePathWithQuery: string, flag: string): string {
  const sep = basePathWithQuery.includes("?") ? "&" : "?";
  return `${basePathWithQuery}${sep}${flag}=1`;
}

export function renderInlineFileViewerHtml(options: {
  requestUrl: string;
  fileName: string;
  mimeType: string;
}): string {
  const url = new URL(options.requestUrl);
  const base = `${url.pathname}${url.search}`;
  const rawUrl = escapeHtml(appendQueryFlag(base, "raw"));
  const downloadUrl = escapeHtml(appendQueryFlag(base, "download"));
  const safeName = escapeHtml(options.fileName || "File");
  const isImage = options.mimeType.split(";")[0].trim().toLowerCase().startsWith("image/");

  const bodyContent = isImage
    ? `<div class="img-wrap"><img src="${rawUrl}" alt="${safeName}" /></div>`
    : `<iframe src="${rawUrl}" title="${safeName}"></iframe>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #0f172a; color: #f8fafc; height: 100vh; display: flex; flex-direction: column; }
    header { height: 48px; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; background: #0f172a; border-bottom: 1px solid rgba(255,255,255,0.12); flex-shrink: 0; }
    .name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dl { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 6px; background: #ffffff; color: #0f172a; font-size: 12.5px; font-weight: 600; text-decoration: none; flex-shrink: 0; }
    .dl:hover { background: #e2e8f0; }
    main { flex: 1; min-height: 0; background: #1e293b; }
    iframe { width: 100%; height: 100%; border: 0; display: block; background: #ffffff; }
    .img-wrap { width: 100%; height: 100%; overflow: auto; display: grid; place-items: center; padding: 20px; }
    .img-wrap img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 4px; box-shadow: 0 8px 30px rgba(0,0,0,0.4); }
  </style>
</head>
<body>
  <header>
    <span class="name" title="${safeName}">${safeName}</span>
    <a class="dl" href="${downloadUrl}" download="${safeName}">Download</a>
  </header>
  <main>${bodyContent}</main>
</body>
</html>`;
}
