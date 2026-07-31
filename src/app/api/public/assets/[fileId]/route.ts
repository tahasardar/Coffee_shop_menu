import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  buildGoogleDriveResourceKeyHeader,
  isDriveFileId,
} from "@/lib/drive/file-id";
import {
  getPublicAssetResourceKey,
  getPublicMenu,
} from "@/lib/menu/repository";
import { getPublishedImageFileIds } from "@/lib/menu/sanitize";
import {
  buildGoogleDriveMediaUrl,
  buildGoogleDrivePublicDownloadUrl,
} from "@/lib/security/urls";
import {
  checkMemoryRateLimit,
  getClientKey,
} from "@/lib/security/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PUBLIC_IMAGE_BYTES = 15 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const placeholderPath = path.join(
  process.cwd(),
  "public",
  "images",
  "asset-placeholder.webp",
);

type AssetRouteContext = {
  params: Promise<{ fileId: string }>;
};

async function readBoundedImage(
  response: Response,
): Promise<ArrayBuffer | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    if (
      !/^\d+$/.test(contentLength) ||
      Number(contentLength) > MAX_PUBLIC_IMAGE_BYTES
    ) {
      await response.body?.cancel();
      return null;
    }
  }

  if (!response.body) {
    const bytes = await response.arrayBuffer();
    return bytes.byteLength <= MAX_PUBLIC_IMAGE_BYTES ? bytes : null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PUBLIC_IMAGE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const buffer = new ArrayBuffer(total);
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buffer;
}

async function placeholderResponse(
  status: 200 | 404 | 429 = 200,
  retryAfter?: number,
): Promise<Response> {
  const body = await readFile(placeholderPath);
  return new Response(body, {
    status,
    headers: {
      "content-type": "image/webp",
      "content-length": String(body.byteLength),
      "cache-control":
        status === 200
          ? "public, max-age=300, s-maxage=300"
          : "private, no-store",
      "x-content-type-options": "nosniff",
      "x-asset-placeholder": "true",
      ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
    },
  });
}

export async function GET(request: Request, context: AssetRouteContext) {
  const { fileId } = await context.params;

  if (!isDriveFileId(fileId)) {
    return placeholderResponse(404);
  }

  /*
    One image request per published photo, so a full page view of a real menu
    costs as many requests as it has items and categories. The previous default
    of 120 sat below the cost of a single view of a hundred-item menu, which
    turned the limiter into an outage: the first images loaded and the rest were
    served the placeholder. The floor now allows several full views per minute,
    which still stops the endpoint being farmed as a general Drive proxy.

    Behind a proxy the bucket is per client IP. Without a forwarding header —
    local development — every caller shares the "anonymous" key and therefore
    one bucket, which is the other half of why this tripped so easily.
  */
  const configuredLimit = Number(process.env.PUBLIC_ASSET_RATE_LIMIT);
  const requestLimit = Number.isFinite(configuredLimit)
    ? Math.max(20, Math.floor(configuredLimit))
    : 1_000;
  const rateLimit = checkMemoryRateLimit(
    `public-asset:${getClientKey(request)}`,
    {
      limit: requestLimit,
      windowMs: 60_000,
    },
  );
  if (!rateLimit.allowed) {
    return placeholderResponse(
      429,
      Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1_000)),
    );
  }

  let publishedIds: ReadonlySet<string>;
  try {
    publishedIds = getPublishedImageFileIds(await getPublicMenu());
  } catch {
    return placeholderResponse(404);
  }

  // This membership check is the critical boundary that prevents the endpoint
  // from becoming a general-purpose Google Drive proxy.
  if (!publishedIds.has(fileId)) {
    return placeholderResponse(404);
  }

  const apiKey = process.env.GOOGLE_DRIVE_PUBLIC_API_KEY?.trim();
  const resourceKeyHeader = buildGoogleDriveResourceKeyHeader([
    {
      fileId,
      resourceKey: getPublicAssetResourceKey(fileId),
    },
  ]);

  try {
    const upstream = await fetch(
      apiKey
        ? buildGoogleDriveMediaUrl(fileId, apiKey)
        : buildGoogleDrivePublicDownloadUrl(fileId),
      {
        headers: {
          accept: "image/avif,image/webp,image/png,image/jpeg",
          ...(request.headers.get("if-none-match")
            ? { "if-none-match": request.headers.get("if-none-match")! }
            : {}),
          ...(resourceKeyHeader
            ? { "x-goog-drive-resource-keys": resourceKeyHeader }
            : {}),
        },
        cache: "no-store",
        redirect: "error",
      },
    );

    if (upstream.status === 304) {
      return new Response(null, {
        status: 304,
        headers: {
          etag: upstream.headers.get("etag") ?? `"asset-${fileId}"`,
          "cache-control":
            "public, max-age=86400, s-maxage=31536000, immutable",
        },
      });
    }

    const contentType =
      upstream.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase() ?? "";
    if (!upstream.ok || !ALLOWED_IMAGE_TYPES.has(contentType)) {
      await upstream.body?.cancel();
      return placeholderResponse();
    }

    const bytes = await readBoundedImage(upstream);
    if (!bytes) {
      return placeholderResponse();
    }

    return new Response(bytes, {
      headers: {
        "content-type": contentType,
        "content-length": String(bytes.byteLength),
        etag: upstream.headers.get("etag") ?? `"asset-${fileId}"`,
        "cache-control":
          "public, max-age=86400, s-maxage=31536000, immutable",
        "x-content-type-options": "nosniff",
        "accept-ranges": "none",
        "x-ratelimit-remaining": String(rateLimit.remaining),
      },
    });
  } catch {
    return placeholderResponse();
  }
}
