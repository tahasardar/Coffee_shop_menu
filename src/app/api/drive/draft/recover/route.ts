import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
  requireDriveSetup,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Rebuilds the private draft from the live published menu.
 *
 * The response mirrors GET /api/drive/draft — the draft as the body plus the
 * version headers — so the editor can apply a recovery through the same code
 * path it uses for a normal load. Returns 409 when the published menu holds
 * nothing beyond the bundled sample, which callers treat as "nothing to
 * recover" rather than an error.
 */
export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const { draft, draftFile } = await service.rebuildDraftFromPublished(
      setup,
    );
    const versions = await service.getSetupFileVersions(setup);

    return Response.json(draft, {
      headers: {
        "cache-control": "no-store",
        // Custom header alongside ETag: CDN layers may strip the standard one.
        ...(draftFile.etag
          ? { etag: draftFile.etag, "x-draft-etag": draftFile.etag }
          : {}),
        ...(versions.publishedFile.etag
          ? { "x-published-etag": versions.publishedFile.etag }
          : {}),
        ...(versions.manifestFile.etag
          ? { "x-manifest-etag": versions.manifestFile.etag }
          : {}),
      },
    });
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
