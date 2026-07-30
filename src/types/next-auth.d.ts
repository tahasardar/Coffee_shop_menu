import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      isAdmin: boolean;
    };
    authError?:
      | "MissingRefreshToken"
      | "MissingGoogleConfiguration"
      | "GoogleAccessRevoked"
      | "TokenRefreshFailed";
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    accessTokenExpiresAt?: number;
    refreshToken?: string;
    googleEmailVerified?: boolean;
    authError?:
      | "MissingRefreshToken"
      | "MissingGoogleConfiguration"
      | "GoogleAccessRevoked"
      | "TokenRefreshFailed";
  }
}
