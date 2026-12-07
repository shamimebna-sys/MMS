import { describe, expect, it } from "vitest";
import { isSafeMediaPath } from "@/lib/auth/public-candidate";
import { isImagePath, isLikelyMediaPath, legacyStorageUrl, mediaUrl, normalizeMediaPath, storedFiles } from "@/lib/media";

describe("shared media path normalization and URL resolution", () => {
  it("normalizes Voyager slashes, storage/public prefixes, and full legacy URLs", () => {
    expect(normalizeMediaPath("candidates\\Feb2025\\photo.jpg")).toBe("candidates/Feb2025/photo.jpg");
    expect(normalizeMediaPath("/storage/medicals/March2025/scan.pdf")).toBe("medicals/March2025/scan.pdf");
    expect(normalizeMediaPath("public/storage/announcements/Feb2025/notice.pdf")).toBe("announcements/Feb2025/notice.pdf");
    expect(normalizeMediaPath("public/users/default.png")).toBe("users/default.png");
    expect(normalizeMediaPath("https://eujobbd.com/storage/manpower-trainings/doc.pdf")).toBe("manpower-trainings/doc.pdf");
    expect(normalizeMediaPath("api/files/0123456789abcdef0123456789abcdef")).toBe("/api/files/0123456789abcdef0123456789abcdef");
  });

  it("unwraps Voyager JSON arrays, objects, and plain strings in storedFiles", () => {
    expect(storedFiles('[{"download_link":"candidates\\/Feb2025\\/a.jpg","original_name":"a.jpg"}]')).toEqual([
      { path: "candidates/Feb2025/a.jpg", name: "a.jpg" },
    ]);
    expect(storedFiles('{"path":"/storage/documents/May2025/cv.pdf","name":"cv.pdf"}')).toEqual([
      { path: "documents/May2025/cv.pdf", name: "cv.pdf" },
    ]);
    expect(storedFiles('["medicals/April2025/report.pdf"]')).toEqual([
      { path: "medicals/April2025/report.pdf", name: "report.pdf" },
    ]);
    expect(storedFiles("[]")).toEqual([]);
    expect(storedFiles("{}")).toEqual([]);
  });

  it("resolves mediaUrl, isImagePath, and encoded legacyStorageUrl fallback", () => {
    expect(mediaUrl('[{"download_link":"candidates/Feb2025/My Photo (1).jpg"}]')).toBe(
      "/api/media?path=candidates%2FFeb2025%2FMy%20Photo%20(1).jpg",
    );
    expect(mediaUrl("/api/files/0123456789abcdef0123456789abcdef")).toBe("/api/files/0123456789abcdef0123456789abcdef");
    expect(mediaUrl("[]")).toBe("");

    expect(isImagePath('[{"download_link":"candidates/Feb2025/photo.webp"}]')).toBe(true);
    expect(isImagePath("medicals/Feb2025/report.pdf")).toBe(false);

    expect(legacyStorageUrl("candidates/Feb2025/My Photo (1).jpg")).toBe(
      "https://eujobbd.com/storage/candidates/Feb2025/My%20Photo%20(1).jpg",
    );
    expect(isSafeMediaPath("candidates/Feb2025/My Photo (1).jpg")).toBe(true);
    expect(isSafeMediaPath("../secret.pdf")).toBe(false);
  });

  it("never treats plain names, emails, numbers, or arbitrary text as media paths", () => {
    for (const nonFile of [
      "Md. Shamim Ebna Hasan",
      "company@user.com",
      "235.00",
      "01711606564",
      "UTTRA DHAKA",
      "Active",
      "2026-12-06",
      "House-326, Road-18",
      ".hidden",
      "../etc/passwd.txt",
    ]) {
      expect(isLikelyMediaPath(nonFile)).toBe(false);
      expect(storedFiles(nonFile)).toEqual([]);
      expect(mediaUrl(nonFile)).toBe("");
    }
    expect(isLikelyMediaPath("candidates/June2025/photo.JPG")).toBe(true);
    expect(isLikelyMediaPath("medicals/April2025/report.pdf")).toBe(true);
    expect(isLikelyMediaPath("/api/files/0123456789abcdef0123456789abcdef")).toBe(true);
  });
});
