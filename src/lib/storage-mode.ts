export type MenuStorageMode = "drive" | "mock";

export function getMenuStorageMode(): MenuStorageMode {
  return process.env.MENU_STORAGE_MODE === "mock" ? "mock" : "drive";
}

/**
 * The auth bypass exists only for local UI development. NODE_ENV is set by
 * Next.js and cannot be overridden to "development" in a production build.
 */
export function isLocalMockStorage(): boolean {
  return process.env.NODE_ENV !== "production" && getMenuStorageMode() === "mock";
}

