import "server-only";

import sharp from "sharp";
import { z } from "zod";

export const imagePurposeSchema = z.enum([
  "logo",
  "cover",
  "category",
  "item",
]);

export type ImagePurpose = z.infer<typeof imagePurposeSchema>;

export const cropRegionSchema = z.object({
  left: z.number().int().nonnegative(),
  top: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type CropRegion = z.infer<typeof cropRegionSchema>;

// Leaves room for multipart metadata under Vercel's 4.5 MB request limit.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_INPUT_PIXELS = 50_000_000;

const outputSizes: Record<
  ImagePurpose,
  { width: number; height: number; fit: "cover" | "inside" }
> = {
  logo: { width: 800, height: 800, fit: "inside" },
  cover: { width: 2_400, height: 1_350, fit: "cover" },
  category: { width: 1_200, height: 900, fit: "cover" },
  item: { width: 1_600, height: 1_600, fit: "cover" },
};

export class ImageProcessingError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "IMAGE_TOO_LARGE"
      | "UNSUPPORTED_IMAGE"
      | "INVALID_IMAGE"
      | "INVALID_CROP",
    public readonly status = 400,
  ) {
    super(message);
    this.name = "ImageProcessingError";
  }
}

function detectMimeType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export type ProcessedImage = {
  bytes: Buffer;
  contentType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
  originalContentType: "image/jpeg" | "image/png" | "image/webp";
};

export async function processMenuImage({
  input,
  purpose,
  crop,
}: {
  input: Buffer;
  purpose: ImagePurpose;
  crop?: CropRegion;
}): Promise<ProcessedImage> {
  if (input.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImageProcessingError(
      "The compressed image is larger than the 4 MB upload limit.",
      "IMAGE_TOO_LARGE",
      413,
    );
  }

  const originalContentType = detectMimeType(input);
  if (!originalContentType) {
    throw new ImageProcessingError(
      "Upload a valid JPEG, PNG, or WebP image.",
      "UNSUPPORTED_IMAGE",
    );
  }

  let pipeline = sharp(input, {
    failOn: "error",
    limitInputPixels: MAX_INPUT_PIXELS,
  }).rotate();

  let metadata;
  try {
    metadata = await pipeline.metadata();
  } catch {
    throw new ImageProcessingError(
      "The uploaded image is damaged or cannot be decoded.",
      "INVALID_IMAGE",
    );
  }

  if (!metadata.width || !metadata.height) {
    throw new ImageProcessingError(
      "The uploaded image does not have valid dimensions.",
      "INVALID_IMAGE",
    );
  }

  if (crop) {
    const validated = cropRegionSchema.safeParse(crop);
    if (
      !validated.success ||
      crop.left + crop.width > metadata.width ||
      crop.top + crop.height > metadata.height
    ) {
      throw new ImageProcessingError(
        "The selected crop is outside the image.",
        "INVALID_CROP",
      );
    }
    pipeline = pipeline.extract(crop);
  }

  const target = outputSizes[purpose];
  const output = await pipeline
    .resize({
      width: target.width,
      height: target.height,
      fit: target.fit,
      position: "centre",
      withoutEnlargement: target.fit === "inside",
    })
    .webp({ quality: 84, effort: 5, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });

  return {
    bytes: output.data,
    contentType: "image/webp",
    extension: "webp",
    width: output.info.width,
    height: output.info.height,
    originalContentType,
  };
}
