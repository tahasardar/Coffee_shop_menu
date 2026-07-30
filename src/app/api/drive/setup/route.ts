import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const existing = await service.findSetup();
    const setup = existing ?? (await service.setup());
    const versions = await service.getSetupFileVersions(setup);
    const publishedMenuFolderUrl = driveFolderUrl(
      setup.publishedMenuFolderId,
    );

    return Response.json(
      {
        created: !existing,
        publishedMenuFileId: setup.publishedMenuFileId,
        publishedMenuFolderId: setup.publishedMenuFolderId,
        publishedMenuFolderUrl,
        publishedAssetsFolderId: setup.publishedAssetsFolderId,
        publishedManifestFileId: setup.publishedManifestFileId,
        draftEtag: versions.draftFile.etag,
        publishedEtag: versions.publishedFile.etag,
        manifestEtag: versions.manifestFile.etag,
        message: existing
          ? "The existing app-owned Drive folder is connected."
          : "The app-owned Drive folder and public menu folder were created.",
        vercelEnvironmentVariable: {
          name: "DATA_DRIVE_LINK",
          value: publishedMenuFolderUrl,
        },
      },
      {
        status: existing ? 200 : 201,
        headers: {
          "cache-control": "no-store",
          ...(versions.draftFile.etag
            ? { "x-draft-etag": versions.draftFile.etag }
            : {}),
          ...(versions.publishedFile.etag
            ? { "x-published-etag": versions.publishedFile.etag }
            : {}),
          ...(versions.manifestFile.etag
            ? { "x-manifest-etag": versions.manifestFile.etag }
            : {}),
        },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
