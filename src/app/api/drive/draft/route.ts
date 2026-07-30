import { assertSameOriginMutation } from "@/lib/security/request";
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
    const draft = await service.loadDraft(setup.draftMenuFileId);
    return Response.json(draft, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOriginMutation(request);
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
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const file = await service.saveDraft(setup.draftMenuFileId, input, {
      expectedEtag: request.headers.get("if-match") ?? undefined,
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
          ...(file.etag ? { etag: file.etag } : {}),
        },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}

