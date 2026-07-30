import "server-only";

import { DriveError } from "@/lib/drive/errors";
import { MockDriveAdapter } from "@/lib/drive/mock-adapter";
import type { MenuDriveSetup } from "@/lib/drive/menu-storage";
import {
  adminAccessErrorResponse,
  requireGoogleDriveTokenProvider,
} from "@/lib/auth/request-access";
import {
  requestSecurityErrorResponse,
} from "@/lib/security/request";
import { getDriveAdapter } from "@/lib/menu/repository";
import { MenuDriveService } from "@/lib/server/drive";
import { isLocalMockStorage } from "@/lib/storage-mode";

const localMockAdapter = new MockDriveAdapter();

export async function getRequestDriveContext(request: Request) {
  if (isLocalMockStorage()) {
    const service = new MenuDriveService(localMockAdapter);
    return { adapter: localMockAdapter, service };
  }

  const tokenProvider = await requireGoogleDriveTokenProvider(request);
  const adapter = getDriveAdapter(tokenProvider);
  const service = new MenuDriveService(adapter);
  return { adapter, service };
}

export async function requireDriveSetup(
  service: MenuDriveService,
): Promise<MenuDriveSetup> {
  const setup = await service.findSetup();
  if (!setup) {
    throw new DriveError("configuration", {
      message:
        "Google Drive setup is incomplete. Create the app folder from Settings first.",
    });
  }
  return setup;
}

const driveStatus: Record<DriveError["code"], number> = {
  configuration: 409,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  precondition_required: 428,
  rate_limited: 429,
  quota_exceeded: 507,
  invalid_response: 502,
  network: 503,
  unsupported_media: 415,
  file_too_large: 413,
};

export function privateApiErrorResponse(error: unknown): Response {
  const access = adminAccessErrorResponse(error);
  if (access) return access;

  const security = requestSecurityErrorResponse(error);
  if (security) return security;

  if (error instanceof DriveError) {
    const status = driveStatus[error.code];
    return Response.json(
      {
        error: {
          code: error.code.toUpperCase(),
          message: error.message,
          retryable: error.retryable,
        },
      },
      {
        status,
        headers:
          status === 429
            ? { "retry-after": "30" }
            : { "cache-control": "no-store" },
      },
    );
  }

  if (
    error &&
    typeof error === "object" &&
    "issues" in error &&
    Array.isArray(error.issues)
  ) {
    return Response.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          message: "Some menu fields need attention.",
          issues: error.issues.map(
            (issue: { path?: PropertyKey[]; message?: string }) => ({
              path: (issue.path ?? []).map(String).join("."),
              message: issue.message ?? "Invalid value.",
            }),
          ),
        },
      },
      { status: 422 },
    );
  }

  return Response.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "The request could not be completed.",
      },
    },
    { status: 500, headers: { "cache-control": "no-store" } },
  );
}
