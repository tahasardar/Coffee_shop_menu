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
    const versions = await service.getSetupFileVersions(setup);

    return Response.json(
      {
        created: !existing,
        publishedMenuFileId: setup.publishedMenuFileId,
        publishedMenuZipFileId: setup.publishedMenuZipFileId,
        draftEtag: versions.draftFile.etag,
        publishedEtag: versions.publishedZipFile.etag,
        publishedZipEtag: versions.publishedZipFile.etag,
        publishedJsonEtag: versions.publishedFile.etag,
        message: existing
          ? "The existing app-owned Drive folder is connected."
          : "The app-owned Drive folder and stable public menu file were created.",
        vercelEnvironmentVariable: {
          name: "GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID",
          value: setup.publishedMenuZipFileId,
        },
        compatibilityEnvironmentVariable: {
          name: "GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID",
          value: setup.publishedMenuFileId,
        },
      },
      {
        status: existing ? 200 : 201,
        headers: {
          "cache-control": "no-store",
          "x-draft-etag": versions.draftFile.etag!,
          "x-published-etag": versions.publishedZipFile.etag!,
          "x-published-zip-etag": versions.publishedZipFile.etag!,
          "x-published-json-etag": versions.publishedFile.etag!,
        },
      },
    );
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
