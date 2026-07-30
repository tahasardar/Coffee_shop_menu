"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MenuDraft, PublicMenu } from "@/lib/menu/types";
import { mockDraftMenu } from "@/lib/menu/mock-data";
import { draftMenuSchema, publicMenuSchema } from "@/lib/menu/schemas";
import { sanitizeForPublish } from "@/lib/menu/sanitize";

export type SaveState = "saved" | "unsaved" | "saving" | "error";
export type DriveStatus = "connected" | "checking" | "disconnected";

export type PublishIssue = {
  path: string;
  message: string;
};

type PublishResult =
  | { ok: true; revision: number; publishedAt: string }
  | { ok: false; issues: PublishIssue[]; message: string };

type DriveSetupResult =
  | { ok: true; publishedFileId: string }
  | { ok: false; message: string };

type AdminEditorContextValue = {
  draft: MenuDraft;
  updateDraft: (
    update: MenuDraft | ((current: MenuDraft) => MenuDraft),
  ) => void;
  resetDraft: () => void;
  saveState: SaveState;
  lastSavedAt: Date | null;
  retrySave: () => void;
  driveStatus: DriveStatus;
  setDriveStatus: (status: DriveStatus) => void;
  driveConfigured: boolean;
  refreshDriveStatus: () => Promise<void>;
  setupDrive: () => Promise<DriveSetupResult>;
  hasUnpublishedChanges: boolean;
  publishedRevision: number;
  lastPublishedAt: Date | null;
  publishedFileId: string | null;
  publishing: boolean;
  validateForPublish: () => PublishIssue[];
  publishDraft: () => Promise<PublishResult>;
};

const AdminEditorContext = createContext<AdminEditorContextValue | null>(null);

const DRAFT_STORAGE_KEY = "menu-studio:draft:v1";
const META_STORAGE_KEY = "menu-studio:publish-meta:v1";
const DRIVE_STORAGE_KEY = "menu-studio:drive-state:v1";
const STORAGE_MODE_KEY = "menu-studio:storage-mode:v1";

type DriveStatusResponse = {
  connected?: boolean;
  configured?: boolean;
  publishedMenuFileId?: string | null;
  environmentFileId?: string | null;
};

function cloneDraft(value: MenuDraft): MenuDraft {
  return structuredClone(value);
}

function issuesFromUnknown(error: unknown): PublishIssue[] {
  if (
    error &&
    typeof error === "object" &&
    "issues" in error &&
    Array.isArray((error as { issues: unknown[] }).issues)
  ) {
    return (error as { issues: Array<{ path?: PropertyKey[]; message?: string }> })
      .issues.map((issue) => ({
        path: issue.path?.map(String).join(".") || "menu",
        message: issue.message || "This value is invalid.",
      }));
  }
  return [{ path: "menu", message: "The menu could not be validated." }];
}

async function saveDraftRemotely(draft: MenuDraft) {
  const response = await fetch("/api/drive/draft", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(draft),
  });

  if (response.status === 404 || response.status === 405) {
    throw new Error("The Google Drive draft route is unavailable.");
  }
  if (!response.ok) {
    const detail = await response
      .json()
      .then(
        (body: { error?: { message?: string } }) => body.error?.message,
      )
      .catch(() => null);
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Google Drive authorization is required."
        : detail || "Google Drive could not save the draft.",
    );
  }
}

