/** Server-only repository: it reads environment configuration. */

import { DriveError } from "@/lib/drive/errors";
import { isDriveFileId } from "@/lib/drive/file-id";
import type {
  DriveAdapter,
  GoogleTokenProvider,
} from "@/lib/drive/types";
import { buildGoogleDriveMediaUrl } from "@/lib/security/urls";
import {
  GoogleDriveRestAdapter,
  StaticGoogleTokenProvider,
} from "@/lib/server/drive";

import { mockMenu } from "./mock-data";
import { publicMenuSchema } from "./schemas";
import type { PublicMenu } from "./types";

const MAX_PUBLIC_MENU_BYTES = 2 * 1024 * 1024;
const lastKnownMenus = new Map<string, PublicMenu>();

export interface PublicMenuRepositoryOptions {
  fileId?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  allowMockFallback?: boolean;
  revalidateSeconds?: number;
}

function canUseMockFallback(explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

/**
 * Reads the stable, publicly shared published-menu.json. OAuth credentials are
 * deliberately not involved in this customer-facing path.
 */
export async function getPublicMenu(
  options: PublicMenuRepositoryOptions = {},
): Promise<PublicMenu> {
  const fileId =
    options.fileId ??
    process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim();
  const apiKey =
    options.apiKey ?? process.env.GOOGLE_DRIVE_PUBLIC_API_KEY?.trim();
  const allowMock = canUseMockFallback(options.allowMockFallback);

  if (!fileId) {
    if (allowMock) return mockMenu;
    throw new DriveError("configuration", {
      message:
        "GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID is not configured.",
    });
  }
  if (!isDriveFileId(fileId)) {
    throw new DriveError("configuration", {
      message: "GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID is invalid.",
    });
  }
  if (!apiKey) {
    if (allowMock) return mockMenu;
    throw new DriveError("configuration", {
      message: "GOOGLE_DRIVE_PUBLIC_API_KEY is not configured.",
    });
  }

  const fetchImplementation = options.fetch ?? fetch;
  const requestInit: RequestInit & {
    next?: { revalidate: number; tags: string[] };
  } = {
    headers: { accept: "application/json" },
    next: {
      revalidate: Math.max(1, options.revalidateSeconds ?? 60),
      tags: ["published-menu"],
    },
  };

  try {
    const response = await fetchImplementation(
      buildGoogleDriveMediaUrl(fileId, apiKey),
      requestInit,
    );
    if (!response.ok) {
      throw new DriveError(
        response.status === 404 ? "not_found" : "invalid_response",
        { status: response.status, retryable: response.status >= 500 },
      );
    }

    const declaredSize = Number(response.headers.get("content-length"));
    if (
      Number.isFinite(declaredSize) &&
      declaredSize > MAX_PUBLIC_MENU_BYTES
    ) {
      throw new DriveError("invalid_response", {
        message: "The published menu file is too large.",
      });
    }

    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_PUBLIC_MENU_BYTES) {
      throw new DriveError("invalid_response", {
        message: "The published menu file is too large.",
      });
    }
    const menu = publicMenuSchema.parse(JSON.parse(text) as unknown);
    lastKnownMenus.set(fileId, menu);
    return menu;
  } catch (error) {
    const lastKnown = lastKnownMenus.get(fileId);
    if (lastKnown) return lastKnown;
    if (allowMock) return mockMenu;
    if (error instanceof DriveError) throw error;
    throw new DriveError("invalid_response", { cause: error });
  }
}

export function getDriveAdapter(
  accessTokenOrProvider: string | GoogleTokenProvider,
  options: Omit<
    ConstructorParameters<typeof GoogleDriveRestAdapter>[0],
    "tokenProvider"
  > = {},
): DriveAdapter {
  const tokenProvider =
    typeof accessTokenOrProvider === "string"
      ? new StaticGoogleTokenProvider(accessTokenOrProvider)
      : accessTokenOrProvider;
  return new GoogleDriveRestAdapter({ ...options, tokenProvider });
}

export function clearPublicMenuMemoryCache(): void {
  lastKnownMenus.clear();
}
