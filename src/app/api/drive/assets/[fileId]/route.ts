import { isDriveFileId } from "@/lib/drive/file-id";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_PRIVATE_IMAGE_BYTES = 15 * 1024 * 1024;

type PrivateAssetContext = {
  params: Promise<{ fileId: string }>;
};

export async function GET(request: Request, context: PrivateAssetContext) {
  try {
    const { fileId } = await context.params;
    if (!isDriveFileId(fileId)) {
      return Response.json(
        {
          error: {
            code: "INVALID_FILE_ID",
            message: "The image reference is invalid.",
          },
        },
        { status: 404 },
      );
    }

    const { adapter } = await getRequestDriveContext(request);
    const metadata = await adapter.getFile(fileId);
    if (
      metadata.appProperties.cafeDigitalMenu !== "v1" ||
      metadata.appProperties.role !== "image" ||
      !PRIVATE_IMAGE_TYPES.has(metadata.mimeType) ||
      (metadata.size != null && metadata.size > MAX_PRIVATE_IMAGE_BYTES)
    ) {
      return Response.json(
        {
          error: {
            code: "ASSET_NOT_MANAGED",
            message: "This file is not a managed menu image.",
          },
        },
        { status: 404 },
      );
    }

    const image = await adapter.downloadFile(fileId);
    if (
      !PRIVATE_IMAGE_TYPES.has(image.contentType.split(";")[0] ?? "") ||
      image.bytes.byteLength > MAX_PRIVATE_IMAGE_BYTES
    ) {
      return Response.json(
        {
          error: {
            code: "INVALID_IMAGE",
            message: "The Drive file is not a supported menu image.",
          },
        },
        { status: 415 },
      );
    }

    const responseBytes = new Uint8Array(image.bytes.byteLength);
    responseBytes.set(image.bytes);

    return new Response(responseBytes.buffer, {
      headers: {
        "content-type": image.contentType,
        "content-length": String(image.bytes.byteLength),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        ...(image.etag ? { etag: image.etag } : {}),
      },
    });
  } catch (error) {
    return privateApiErrorResponse(error);
  }
}
