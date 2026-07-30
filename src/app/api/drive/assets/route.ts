import {
  imagePurposeSchema,
  processMenuImage,
  ImageProcessingError,
} from "@/lib/images/process";
import { assertSameOriginMutation } from "@/lib/security/request";
import {
  getRequestDriveContext,
  privateApiErrorResponse,
  requireDriveSetup,
} from "@/lib/server/api/drive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MULTIPART_BYTES = 4_250_000;

const kindMap = {
  logo: "logo",
  cover: "cover",
  category: "categories",
  item: "items",
} as const;

export async function POST(request: Request) {
  try {
    assertSameOriginMutation(request);
    const { service } = await getRequestDriveContext(request);
    const setup = await requireDriveSetup(service);
    const declaredSize = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(declaredSize) &&
      declaredSize > MAX_MULTIPART_BYTES
    ) {
      return Response.json(
        {
          error: {
            code: "IMAGE_TOO_LARGE",
            message:
              "Compress the image below 4 MB before uploading.",
          },
        },
        { status: 413 },
      );
    }

    const form = await request.formData();
    const file = form.get("file");
    const purposeResult = imagePurposeSchema.safeParse(form.get("kind"));

    if (!(file instanceof File) || !purposeResult.success) {
      return Response.json(
        {
          error: {
            code: "INVALID_UPLOAD",
            message: "Choose an image and its menu placement.",
          },
        },
        { status: 400 },
      );
    }

    let crop:
      | { left: number; top: number; width: number; height: number }
      | undefined;
    const cropValue = form.get("crop");
    if (typeof cropValue === "string" && cropValue.trim()) {
      crop = JSON.parse(cropValue) as typeof crop;
    }

    const processed = await processMenuImage({
      input: Buffer.from(await file.arrayBuffer()),
      purpose: purposeResult.data,
      crop,
    });
    const uploaded = await service.uploadImage(setup, {
      kind: kindMap[purposeResult.data],
      name: file.name,
      mimeType: processed.contentType,
      bytes: processed.bytes,
    });

    return Response.json(
      {
        fileId: uploaded.id,
        url: `/api/drive/assets/${encodeURIComponent(uploaded.id)}`,
        width: processed.width,
        height: processed.height,
        contentType: processed.contentType,
      },
      {
        status: 201,
        headers: { "cache-control": "no-store" },
      },
    );
  } catch (error) {
    if (error instanceof ImageProcessingError) {
      return Response.json(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.status },
      );
    }
    return privateApiErrorResponse(error);
  }
}
