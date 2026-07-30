import { getToken, type JWT } from "next-auth/jwt";

import { auth } from "@/auth";
import { isAllowedAdminEmail } from "@/lib/auth/admin";
import {
  hasUsableAccessToken,
  refreshGoogleAccessToken,
} from "@/lib/auth/refresh-token";

export type AdminAccessErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "DRIVE_RECONNECT_REQUIRED"
  | "AUTH_NOT_CONFIGURED";

export class AdminAccessError extends Error {
  constructor(
    public readonly code: AdminAccessErrorCode,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AdminAccessError";
  }
}

const sessionCookieName = () =>
  process.env.NODE_ENV === "production"
    ? "__Secure-cafe-menu.session-token"
    : "cafe-menu.session-token";

async function readEncryptedAuthToken(request: Request): Promise<JWT | null> {
  if (!process.env.AUTH_SECRET) {
    throw new AdminAccessError(
      "AUTH_NOT_CONFIGURED",
      "Authentication has not been configured.",
      503,
    );
  }

  return getToken({
    req: request,
    secret: process.env.AUTH_SECRET,
    cookieName: sessionCookieName(),
    secureCookie: process.env.NODE_ENV === "production",
  });
}

export async function requireAdminSession() {
  const session = await auth();

  if (!session?.user?.email) {
    throw new AdminAccessError(
      "UNAUTHENTICATED",
      "Sign in with an authorized Google account.",
      401,
    );
  }

  if (
    !session.user.isAdmin ||
    !isAllowedAdminEmail(session.user.email)
  ) {
    throw new AdminAccessError(
      "FORBIDDEN",
      "This Google account is not authorized to manage the menu.",
      403,
    );
  }

  return session;
}

export async function requireGoogleDriveAccess(
  request: Request,
): Promise<string> {
  await requireAdminSession();
  let token = await readEncryptedAuthToken(request);

  if (!token) {
    throw new AdminAccessError(
      "UNAUTHENTICATED",
      "Your secure session could not be read. Please sign in again.",
      401,
    );
  }

  if (!hasUsableAccessToken(token)) {
    token = await refreshGoogleAccessToken(token);
  }

  if (!token.accessToken || token.authError) {
    throw new AdminAccessError(
      "DRIVE_RECONNECT_REQUIRED",
      "Google Drive access needs to be reconnected.",
      401,
    );
  }

  return String(token.accessToken);
}

export function adminAccessErrorResponse(error: unknown): Response | null {
  if (!(error instanceof AdminAccessError)) {
    return null;
  }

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

