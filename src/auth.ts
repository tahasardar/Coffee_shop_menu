import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import { isAllowedAdminEmail } from "@/lib/auth/admin";
import {
  hasUsableAccessToken,
  refreshGoogleAccessToken,
} from "@/lib/auth/refresh-token";
import { isLocalMockStorage } from "@/lib/storage-mode";

const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

export const {
  handlers,
  auth,
  signIn,
  signOut,
  unstable_update: updateSession,
} = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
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
    async signIn({ user, profile }) {
      return isAllowedAdminEmail(profile?.email ?? user.email);
    },
    async jwt({ token, account, profile }) {
      if (account) {
        return {
          ...token,
          accessToken: account.access_token,
          accessTokenExpiresAt: account.expires_at
            ? account.expires_at * 1_000
            : Date.now() + 3_600_000,
          refreshToken: account.refresh_token ?? token.refreshToken,
          email: profile?.email ?? token.email,
          authError: undefined,
        };
      }

      if (hasUsableAccessToken(token)) {
        return token;
      }

      return refreshGoogleAccessToken(token);
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.isAdmin = isAllowedAdminEmail(session.user.email);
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
