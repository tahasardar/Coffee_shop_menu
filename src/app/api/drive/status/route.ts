import { getRequestDriveContext, privateApiErrorResponse } from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { service } = await getRequestDriveContext(request);
    const setup = await service.findSetup();

    return Response.json(
      {
        connected: true,
        configured: Boolean(setup),
        publishedMenuFileId: setup?.publishedMenuFileId ?? null,
        environmentFileId:
          process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim() ?? null,
        environmentMatches: Boolean(
          setup &&
            process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim() ===
              setup.publishedMenuFileId,
        ),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}

