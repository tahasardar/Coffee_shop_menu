"use server";

import { signIn } from "@/auth";

/**
 * Starts a fresh Google consent flow so Drive hands back a new access and
 * refresh token pair.
 *
 * A plain GET to /api/auth/signin/google is not an Auth.js v5 entry point — it
 * answers with a redirect to the error page — so the reconnect control has to
 * go through this action rather than navigating the browser itself.
 */
export async function reconnectGoogleDrive(): Promise<void> {
  await signIn("google", { redirectTo: "/admin/settings" });
}
