import { describe, expect, it } from "vitest";
import {
  isInlineViewableMime,
  renderInlineFileViewerHtml,
  wantsHtmlFileViewer,
} from "@/lib/file-viewer-html";

describe("inline file viewer helpers", () => {
  it("recognizes browser-viewable MIME types", () => {
    expect(isInlineViewableMime("image/png")).toBe(true);
    expect(isInlineViewableMime("application/pdf")).toBe(true);
    expect(isInlineViewableMime("text/plain; charset=utf-8")).toBe(true);
    expect(isInlineViewableMime("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false);
  });

  it("only returns HTML viewer for image/text navigation requests without raw/download flags (never PDF)", () => {
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc", { headers: { accept: "text/html,application/xhtml+xml" } }),
        "image/png",
      ),
    ).toBe(true);
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc", { headers: { accept: "text/html,application/xhtml+xml" } }),
        "text/plain",
      ),
    ).toBe(true);
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc", { headers: { accept: "text/html,application/xhtml+xml" } }),
        "application/pdf",
      ),
    ).toBe(false);
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc?raw=1", { headers: { accept: "text/html" } }),
        "image/png",
      ),
    ).toBe(false);
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc?download=1", { headers: { accept: "text/html" } }),
        "image/png",
      ),
    ).toBe(false);
    expect(
      wantsHtmlFileViewer(
        new Request("http://localhost:3000/api/files/abc", { headers: { accept: "image/webp,*/*" } }),
        "image/png",
      ),
    ).toBe(false);
  });

  it("renders inline viewer HTML with raw embed and download button", () => {
    const pdfHtml = renderInlineFileViewerHtml({
      requestUrl: "http://localhost:3000/api/media?path=%2Fapi%2Ffiles%2Fabc",
      fileName: "license.pdf",
      mimeType: "application/pdf",
    });
    expect(pdfHtml).toContain('<iframe src="/api/media?path=%2Fapi%2Ffiles%2Fabc&amp;raw=1"');
    expect(pdfHtml).toContain('<a class="dl" href="/api/media?path=%2Fapi%2Ffiles%2Fabc&amp;download=1" download="license.pdf">Download</a>');

    const imgHtml = renderInlineFileViewerHtml({
      requestUrl: "http://localhost:3000/api/files/abc",
      fileName: "logo<1>.png",
      mimeType: "image/png",
    });
    expect(imgHtml).toContain('<img src="/api/files/abc?raw=1" alt="logo&lt;1&gt;.png"');
    expect(imgHtml).toContain('href="/api/files/abc?download=1"');
  });
});
