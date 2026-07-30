import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import {
  getVerifiedGoogleEmail,
  isAllowedAdminEmail,
  isAllowedVerifiedGoogleProfile,
} from "@/lib/auth/admin";
import {
  applySignedAuthTokenUpdate,
  type SignedAuthTokenUpdate,
} from "@/lib/auth/token-update";
import { isLocalMockStorage } from "@/lib/storage-mode";

const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

const authSecret =
  process.env.AUTH_SECRET ??
  (isLocalMockStorage()
    ? "local-mock-session-secret-not-for-production"
    : undefined);

export const {
  handlers,
  auth,
  signIn,
  signOut,
  unstable_update: updateSession,
} = NextAuth({
  trustHost: true,
  // Auth.js still initializes in local mock mode even though OAuth is bypassed.
  // A deterministic development-only secret avoids noisy MissingSecret errors;
  // Drive mode and every production build still require AUTH_SECRET.
  secret: authSecret,
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
  },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "google-client-id-not-configured",
      clientSecret:
        process.env.GOOGLE_CLIENT_SECRET ?? "google-client-secret-not-configured",
      authorization: {
        params: {
          access_type: "offline",
          include_granted_scopes: "true",
          prompt: "consent",
          scope: GOOGLE_SCOPES,
        },
      },
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async signIn({ profile }) {
      return isAllowedVerifiedGoogleProfile(profile);
    },
    async jwt({ token, account, profile, trigger, session }) {
      if (account) {
        const verifiedEmail = getVerifiedGoogleEmail(profile);
        return {
          ...token,
          accessToken: account.access_token,
          accessTokenExpiresAt: account.expires_at
            ? account.expires_at * 1_000
            : Date.now() + 3_600_000,
          refreshToken: account.refresh_token ?? token.refreshToken,
          email: verifiedEmail ?? token.email,
          googleEmailVerified: Boolean(verifiedEmail),
          authError: undefined,
        };
      }

      if (trigger === "update" && session) {
        const updatedToken = await applySignedAuthTokenUpdate(
          token,
          (session as { internalAuthTokenUpdate?: SignedAuthTokenUpdate })
            .internalAuthTokenUpdate,
          authSecret,
        );
        if (updatedToken) {
          return updatedToken;
        }
      }

      // Session reads are intentionally side-effect free. Drive API requests
      // refresh once and persist the result through the signed update above.
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.isAdmin =
          token.googleEmailVerified === true &&
          isAllowedAdminEmail(session.user.email);
      }
      session.authError = token.authError;

      // Google credentials deliberately remain only in the encrypted HTTP-only JWT.
      return session;
    },
    authorized({ auth: session, request }) {
      if (!request.nextUrl.pathname.startsWith("/admin")) {
        return true;
      }

      if (isLocalMockStorage()) {
        return true;
      }

      return Boolean(
        session?.user?.email &&
          session.user.isAdmin &&
          isAllowedAdminEmail(session.user.email),
      );
    },
  },
  events: {
    async signOut() {
      // No token or private file data is logged.
    },
  },
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-cafe-menu.session-token"
          : "cafe-menu.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
});
