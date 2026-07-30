import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.removeItem("cafe-menu-locale");
  });
});

test("serves the same validated public payload through the JSON endpoint", async ({
  request,
}) => {
  const response = await request.get("/api/public/menu");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(response.headers()["cache-control"]).toContain("s-maxage=60");
  const menu = (await response.json()) as {
    schemaVersion: number;
    revision: number;
    business: { name: Record<string, string> };
  };
  expect(menu.schemaVersion).toBe(1);
  expect(menu.revision).toBeGreaterThan(0);
  expect(menu.business.name.en).toBe("Daily Dose Cafe");
});

test("renders the public menu at the configured desktop and mobile viewport", async ({
  page,
}, testInfo) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/Digital Menu/);
  await expect(page.locator(".public-menu")).toHaveAttribute("dir", "ltr");
  await expect(
    page.getByRole("heading", { level: 1, name: "Daily Dose Cafe" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Your daily coffee, fresh pastry, and a welcoming pause in Duhok.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("searchbox", { name: "Search the menu" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Menu categories" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coffee", exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Cold Drinks", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bakery & Sweets", exact: true }),
  ).toBeVisible();

  const viewport = page.viewportSize();
  expect(viewport, `${testInfo.project.name} must define a viewport`).not.toBeNull();
  if (testInfo.project.name === "mobile-chrome") {
    expect(viewport!.width).toBeLessThanOrEqual(500);
  } else {
    expect(viewport!.width).toBeGreaterThanOrEqual(1_000);
  }

  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

test("search filters items, categories, and exposes a recoverable empty state", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Search the menu" });

  await search.fill("pistachio");
  await expect(
    page.getByRole("button", {
      name: "View details for Pistachio Croissant",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Bakery & Sweets", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Cold Drinks", exact: true }),
  ).toHaveCount(0);

  await search.fill("not-on-this-menu");
  const emptyState = page.getByRole("status").filter({
    has: page.getByRole("heading", {
      name: "Nothing matched that search",
    }),
  });
  await expect(emptyState).toBeVisible();
  await expect(
    emptyState.getByText("Try another name, ingredient, or category."),
  ).toBeVisible();

  await emptyState.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(
    page.getByRole("heading", { name: "Coffee", exact: true }),
  ).toBeVisible();
});

test("sold-out items remain view-only and clearly communicate availability", async ({
  page,
}) => {
  await page.goto("/");

  const soldOutItem = page.getByRole("button", {
    name: "View details for Cardamom Tiramisu — Sold out",
  });
  await expect(soldOutItem).toBeVisible();
  await expect(soldOutItem.locator("..")).toHaveClass(/is-sold-out/);
  await expect(soldOutItem.getByText("Sold out", { exact: true })).toBeVisible();

  await soldOutItem.click();
  const dialog = page.getByRole("dialog", {
    name: "Item details: Cardamom Tiramisu",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Temporarily unavailable")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /order|buy|cart/i })).toHaveCount(
    0,
  );
});

test("item details dialog presents options and closes with the keyboard", async ({
  page,
}) => {
  await page.goto("/");

  await page
    .getByRole("button", { name: "View details for Silk Cappuccino" })
    .first()
    .click();

  const dialog = page.getByRole("dialog", {
    name: "Item details: Silk Cappuccino",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", { level: 2, name: "Silk Cappuccino" }),
  ).toBeVisible();
  await expect(
    dialog.getByText(
      "A balanced house espresso, textured milk, and a dusting of cocoa.",
    ),
  ).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Sizes & options" })).toBeVisible();
  await expect(dialog.getByText("Large")).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Available extras" })).toBeVisible();
  await expect(dialog.getByText(/Extra espresso/)).toBeVisible();

  const closeButton = dialog.getByRole("button", { name: "Close details" });
  await closeButton.focus();
  await expect(closeButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("switches to Arabic RTL and has no automatically detectable accessibility violations", async ({
  page,
}) => {
  await page.goto("/");

  await page.getByRole("combobox", { name: "Language" }).selectOption("ar");
  const menu = page.locator(".public-menu");
  await expect(menu).toHaveAttribute("dir", "rtl");
  await expect(menu).toHaveAttribute("lang", "ar");
  await expect(
    page.getByRole("heading", { level: 1, name: "مقهى ديلي دوز" }),
  ).toBeVisible();
  await expect(
    page.getByRole("searchbox", { name: "البحث في القائمة" }),
  ).toBeVisible();

  const results = await new AxeBuilder({ page }).include(".public-menu").analyze();
  expect(results.violations).toEqual([]);
});
