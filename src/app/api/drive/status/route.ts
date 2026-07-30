import { getRequestDriveContext, privateApiErrorResponse } from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { service } = await getRequestDriveContext(request);
    const setup = await service.findSetup();
    const versions = setup
      ? await service.getSetupFileVersions(setup)
      : null;

    return Response.json(
      {
        connected: true,
        configured: Boolean(setup),
        publishedMenuFileId: setup?.publishedMenuFileId ?? null,
        publishedMenuZipFileId:
          setup?.publishedMenuZipFileId ?? null,
        draftEtag: versions?.draftFile.etag ?? null,
        publishedEtag: versions?.publishedZipFile.etag ?? null,
        publishedZipEtag: versions?.publishedZipFile.etag ?? null,
        publishedJsonEtag: versions?.publishedFile.etag ?? null,
        pendingAssetCleanupCount:
          setup?.pendingAssetCleanupFileIds.length ?? 0,
        pendingPublishedJsonSync:
          setup?.pendingPublishedJsonSync ?? false,
        environmentFileId:
          process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim() ?? null,
        environmentZipFileId:
          process.env.GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID?.trim() ??
          null,
        environmentMatches: Boolean(
          setup &&
            process.env.GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID?.trim() ===
              setup.publishedMenuZipFileId,
        ),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