export function AdminEditorProvider({
  children,
  publishedFileId: initialPublishedFileId = null,
}: {
  children: ReactNode;
  publishedFileId?: string | null;
}) {
  const [draft, setDraft] = useState<MenuDraft>(() => cloneDraft(mockDraftMenu));
  const [hydrated, setHydrated] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [driveStatus, setDriveStatusState] =
    useState<DriveStatus>("checking");
  const [driveConfigured, setDriveConfigured] = useState(false);
  const [publishedFileId, setPublishedFileId] = useState<string | null>(
    initialPublishedFileId,
  );
  const [publishedRevision, setPublishedRevision] = useState(0);
  const [lastPublishedAt, setLastPublishedAt] = useState<Date | null>(null);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const changeVersion = useRef(0);
  const storageMode = useRef<"local" | "drive">("local");

  useEffect(() => {
    function applyDraft(nextDraft: MenuDraft) {
      setDraft(nextDraft);
      setPublishedRevision(nextDraft.revision);
      setLastPublishedAt(
        nextDraft.publishedAt ? new Date(nextDraft.publishedAt) : null,
      );
      setHasUnpublishedChanges(
        !nextDraft.publishedAt ||
          nextDraft.updatedAt !== nextDraft.publishedAt,
      );
    }

    function hydrateLocalDraft() {
      storageMode.current = "local";
      window.localStorage.setItem(STORAGE_MODE_KEY, "local");
      const storedDraft = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (storedDraft) {
        const result = draftMenuSchema.safeParse(JSON.parse(storedDraft));
        if (result.success) applyDraft(result.data);
      }

      const storedMeta = window.localStorage.getItem(META_STORAGE_KEY);
      if (storedMeta) {
        const meta = JSON.parse(storedMeta) as {
          revision?: number;
          publishedAt?: string;
        };
        setPublishedRevision(meta.revision ?? 0);
        setLastPublishedAt(
          meta.publishedAt ? new Date(meta.publishedAt) : null,
        );
      }
    }

    async function hydrateWorkspace() {
      const previousMode = window.localStorage.getItem(STORAGE_MODE_KEY);
      try {
        const statusResponse = await fetch("/api/drive/status", {
          cache: "no-store",
        });

        if (statusResponse.ok) {
          const status = (await statusResponse.json()) as DriveStatusResponse;
          setDriveStatusState(
            status.connected === false ? "disconnected" : "connected",
          );
          setDriveConfigured(Boolean(status.configured));
          setPublishedFileId(
            status.publishedMenuFileId ??
              status.environmentFileId ??
              initialPublishedFileId,
          );

          if (status.connected !== false && status.configured) {
            const draftResponse = await fetch("/api/drive/draft", {
              cache: "no-store",
            });
            if (!draftResponse.ok) {
              throw new Error("The private Drive draft could not be loaded.");
            }
            const result = draftMenuSchema.safeParse(
              (await draftResponse.json()) as unknown,
            );
            if (!result.success) {
              throw new Error("The private Drive draft is invalid.");
            }
            let nextDraft = result.data;
            const pendingLocal = window.localStorage.getItem(DRAFT_STORAGE_KEY);
            if (previousMode !== "drive" && pendingLocal) {
              const localResult = draftMenuSchema.safeParse(
                JSON.parse(pendingLocal),
              );
              if (
                localResult.success &&
                new Date(localResult.data.updatedAt).getTime() >
                  new Date(nextDraft.updatedAt).getTime()
              ) {
                await saveDraftRemotely(localResult.data);
                nextDraft = localResult.data;
              }
            }
            storageMode.current = "drive";
            window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
            window.localStorage.removeItem(DRAFT_STORAGE_KEY);
            applyDraft(nextDraft);
          } else {
            hydrateLocalDraft();
          }
        } else if (
          statusResponse.status === 404 ||
          statusResponse.status === 405
        ) {
          // Local preview deployments can operate with browser persistence.
          setDriveStatusState("connected");
          hydrateLocalDraft();
        } else {
          setDriveStatusState("disconnected");
          if (previousMode !== "drive") hydrateLocalDraft();
        }
      } catch {
        setDriveStatusState("disconnected");
        if (previousMode !== "drive") {
          try {
            hydrateLocalDraft();
          } catch {
            setDraft(cloneDraft(mockDraftMenu));
          }
        }
      } finally {
        setHydrated(true);
      }
    }

    void hydrateWorkspace();
  }, [initialPublishedFileId]);

  const persistDraft = useCallback(
    async (snapshot: MenuDraft, version: number) => {
      setSaveState("saving");
      try {
        if (storageMode.current === "drive") {
          await saveDraftRemotely(snapshot);
          window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        } else {
          window.localStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify(snapshot),
          );
        }
        if (version === changeVersion.current) {
          setSaveState("saved");
          setLastSavedAt(new Date());
        }
      } catch (error) {
        if (version === changeVersion.current) setSaveState("error");
        if (
          error instanceof Error &&
          error.message.includes("authorization")
        ) {
          setDriveStatusState("disconnected");
          window.localStorage.setItem(DRIVE_STORAGE_KEY, "disconnected");
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!hydrated || saveState !== "unsaved") return;
    const version = changeVersion.current;
    const timeout = window.setTimeout(() => {
      void persistDraft(draft, version);
    }, 850);
    return () => window.clearTimeout(timeout);
  }, [draft, hydrated, persistDraft, saveState]);

  useEffect(() => {
    const warnOnExit = (event: BeforeUnloadEvent) => {
      if (
        saveState === "unsaved" ||
        saveState === "saving" ||
        saveState === "error"
      ) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warnOnExit);
    return () => window.removeEventListener("beforeunload", warnOnExit);
  }, [saveState]);

  const updateDraft = useCallback(
    (update: MenuDraft | ((current: MenuDraft) => MenuDraft)) => {
      changeVersion.current += 1;
      setDraft((current) =>
        typeof update === "function"
          ? (update as (current: MenuDraft) => MenuDraft)(current)
          : update,
      );
      setSaveState("unsaved");
      setHasUnpublishedChanges(true);
    },
    [],
  );

  const retrySave = useCallback(() => {
    changeVersion.current += 1;
    setSaveState("unsaved");
  }, []);

  const resetDraft = useCallback(() => {
    updateDraft(cloneDraft(mockDraftMenu));
  }, [updateDraft]);

  const setDriveStatus = useCallback((status: DriveStatus) => {
    setDriveStatusState(status);
    window.localStorage.setItem(DRIVE_STORAGE_KEY, status);
  }, []);

  const refreshDriveStatus = useCallback(async () => {
    setDriveStatusState("checking");
    try {
      const response = await fetch("/api/drive/status", { cache: "no-store" });
      if (!response.ok) {
        setDriveStatus("disconnected");
        return;
      }
      const status = (await response.json()) as DriveStatusResponse;
      const connected = status.connected !== false;
      setDriveStatus(connected ? "connected" : "disconnected");
      setDriveConfigured(Boolean(status.configured));
      setPublishedFileId(
        status.publishedMenuFileId ??
          status.environmentFileId ??
          initialPublishedFileId,
      );
      if (connected && status.configured) {
        if (storageMode.current === "local") {
          await saveDraftRemotely(draft);
        }
        storageMode.current = "drive";
        window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      setDriveStatus("disconnected");
    }
  }, [draft, initialPublishedFileId, setDriveStatus]);

  const setupDrive = useCallback(async (): Promise<DriveSetupResult> => {
    setDriveStatusState("checking");
    let workspaceCreated = false;
    try {
      const response = await fetch("/api/drive/setup", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as {
        publishedMenuFileId?: string;
        error?: { message?: string };
      };
      if (!response.ok || !body.publishedMenuFileId) {
        setDriveStatusState(
          response.status === 401 || response.status === 403
            ? "disconnected"
            : "connected",
        );
        return {
          ok: false,
          message:
            body.error?.message ||
            "The Google Drive workspace could not be created.",
        };
      }

      workspaceCreated = true;
      setDriveStatus("connected");
      setDriveConfigured(true);
      setPublishedFileId(body.publishedMenuFileId);
      await saveDraftRemotely(draft);
      storageMode.current = "drive";
      window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      setSaveState("saved");
      setLastSavedAt(new Date());
      return { ok: true, publishedFileId: body.publishedMenuFileId };
    } catch (error) {
      setDriveStatusState(workspaceCreated ? "connected" : "disconnected");
      if (workspaceCreated) setDriveConfigured(true);
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "The Google Drive workspace could not be created.",
      };
    }
  }, [draft, setDriveStatus]);

  const buildPublicMenu = useCallback((): PublicMenu => {
    const draftResult = draftMenuSchema.safeParse(draft);
    if (!draftResult.success) throw draftResult.error;
    const publicMenu = sanitizeForPublish(draftResult.data);
    const result = publicMenuSchema.safeParse(publicMenu);
    if (!result.success) throw result.error;
    return result.data;
  }, [draft]);

  const validateForPublish = useCallback((): PublishIssue[] => {
    try {
      buildPublicMenu();
      return [];
    } catch (error) {
      return issuesFromUnknown(error);
    }
  }, [buildPublicMenu]);

  const publishDraft = useCallback(async (): Promise<PublishResult> => {
    setPublishing(true);
    try {
      const publicMenu = buildPublicMenu();
      let nextRevision = Math.max(
        publishedRevision + 1,
        Number(publicMenu.revision || 0) + 1,
      );
      let publishedAt = new Date().toISOString();

      const response = await fetch("/api/drive/publish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!response.ok) {
        const detail = await response
          .json()
          .then(
            (body: { error?: { message?: string } }) =>
              body.error?.message,
          )
          .catch(() => null);
        throw new Error(
          response.status === 401 || response.status === 403
            ? "Reconnect Google Drive before publishing."
            : detail ||
                "Publishing failed. Your current live menu was not changed.",
        );
      }
      const serverResult = (await response.json()) as {
        revision?: number;
        publishedAt?: string;
        publishedMenuFileId?: string;
      };
      nextRevision = serverResult.revision ?? nextRevision;
      publishedAt = serverResult.publishedAt ?? publishedAt;
      if (serverResult.publishedMenuFileId) {
        setPublishedFileId(serverResult.publishedMenuFileId);
      }
      storageMode.current = "drive";
      window.localStorage.setItem(STORAGE_MODE_KEY, "drive");

      setPublishedRevision(nextRevision);
      setLastPublishedAt(new Date(publishedAt));
      setHasUnpublishedChanges(false);
      setDraft((current) => {
        const publishedDraft = {
          ...current,
          revision: nextRevision,
          publishedAt,
          updatedAt: publishedAt,
        };
        if (storageMode.current === "local") {
          window.localStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify(publishedDraft),
          );
        } else {
          window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        }
        return publishedDraft;
      });
      window.localStorage.setItem(
        META_STORAGE_KEY,
        JSON.stringify({ revision: nextRevision, publishedAt }),
      );
      return { ok: true, revision: nextRevision, publishedAt };
    } catch (error) {
      const issues = issuesFromUnknown(error);
      return {
        ok: false,
        issues,
        message:
          error instanceof Error
            ? error.message
            : "Publishing failed. Your current live menu was not changed.",
      };
    } finally {
      setPublishing(false);
    }
  }, [buildPublicMenu, draft, publishedRevision]);

  const value = useMemo<AdminEditorContextValue>(
    () => ({
      draft,
      updateDraft,
      resetDraft,
      saveState,
      lastSavedAt,
      retrySave,
      driveStatus,
      setDriveStatus,
      driveConfigured,
      refreshDriveStatus,
      setupDrive,
      hasUnpublishedChanges,
      publishedRevision,
      lastPublishedAt,
      publishedFileId,
      publishing,
      validateForPublish,
      publishDraft,
    }),
    [
      draft,
      updateDraft,
      resetDraft,
      saveState,
      lastSavedAt,
      retrySave,
      driveStatus,
      setDriveStatus,
      driveConfigured,
      refreshDriveStatus,
      setupDrive,
      hasUnpublishedChanges,
      publishedRevision,
      lastPublishedAt,
      publishedFileId,
      publishing,
      validateForPublish,
      publishDraft,
    ],
  );

  if (!hydrated) {
    return (
      <div className="admin-app admin-boot" role="status" aria-live="polite">
        <span className="admin-boot__mark" aria-hidden="true" />
        <span>Opening your menu workspace…</span>
      </div>
    );
  }

  return (
    <AdminEditorContext.Provider value={value}>
      {children}
    </AdminEditorContext.Provider>
  );
}

export function useAdminEditor() {
  const context = useContext(AdminEditorContext);
  if (!context) {
    throw new Error("useAdminEditor must be used inside AdminEditorProvider");
  }
  return context;
}
