import { ArrowLeft, LockKeyhole, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { auth, signIn, signOut } from "@/auth";
import { isAuthorizedAdminUser } from "@/lib/auth/admin";
import { safeInternalRedirect } from "@/lib/security/redirect";

const errorCopy: Record<string, { title: string; description: string }> = {
  AccessDenied: {
    title: "This account is not authorized",
    description:
      "Sign in with a Google account listed in ADMIN_GOOGLE_EMAILS, or ask the café owner to add your email.",
  },
  OAuthSignin: {
    title: "Google sign-in could not start",
    description:
      "Check the Google OAuth client configuration and try connecting again.",
  },
  OAuthCallbackError: {
    title: "Google sign-in was interrupted",
    description:
      "The authorization response could not be verified. Please try again.",
  },
  Configuration: {
    title: "Sign-in is not configured yet",
    description:
      "Add the required Auth.js and Google OAuth environment variables before connecting.",
  },
};

type LoginPageProps = {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [{ error, callbackUrl }, session] = await Promise.all([
    searchParams,
    auth(),
  ]);
  const message = error
    ? (errorCopy[error] ?? {
        title: "Sign-in was not completed",
        description: "Please try again or verify the Google OAuth configuration.",
      })
    : null;
  const configured = Boolean(
    process.env.AUTH_SECRET &&
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET,
  );
  const callbackPath = safeInternalRedirect(callbackUrl, "/admin");
  const alreadyAuthorized = isAuthorizedAdminUser(session?.user);
  const needsReconnect = Boolean(session?.user?.email) && !alreadyAuthorized;

  return (
    <main className="auth-shell">
      <div className="auth-orb auth-orb-one" aria-hidden="true" />
      <div className="auth-orb auth-orb-two" aria-hidden="true" />

      <Link className="auth-back" href="/">
        <ArrowLeft aria-hidden="true" size={17} />
        Back to the menu
      </Link>

      <section className="auth-card" aria-labelledby="sign-in-title">
        <div className="auth-brand-mark" aria-hidden="true">
          <Image
            src="/images/daily-dose-logo.png"
            alt=""
            width={58}
            height={58}
            loading="eager"
          />
        </div>
        <p className="auth-eyebrow">Daily Dose Cafe workspace</p>
        <h1 id="sign-in-title">
          {alreadyAuthorized
            ? "Welcome back"
            : needsReconnect
              ? "Reconnect your session"
              : "Manage your menu"}
        </h1>
        <p className="auth-lede">
          A private dashboard for your business profile, menu, images, and
          publishing workflow.
        </p>

        {message ? (
          <div className="auth-alert" role="alert">
            <LockKeyhole aria-hidden="true" size={20} />
            <div>
              <strong>{message.title}</strong>
              <p>{message.description}</p>
            </div>
          </div>
        ) : null}

        {!configured ? (
          <div className="auth-note">
            Local setup is waiting for Google credentials. The public menu is
            still available; follow the README when you are ready to connect
            Drive.
          </div>
        ) : null}

        {alreadyAuthorized ? (
          <Link className="auth-primary-button" href={callbackPath}>
            Open dashboard
          </Link>
        ) : needsReconnect ? (
          <form
            action={async () => {
              "use server";
              await signOut({
                redirectTo: `/login?callbackUrl=${encodeURIComponent(callbackPath)}`,
              });
            }}
          >
            <p className="auth-note">
              This session predates verified Google identity checks or uses a
              different account. Reconnect once to continue securely.
            </p>
            <button className="auth-primary-button" type="submit">
              Reconnect Google session
            </button>
          </form>
        ) : (
          <form
            action={async () => {
              "use server";
              await signIn("google", {
                redirectTo: callbackPath,
              });
            }}
          >
            <button
              className="auth-primary-button"
              disabled={!configured}
              type="submit"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path
                  d="M21.8 12.2c0-.7-.1-1.5-.2-2.2H12v4h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 3-4.4 3-7.5Z"
                  fill="#4285F4"
                />
                <path
                  d="M12 22c2.7 0 5-.9 6.8-2.3l-3.3-2.6c-.9.6-2.1 1-3.5 1a6 6 0 0 1-5.6-4.1H3v2.7A10 10 0 0 0 12 22Z"
                  fill="#34A853"
                />
                <path
                  d="M6.4 14a6 6 0 0 1 0-3.9V7.4H3a10 10 0 0 0 0 9.3L6.4 14Z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 6a5.4 5.4 0 0 1 3.8 1.5l2.9-2.8A9.7 9.7 0 0 0 3 7.4l3.4 2.7A6 6 0 0 1 12 6Z"
                  fill="#EA4335"
                />
              </svg>
              Continue with Google
            </button>
          </form>
        )}

        <div className="auth-security">
          <ShieldCheck aria-hidden="true" size={17} />
          <span>
            Access is restricted by server-side email allowlist. Your Drive
            credentials are never exposed to menu visitors.
          </span>
        </div>
      </section>
    </main>
  );
}
