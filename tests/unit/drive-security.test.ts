import { describe, expect, it } from "vitest";

import {
  buildGoogleDriveResourceKeyHeader,
  extractDriveFolderId,
  extractDriveFolderReference,
  extractDriveFileId,
  isDriveFileId,
  isDriveResourceKey,
  publicAssetPath,
} from "../../src/lib/drive/file-id";
import {
  buildGoogleDriveFolderChildrenListUrl,
  buildGoogleDriveMediaUrl,
  buildGoogleDrivePublicDownloadUrl,
  googleDriveFolderChildrenFields,
  isSafeLocalImagePath,
  isSafePrivateDriveAssetPath,
  sanitizePublicUrl,
} from "../../src/lib/security/urls";

describe("Drive ID and URL security", () => {
  const fileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";

  it("accepts only opaque Google Drive IDs", () => {
    expect(isDriveFileId(fileId)).toBe(true);
    expect(isDriveFileId("short")).toBe(false);
    expect(isDriveFileId("https://evil.example/file")).toBe(false);
    expect(isDriveFileId("../../etc/passwd________________")).toBe(false);
    expect(publicAssetPath(fileId)).toBe(`/api/public/assets/${fileId}`);
    expect(() => publicAssetPath("https://evil.example")).toThrow();
  });

  it("extracts IDs only from supported Google Drive file-share URLs", () => {
    expect(extractDriveFileId(fileId)).toBe(fileId);
    expect(
      extractDriveFileId(
        `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
      ),
    ).toBe(fileId);
    expect(
      extractDriveFileId(
        `https://drive.google.com/open?id=${fileId}&usp=drive_copy`,
      ),
    ).toBe(fileId);
    expect(
      extractDriveFileId(
        `https://drive.google.com/uc?export=download&id=${fileId}`,
      ),
    ).toBe(fileId);

    expect(
      extractDriveFileId(`https://attacker.example/file/d/${fileId}/view`),
    ).toBeNull();
    expect(
      extractDriveFileId(
        `https://drive.google.com.attacker.example/file/d/${fileId}/view`,
      ),
    ).toBeNull();
    expect(
      extractDriveFileId(`https://drive.google.com/drive/folders/${fileId}`),
    ).toBeNull();
    expect(
      extractDriveFileId(
        `https://drive.google.com/file/d/${fileId}/view#unexpected`,
      ),
    ).toBeNull();
    expect(
      extractDriveFileId(
        `https://drive.google.com/file/d/${fileId}/vi\u000Aew`,
      ),
    ).toBeNull();
  });

  it("parses only exact Drive folder links and retains safe resource keys", () => {
    const resourceKey = "0-safeResource_Key-123";
    const shareUrl =
      `https://drive.google.com/drive/folders/${fileId}` +
      `?resourcekey=${resourceKey}&usp=sharing`;

    expect(extractDriveFolderReference(fileId)).toEqual({
      folderId: fileId,
    });
    expect(extractDriveFolderReference(shareUrl)).toEqual({
      folderId: fileId,
      resourceKey,
    });
    expect(extractDriveFolderId(shareUrl)).toBe(fileId);
    expect(isDriveResourceKey(resourceKey)).toBe(true);

    expect(
      extractDriveFolderReference(
        `${shareUrl}&redirect=https%3A%2F%2Fevil.example`,
      ),
    ).toBeNull();
    expect(
      extractDriveFolderReference(
        `https://drive.google.com/drive/folders/${fileId}?resourcekey=${resourceKey}&resourcekey=duplicate`,
      ),
    ).toBeNull();
    expect(
      extractDriveFolderReference(
        `https://drive.google.com/drive/folders/${fileId}?resourcekey=bad%2Fkey`,
      ),
    ).toBeNull();
    expect(
      extractDriveFolderReference(
        `https://drive.google.com/drive/folders/${fileId}/children`,
      ),
    ).toBeNull();
    expect(
      extractDriveFolderReference(
        `https://drive.google.com.attacker.example/drive/folders/${fileId}`,
      ),
    ).toBeNull();
  });

  it("constructs a fixed-host Drive URL", () => {
    const url = buildGoogleDriveMediaUrl(fileId, "restricted-key");
    expect(url.origin).toBe("https://www.googleapis.com");
    expect(url.pathname).toBe(`/drive/v3/files/${fileId}`);
    expect(url.searchParams.get("alt")).toBe("media");
    expect(url.searchParams.get("key")).toBe("restricted-key");
  });

  it("constructs a fixed, parent-scoped Drive folder listing request", () => {
    const url = buildGoogleDriveFolderChildrenListUrl(
      fileId,
      "restricted-key",
    );
    expect(url.origin).toBe("https://www.googleapis.com");
    expect(url.pathname).toBe("/drive/v3/files");
    expect(url.searchParams.get("q")).toBe(
      `'${fileId}' in parents and trashed = false`,
    );
    expect(url.searchParams.get("spaces")).toBe("drive");
    expect(url.searchParams.get("pageSize")).toBe("100");
    expect(url.searchParams.get("orderBy")).toBe("name");
    expect(url.searchParams.get("fields")).toBe(
      googleDriveFolderChildrenFields,
    );
    expect(url.searchParams.has("corpora")).toBe(false);
    expect(url.searchParams.get("key")).toBe("restricted-key");
    expect(() =>
      buildGoogleDriveFolderChildrenListUrl(fileId, "\r\ninjected"),
    ).toThrow();
  });

  it("builds injection-safe Drive resource-key headers", () => {
    const resourceKey = "0-safeResource_Key-123";
    expect(
      buildGoogleDriveResourceKeyHeader([
        { fileId, resourceKey },
        { fileId, resourceKey },
      ]),
    ).toBe(`${fileId}/${resourceKey}`);
    expect(
      buildGoogleDriveResourceKeyHeader([
        { fileId, resourceKey: undefined },
      ]),
    ).toBeUndefined();
    expect(() =>
      buildGoogleDriveResourceKeyHeader([
        { fileId, resourceKey: "bad,key" },
      ]),
    ).toThrow();
  });

  it("constructs a fixed-host public Drive download fallback", () => {
    const url = buildGoogleDrivePublicDownloadUrl(fileId);
    expect(url.origin).toBe("https://drive.usercontent.google.com");
    expect(url.pathname).toBe("/download");
    expect(url.searchParams.get("id")).toBe(fileId);
    expect(url.searchParams.get("export")).toBe("download");
    expect(url.searchParams.get("confirm")).toBe("t");
    expect(() =>
      buildGoogleDrivePublicDownloadUrl("https://attacker.example"),
    ).toThrow();
  });

  it("rejects dangerous user links and local image paths", () => {
    expect(sanitizePublicUrl("javascript:alert(1)")).toBeUndefined();
    expect(
      sanitizePublicUrl("https://user:pass@example.com/private"),
    ).toBeUndefined();
    expect(sanitizePublicUrl("http://127.0.0.1/secret")).toBeUndefined();
    expect(sanitizePublicUrl("http://[::1]/secret")).toBeUndefined();
    expect(sanitizePublicUrl("http://admin.localhost/secret")).toBeUndefined();
    expect(sanitizePublicUrl("https://example.com/menu#section")).toBe(
      "https://example.com/menu",
    );

    expect(isSafeLocalImagePath("/images/cappuccino.png")).toBe(true);
    expect(isSafeLocalImagePath("/images/../secret.png")).toBe(false);
    expect(isSafeLocalImagePath("/images/%2e%2e/secret.png")).toBe(false);
    expect(isSafeLocalImagePath("https://evil.example/image.png")).toBe(
      false,
    );
    expect(
      isSafePrivateDriveAssetPath(`/api/drive/assets/${fileId}`),
    ).toBe(true);
    expect(
      isSafePrivateDriveAssetPath(
        `/api/drive/assets/${fileId}?url=https://evil.example`,
      ),
    ).toBe(false);
  });
});
