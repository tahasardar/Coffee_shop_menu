import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// Mock storage mode never reaches the OAuth boundary; stubbing it keeps the
// next-auth import chain (which needs the Next server runtime) out of Vitest.
vi.mock("@/lib/auth/request-access", () => ({
  adminAccessErrorResponse: () => null,
  requireGoogleDriveTokenProvider: () => {
    throw new Error("Drive OAuth must not be used in mock storage mode.");
  },
}));

const ORIGIN = "http://localhost:3000";

function mutation(path: string, body?: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      host: "localhost:3000",
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body }),
  });
}

/**
 * Exercises the Drive routes end to end against the in-memory adapter that
 * local mock mode already uses, so the JSON contract the admin client reads
 * cannot drift from what the routes actually return.
 */
describe("Drive API route contract (mock storage mode)", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("MENU_STORAGE_MODE", "mock");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", ORIGIN);
    vi.resetModules();
  });

  it("reports an unconfigured workspace before setup runs", async () => {
    const { GET } = await import("@/app/api/drive/status/route");
    const response = await GET(new Request(`${ORIGIN}/api/drive/status`));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ connected: true, configured: false });
    expect(body.publishedMenuFolderId).toBeNull();
    expect(body.publishedMenuFolderUrl).toBeNull();
  });

  it("creates the workspace, then publishes through the folder contract", async () => {
    const setupRoute = await import("@/app/api/drive/setup/route");
    const setupResponse = await setupRoute.POST(
      mutation("/api/drive/setup"),
    );
    const setupBody = (await setupResponse.json()) as Record<
      string,
      string | null
    >;

    expect(setupResponse.status).toBe(201);
    // Every field the admin client requires before it will switch to Drive.
    expect(setupBody.publishedMenuFileId).toBeTruthy();
    expect(setupBody.publishedMenuFolderId).toBeTruthy();
    expect(setupBody.publishedMenuFolderUrl).toContain(
      "https://drive.google.com/drive/folders/",
    );
    expect(setupBody.draftEtag).toBeTruthy();
    expect(setupBody.publishedEtag).toBeTruthy();
    expect(setupResponse.headers.get("x-published-etag")).toBe(
      setupBody.publishedEtag,
    );

    const statusRoute = await import("@/app/api/drive/status/route");
    const statusBody = (await (
      await statusRoute.GET(new Request(`${ORIGIN}/api/drive/status`))
    ).json()) as Record<string, unknown>;
    expect(statusBody).toMatchObject({
      connected: true,
      configured: true,
      publishedMenuFolderId: setupBody.publishedMenuFolderId,
    });

    // The draft route hands the client both preconditions publish requires.
    const draftRoute = await import("@/app/api/drive/draft/route");
    const draftResponse = await draftRoute.GET(
      new Request(`${ORIGIN}/api/drive/draft`),
    );
    const draftEtag = draftResponse.headers.get("etag");
    const publishedEtag = draftResponse.headers.get("x-published-etag");
    expect(draftEtag).toBeTruthy();
    expect(publishedEtag).toBeTruthy();
    const draft = (await draftResponse.json()) as Record<string, unknown>;

    const publishRoute = await import("@/app/api/drive/publish/route");
    const publishRequest = new Request(`${ORIGIN}/api/drive/publish`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        host: "localhost:3000",
        "content-type": "application/json",
        "x-draft-etag": draftEtag!,
        "x-published-etag": publishedEtag!,
      },
      body: JSON.stringify(draft),
    });
    const publishResponse = await publishRoute.POST(publishRequest);
    const publishBody = (await publishResponse.json()) as Record<
      string,
      unknown
    >;

    expect(publishResponse.status).toBe(200);
    expect(publishBody).toMatchObject({
      published: true,
      draftSynchronized: true,
      manifestSynchronized: true,
      publishedMenuFolderId: setupBody.publishedMenuFolderId,
    });
    // setup() seeds published-menu.json at revision 1, so the first publish is 2.
    expect(publishBody.revision).toBe(2);
    expect(publishResponse.headers.get("x-published-etag")).toBe(
      publishBody.publishedEtag,
    );
  });

  it("rejects a publish that reuses a stale published ETag", async () => {
    const setupRoute = await import("@/app/api/drive/setup/route");
    await setupRoute.POST(mutation("/api/drive/setup"));

    const draftRoute = await import("@/app/api/drive/draft/route");
    const draftResponse = await draftRoute.GET(
      new Request(`${ORIGIN}/api/drive/draft`),
    );
    const draft = await draftResponse.json();

    const publishRoute = await import("@/app/api/drive/publish/route");
    const response = await publishRoute.POST(
      new Request(`${ORIGIN}/api/drive/publish`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          host: "localhost:3000",
          "content-type": "application/json",
          "x-draft-etag": draftResponse.headers.get("etag")!,
          "x-published-etag": '"stale-published"',
        },
        body: JSON.stringify(draft),
      }),
    );

    expect(response.status).toBe(409);
    expect((await response.json()) as { error: { code: string } }).toMatchObject(
      { error: { code: "CONFLICT" } },
    );
  });
});
