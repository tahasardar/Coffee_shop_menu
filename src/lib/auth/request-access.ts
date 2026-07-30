import { getToken, type JWT } from "next-auth/jwt";

import { auth, updateSession } from "@/auth";
import { isAllowedAdminEmail } from "@/lib/auth/admin";
import {
  hasUsableAccessToken,
  refreshGoogleAccessToken,
} from "@/lib/auth/refresh-token";
import {
  createSignedAuthTokenUpdate,
  type SignedAuthTokenUpdate,
} from "@/lib/auth/token-update";
import type { GoogleTokenProvider } from "@/lib/drive/types";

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

function assertAuthorizedGoogleToken(token: JWT): void {
  if (!token.email) {
    throw new AdminAccessError(
      "UNAUTHENTICATED",
      "Sign in with an authorized Google account.",
      401,
    );
  }

  if (
    token.googleEmailVerified !== true ||
    !isAllowedAdminEmail(String(token.email))
  ) {
    throw new AdminAccessError(
      "FORBIDDEN",
      "This verified Google account is not authorized to manage the menu.",
      403,
    );
  }
}

const pendingRefreshes = new Map<string, Promise<JWT>>();

type InternalSessionUpdate = Parameters<typeof updateSession>[0] & {
  internalAuthTokenUpdate: SignedAuthTokenUpdate;
};

async function refreshOnce(token: JWT): Promise<JWT> {
  const refreshKey = `${token.sub ?? token.email ?? ""}:${String(
    token.refreshToken ?? "",
  )}`;
  const existing = pendingRefreshes.get(refreshKey);
  if (existing) {
    return existing;
  }

  const pending = refreshGoogleAccessToken(token);
  pendingRefreshes.set(refreshKey, pending);

  try {
    return await pending;
  } finally {
    if (pendingRefreshes.get(refreshKey) === pending) {
      pendingRefreshes.delete(refreshKey);
    }
  }
}

async function persistRefreshedToken(
  currentToken: JWT,
  refreshedToken: JWT,
): Promise<void> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return;
  }

  const signedUpdate = await createSignedAuthTokenUpdate(
    currentToken,
    refreshedToken,
    secret,
  );
  if (!signedUpdate) {
    return;
  }

  try {
    await updateSession({
      internalAuthTokenUpdate: signedUpdate,
    } as InternalSessionUpdate);
  } catch {
    // The refreshed token is still valid for this request. A later request can
    // retry persistence rather than turning a successful Google refresh into a
    // misleading Drive failure.
  }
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

/**
 * Resolves the caller's Drive credentials as a provider rather than a bare
 * string.
 *
 * The stored expiry is only a hint: Google also rejects tokens that were
 * revoked, or that were reissued after a consent change, well before that
 * timestamp passes. The Drive adapter answers a 401 by asking for a token again
 * with `forceRefresh`, which lets a still-valid refresh token repair the session
 * mid-request instead of surfacing to the owner as "reconnect Drive".
 */
export async function requireGoogleDriveTokenProvider(
  request: Request,
): Promise<GoogleTokenProvider> {
  const initialToken = await readEncryptedAuthToken(request);

  if (!initialToken) {
    throw new AdminAccessError(
      "UNAUTHENTICATED",
      "Your secure session could not be read. Please sign in again.",
      401,
    );
  }

  assertAuthorizedGoogleToken(initialToken);

  let token = initialToken;

  async function refreshAndPersist(): Promise<string> {
    const currentToken = token;
    const refreshedToken = await refreshOnce(currentToken);

    if (!refreshedToken.accessToken || refreshedToken.authError) {
      throw new AdminAccessError(
        "DRIVE_RECONNECT_REQUIRED",
        "Google Drive access needs to be reconnected.",
        401,
      );
    }

    token = refreshedToken;
    await persistRefreshedToken(currentToken, refreshedToken);
    return String(refreshedToken.accessToken);
  }

  return {
    async getAccessToken({ forceRefresh = false } = {}) {
      if (!forceRefresh && hasUsableAccessToken(token)) {
        return String(token.accessToken);
      }
      return refreshAndPersist();
    },
  };
}

export async function requireGoogleDriveAccess(
  request: Request,
): Promise<string> {
  const tokenProvider = await requireGoogleDriveTokenProvider(request);
  return tokenProvider.getAccessToken();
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
