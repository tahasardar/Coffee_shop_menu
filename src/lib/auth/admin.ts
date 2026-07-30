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

