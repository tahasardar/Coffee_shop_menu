import { afterEach, describe, expect, it, vi } from "vitest";

import { mockMenu } from "@/lib/menu/mock-data";

const repositoryMocks = vi.hoisted(() => ({
  getPublicMenu: vi.fn(),
}));

vi.mock("@/lib/menu/repository", () => repositoryMocks);

import { GET } from "@/app/api/public/assets/[fileId]/route";

const validFileId = "1AbCdEfGhIjKlMnOpQrStUvWxYz";

function assetRequest(fileId: string) {
  return GET(
    new Request(`http://localhost/api/public/assets/${fileId}`),
    { params: Promise.resolve({ fileId }) },
  );
}

afterEach(() => {
  repositoryMocks.getPublicMenu.mockReset();
  vi.unstubAllGlobals();
});

describe("public asset route proxy boundary", () => {
  it("rejects URL-shaped and invalid IDs before any network request", async () => {
    const upstreamFetch = vi.fn();
    vi.stubGlobal("fetch", upstreamFetch);

    const response = await assetRequest("https:%2F%2Fevil.example");

    expect(response.status).toBe(404);
    expect(upstreamFetch).not.toHaveBeenCalled();
    expect(repositoryMocks.getPublicMenu).not.toHaveBeenCalled();
  });

  it("does not fetch valid-looking IDs absent from the published menu", async () => {
    repositoryMocks.getPublicMenu.mockResolvedValue(mockMenu);
    const upstreamFetch = vi.fn();
    vi.stubGlobal("fetch", upstreamFetch);

    const response = await assetRequest(validFileId);

    expect(response.status).toBe(404);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it("fetches referenced assets only from the fixed Google Drive API host", async () => {
    const published = structuredClone(mockMenu);
    published.items[0]!.imageFileId = validFileId;
    repositoryMocks.getPublicMenu.mockResolvedValue(published);
    vi.stubEnv("GOOGLE_DRIVE_PUBLIC_API_KEY", "restricted-test-key");
    const upstreamFetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          "content-length": "4",
          etag: '"asset-etag"',
        },
      }),
    );
    vi.stubGlobal("fetch", upstreamFetch);

    const response = await assetRequest(validFileId);

    expect(response.status).toBe(200);
    const calledUrl = new URL(String(upstreamFetch.mock.calls[0]![0]));
    expect(calledUrl.origin).toBe("https://www.googleapis.com");
    expect(calledUrl.pathname).toBe(`/drive/v3/files/${validFileId}`);
    expect(calledUrl.searchParams.get("alt")).toBe("media");
    expect(calledUrl.searchParams.get("key")).toBe("restricted-test-key");
  });
});

