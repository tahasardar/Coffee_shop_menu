import { describe, expect, it } from "vitest";

import {
  isDriveFileId,
  publicAssetPath,
} from "../../src/lib/drive/file-id";
import {
  buildGoogleDriveMediaUrl,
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

  it("constructs a fixed-host Drive URL", () => {
    const url = buildGoogleDriveMediaUrl(fileId, "restricted-key");
    expect(url.origin).toBe("https://www.googleapis.com");
    expect(url.pathname).toBe(`/drive/v3/files/${fileId}`);
    expect(url.searchParams.get("alt")).toBe("media");
    expect(url.searchParams.get("key")).toBe("restricted-key");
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
