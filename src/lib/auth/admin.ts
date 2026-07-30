const normalizeEmail = (value: string) => value.trim().toLowerCase();

export function getAllowedAdminEmails(): ReadonlySet<string> {
  return new Set(
    (process.env.ADMIN_GOOGLE_EMAILS ?? "")
      .split(",")
      .map(normalizeEmail)
      .filter(Boolean),
  );
}

export function isAllowedAdminEmail(email?: string | null): boolean {
  if (!email) {
    return false;
  }

  return getAllowedAdminEmails().has(normalizeEmail(email));
}

export function isAuthorizedAdminUser(
  user?: { email?: string | null; isAdmin?: boolean } | null,
): boolean {
  return (
    user?.isAdmin === true &&
    isAllowedAdminEmail(user.email)
  );
}

type GoogleIdentityClaims = {
  email?: unknown;
  email_verified?: unknown;
};

export function getVerifiedGoogleEmail(
  profile?: GoogleIdentityClaims | null,
): string | null {
  if (
    profile?.email_verified !== true ||
    typeof profile.email !== "string" ||
    !profile.email.trim()
  ) {
    return null;
  }

  return profile.email;
}

export function isAllowedVerifiedGoogleProfile(
  profile?: GoogleIdentityClaims | null,
): boolean {
  return isAllowedAdminEmail(getVerifiedGoogleEmail(profile));
}
