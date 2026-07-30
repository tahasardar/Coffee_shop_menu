import { revalidatePath, revalidateTag } from "next/cache";

import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
  requireDriveSetup,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const input =
      request.headers.get("content-length") === "0"
        ? undefined
        : ((await request.json()) as unknown);
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const result = await service.publishDraft(setup, input, {
      expectedDraftEtag:
        request.headers.get("x-draft-etag") ?? undefined,
      expectedPublishedEtag:
        request.headers.get("x-published-etag") ?? undefined,
    });

    revalidateTag("published-menu", "max");
    revalidatePath("/");

    return Response.json(
      {
        published: true,
        revision: result.menu.revision,
        publishedAt: result.menu.publishedAt,
        publishedMenuFileId: setup.publishedMenuFileId,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}

