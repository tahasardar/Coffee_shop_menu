import { expect, test } from "@playwright/test";

test("an anonymous visitor to /admin is redirected to the sign-in page", async ({
  context,
  page,
}) => {
  await context.clearCookies();
  await page.goto("/admin");

  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Manage your menu" }),
  ).toBeVisible();
  await expect(page.getByText("Café workspace")).toBeVisible();
  await expect(page.locator(".admin-app")).toHaveCount(0);
});

const liveAuthState = process.env.E2E_DRIVE_AUTH_STORAGE_STATE;
const hasLiveDriveCredentials = Boolean(liveAuthState);

test.describe("authenticated Google Drive admin (explicit opt-in)", () => {
  test.skip(
    !hasLiveDriveCredentials,
    "Set E2E_DRIVE_AUTH_STORAGE_STATE to a genuine, short-lived Playwright storage state created through Google OAuth.",
  );
  test.use({ storageState: liveAuthState });

  test("opens settings and verifies the live Drive connection without mutating data", async ({
    page,
  }) => {
    await page.goto("/admin/settings");
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Google Drive & settings" }),
    ).toBeVisible();

    const response = await page.request.get("/api/drive/status");
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({ connected: true });
  });
});
