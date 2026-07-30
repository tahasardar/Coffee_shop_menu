import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const existing = await service.findSetup();
    const setup = existing ?? (await service.setup());

    return Response.json(
      {
        created: !existing,
        publishedMenuFileId: setup.publishedMenuFileId,
        message: existing
          ? "The existing app-owned Drive folder is connected."
          : "The app-owned Drive folder and stable public menu file were created.",
        vercelEnvironmentVariable: {
          name: "GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID",
          value: setup.publishedMenuFileId,
        },
      },
      {
        status: existing ? 200 : 201,
        headers: { "cache-control": "no-store" },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}

