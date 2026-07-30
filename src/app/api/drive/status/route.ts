import { extractDriveFolderReference } from "@/lib/drive/file-id";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export async function GET(request: Request) {
  try {
    const { service } = await getRequestDriveContext(request);
    const setup = await service.findSetup();
    const versions = setup
      ? await service.getSetupFileVersions(setup)
      : null;
    const environmentFolderLink =
      process.env.DATA_DRIVE_LINK?.trim() || null;
    const environmentFolderId = environmentFolderLink
      ? (extractDriveFolderReference(environmentFolderLink)?.folderId ?? null)
      : null;

    return Response.json(
      {
        connected: true,
        configured: Boolean(setup),
        publishedMenuFileId: setup?.publishedMenuFileId ?? null,
        publishedMenuFolderId: setup?.publishedMenuFolderId ?? null,
        publishedMenuFolderUrl: setup
          ? driveFolderUrl(setup.publishedMenuFolderId)
          : null,
        publishedAssetsFolderId: setup?.publishedAssetsFolderId ?? null,
        publishedManifestFileId:
          setup?.publishedManifestFileId ?? null,
        draftEtag: versions?.draftFile.etag ?? null,
        publishedEtag: versions?.publishedFile.etag ?? null,
        manifestEtag: versions?.manifestFile.etag ?? null,
        pendingAssetCleanupCount:
          setup?.pendingAssetCleanupFileIds.length ?? 0,
        pendingTrashCount: setup?.pendingTrashFileIds.length ?? 0,
        pendingManifestSync: setup?.pendingManifestSync ?? false,
        environmentFolderLink,
        environmentFolderId,
        environmentMatches: Boolean(
          setup && environmentFolderId === setup.publishedMenuFolderId,
        ),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
