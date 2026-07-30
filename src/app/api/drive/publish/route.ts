import { revalidatePath, revalidateTag } from "next/cache";

import { DriveError } from "@/lib/drive/errors";
import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
  requireDriveSetup,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PUBLISH_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const expectedDraftEtag = request.headers.get("x-draft-etag");
    const expectedPublishedEtag = request.headers.get(
      "x-published-etag",
    );
    if (!expectedDraftEtag || !expectedPublishedEtag) {
      throw new DriveError("precondition_required", {
        message:
          "Reload the Drive draft before publishing so version checks can be applied.",
      });
    }
    const declaredSize = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(declaredSize) &&
      declaredSize > MAX_PUBLISH_BYTES
    ) {
      return Response.json(
        {
          error: {
            code: "DRAFT_TOO_LARGE",
            message: "The menu draft is larger than the 2 MB limit.",
          },
        },
        { status: 413 },
      );
    }
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_PUBLISH_BYTES) {
      return Response.json(
        {
          error: {
            code: "DRAFT_TOO_LARGE",
            message: "The menu draft is larger than the 2 MB limit.",
          },
        },
        { status: 413 },
      );
    }
    const input =
      text.trim().length === 0
        ? undefined
        : (JSON.parse(text) as unknown);
    const result = await service.publishDraft(setup, input, {
      expectedDraftEtag,
      expectedPublishedEtag,
    });

    try {
      revalidateTag("published-menu", "max");
      revalidatePath("/");
    } catch {
      result.warnings.push({
        code: "CACHE_REVALIDATION_PENDING",
        message:
          "The menu is live, but some cached pages may take a moment to refresh.",
      });
    }

    return Response.json(
      {
        published: true,
        revision: result.menu.revision,
        publishedAt: result.menu.publishedAt,
        publishedMenuFileId: setup.publishedMenuFileId,
        publishedMenuFolderId: setup.publishedMenuFolderId,
        publishedManifestFileId: setup.publishedManifestFileId,
        draftSynchronized: result.draftSynchronized,
        manifestSynchronized: result.manifestSynchronized,
        warnings: result.warnings,
        pendingAssetCleanupFileIds:
          result.pendingAssetCleanupFileIds,
        pendingTrashFileIds: result.pendingTrashFileIds,
        draftEtag: result.draftFile?.etag ?? null,
        publishedEtag: result.publishedFile.etag ?? null,
        manifestEtag: result.manifestFile?.etag ?? null,
      },
      {
        headers: {
          "cache-control": "no-store",
          ...(result.draftFile?.etag
            ? { "x-draft-etag": result.draftFile.etag }
            : {}),
          ...(result.publishedFile.etag
            ? { "x-published-etag": result.publishedFile.etag }
            : {}),
          ...(result.manifestFile?.etag
            ? { "x-manifest-etag": result.manifestFile.etag }
            : {}),
        },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
