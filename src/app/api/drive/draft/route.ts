import { assertSameOriginMutation } from "@/lib/security/request";
import { DriveError } from "@/lib/drive/errors";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
  requireDriveSetup,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DRAFT_BYTES = 2 * 1024 * 1024;

export async function GET(request: Request) {
  try {
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const [snapshot, versions] = await Promise.all([
      service.loadDraftSnapshot(setup.draftMenuFileId),
      service.getSetupFileVersions(setup),
    ]);
    return Response.json(snapshot.draft, {
      headers: {
        "cache-control": "private, no-store",
        // The token also travels in a custom header: CDN layers (Vercel's
        // included) may strip or rewrite a standard ETag when they compress
        // the body, and losing it locks the editor out of saving.
        ...(snapshot.file.etag
          ? { etag: snapshot.file.etag, "x-draft-etag": snapshot.file.etag }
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

export async function PUT(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const expectedEtag = request.headers.get("if-match");
    if (!expectedEtag) {
      throw new DriveError("precondition_required", {
        message: "Reload the Drive draft before saving.",
      });
    }
    const declaredSize = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredSize) && declaredSize > MAX_DRAFT_BYTES) {
      return Response.json(
        {
          error: {
            code: "DRAFT_TOO_LARGE",
            message: "The draft is larger than the 2 MB limit.",
          },
        },
        { status: 413 },
      );
    }

    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_DRAFT_BYTES) {
      return Response.json(
        {
          error: {
            code: "DRAFT_TOO_LARGE",
            message: "The draft is larger than the 2 MB limit.",
          },
        },
        { status: 413 },
      );
    }

    const input = JSON.parse(text) as unknown;
    const file = await service.saveDraft(setup.draftMenuFileId, input, {
      expectedEtag,
      // Writing the bundled sample over a real menu is refused unless the
      // caller says it meant to reset, which keeps a stale tab or a replayed
      // autosave from erasing the owner's menu.
      allowSampleReset:
        request.headers.get("x-allow-sample-reset") === "1",
    });

    return Response.json(
      {
        saved: true,
        modifiedAt: file.modifiedTime ?? new Date().toISOString(),
        etag: file.etag ?? null,
      },
      {
        headers: {
          "cache-control": "no-store",
          ...(file.etag ? { "x-draft-etag": file.etag } : {}),
          ...(file.etag ? { etag: file.etag } : {}),
        },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
