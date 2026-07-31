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
import {
  isPristineBundledSampleMenu,
  mockDraftMenu,
} from "@/lib/menu/mock-data";
import { draftMenuSchema, publicMenuSchema } from "@/lib/menu/schemas";
import { sanitizeForPublish } from "@/lib/menu/sanitize";
import { migrateUntouchedLegacyDemoDraft } from "@/lib/menu/legacy-draft-migration";
import { useLocale } from "@/lib/i18n/context";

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
  | { ok: true; publishedFileId: string; publishedFolderUrl: string }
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
  /**
   * The saved menu could not be read, so the editor is showing the bundled
   * sample. Nothing here is the owner's data and it must not be published.
   */
  draftUnavailable: boolean;
  draftUnavailableReason: string;
  /** The draft was rebuilt from the published menu during this session. */
  draftRecovered: boolean;
  publishedRevision: number;
  lastPublishedAt: Date | null;
  publishedFileId: string | null;
  publishedFolderId: string | null;
  publishedFolderUrl: string | null;
  environmentMatches: boolean;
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
  publishedMenuFolderId?: string | null;
  publishedMenuFolderUrl?: string | null;
  environmentFolderLink?: string | null;
  environmentMatches?: boolean;
  draftEtag?: string | null;
  publishedEtag?: string | null;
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

async function saveDraftRemotely(
  draft: MenuDraft,
  expectedEtag: string | null,
): Promise<string> {
  if (!expectedEtag) {
    throw new Error(
      "Reload the Google Drive draft before saving so concurrent edits are not overwritten.",
    );
  }
  const response = await fetch("/api/drive/draft", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "if-match": expectedEtag,
    },
    body: JSON.stringify(draft),
  });
  const body = (await response.json().catch(() => ({}))) as {
    etag?: string | null;
    error?: { message?: string };
  };

  if (response.status === 404 || response.status === 405) {
    throw new Error("The Google Drive draft route is unavailable.");
  }
  if (!response.ok) {
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Google Drive authorization is required."
        : body.error?.message || "Google Drive could not save the draft.",
    );
  }
  const nextEtag =
    response.headers.get("x-draft-etag") ??
    response.headers.get("etag") ??
    body.etag;
  if (!nextEtag) {
    throw new Error(
      "Google Drive saved the draft without returning a version identifier.",
    );
  }
  return nextEtag;
}

function AdminBootScreen() {
  const { t } = useLocale();
  return (
    <div className="admin-app admin-boot" role="status" aria-live="polite">
      <span className="admin-boot__mark" aria-hidden="true" />
      <span>{t("boot", "opening")}</span>
    </div>
  );
}

export function AdminEditorProvider({
  children,
  publishedFileId: initialPublishedFileId = null,
  publishedFolderLink: initialPublishedFolderLink = null,
}: {
  children: ReactNode;
  publishedFileId?: string | null;
  /** Raw DATA_DRIVE_LINK value, shown until Drive reports the live folder. */
  publishedFolderLink?: string | null;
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
  const [publishedFolderId, setPublishedFolderId] = useState<string | null>(
    null,
  );
  const [publishedFolderUrl, setPublishedFolderUrl] = useState<
    string | null
  >(initialPublishedFolderLink);
  const [environmentMatches, setEnvironmentMatches] = useState(false);
  const [publishedRevision, setPublishedRevision] = useState(0);
  const [lastPublishedAt, setLastPublishedAt] = useState<Date | null>(null);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);
  const [publishing, setPublishing] = useState(false);
  /** True when Drive holds the real menu but it could not be read this session. */
  const [draftUnavailable, setDraftUnavailable] = useState(false);
  /** Why it could not be read, surfaced verbatim so the cause is diagnosable. */
  const [draftUnavailableReason, setDraftUnavailableReason] = useState("");
  /** True when this session rebuilt the draft from the published menu. */
  const [draftRecovered, setDraftRecovered] = useState(false);
  const changeVersion = useRef(0);
  const storageMode = useRef<"local" | "drive">("local");
  const draftEtag = useRef<string | null>(null);
  const publishedEtag = useRef<string | null>(null);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const publishingRef = useRef(false);

  /**
   * Re-reads the Drive concurrency tokens. Drive exposes no ETag, so these are
   * file revision identifiers the server hands out. Once the browser's copy goes
   * stale, every later save and publish fails its precondition and the editor
   * dead-ends until the page is reloaded, so recovering has to be automatic
   * rather than something the owner has to guess at.
   */
  const resyncDriveTokens = useCallback(async (): Promise<string | null> => {
    try {
      const response = await fetch("/api/drive/status", { cache: "no-store" });
      if (!response.ok) return null;
      const status = (await response.json()) as DriveStatusResponse;
      draftEtag.current = status.draftEtag ?? null;
      publishedEtag.current = status.publishedEtag ?? null;
      return draftEtag.current;
    } catch {
      return null;
    }
  }, []);

  const saveDriveDraft = useCallback(
    async (snapshot: MenuDraft): Promise<void> => {
      const operation = saveChain.current
        .catch(() => undefined)
        .then(async () => {
          try {
            draftEtag.current = await saveDraftRemotely(
              snapshot,
              draftEtag.current,
            );
          } catch (error) {
            // A stale token looks exactly like a real concurrent edit from here,
            // so re-read it and retry once. A second failure is a real conflict
            // and is reported.
            const refreshed = await resyncDriveTokens();
            if (!refreshed) throw error;
            draftEtag.current = await saveDraftRemotely(snapshot, refreshed);
          }
        });
      saveChain.current = operation;
      await operation;
    },
    [resyncDriveTokens],
  );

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
      draftEtag.current = null;
      publishedEtag.current = null;
      window.localStorage.setItem(STORAGE_MODE_KEY, "local");
      const storedDraft = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (storedDraft) {
        const result = draftMenuSchema.safeParse(JSON.parse(storedDraft));
        if (result.success) {
          const nextDraft = migrateUntouchedLegacyDemoDraft(
            result.data,
          );
          if (nextDraft !== result.data) {
            window.localStorage.setItem(
              DRAFT_STORAGE_KEY,
              JSON.stringify(nextDraft),
            );
            window.localStorage.removeItem(META_STORAGE_KEY);
          }
          applyDraft(nextDraft);
        }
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
            status.publishedMenuFileId ?? initialPublishedFileId,
          );
          setPublishedFolderId(status.publishedMenuFolderId ?? null);
          setPublishedFolderUrl(
            status.publishedMenuFolderUrl ??
              status.environmentFolderLink ??
              initialPublishedFolderLink,
          );
          setEnvironmentMatches(Boolean(status.environmentMatches));
          draftEtag.current = status.draftEtag ?? null;
          publishedEtag.current = status.publishedEtag ?? null;

          if (status.connected !== false && status.configured) {
            const draftResponse = await fetch("/api/drive/draft", {
              cache: "no-store",
            });
            if (!draftResponse.ok) {
              // The server's own message is far more specific than anything
              // this layer can infer, and it is what the owner needs to see.
              const failure = (await draftResponse
                .json()
                .catch(() => ({}))) as { error?: { message?: string } };
              throw new Error(
                `Drive returned ${draftResponse.status}${
                  failure.error?.message ? `: ${failure.error.message}` : ""
                }`,
              );
            }
            // x-draft-etag first: proxies (Vercel's CDN among them) can strip
            // a standard ETag when compressing, but pass custom headers.
            const loadedDraftEtag =
              draftResponse.headers.get("x-draft-etag") ??
              draftResponse.headers.get("etag");
            const loadedPublishedEtag =
              draftResponse.headers.get("x-published-etag");
            if (!loadedDraftEtag || !loadedPublishedEtag) {
              throw new Error(
                `Drive omitted the version headers (x-draft-etag: ${
                  loadedDraftEtag ? "present" : "missing"
                }, x-published-etag: ${
                  loadedPublishedEtag ? "present" : "missing"
                }).`,
              );
            }
            draftEtag.current = loadedDraftEtag;
            publishedEtag.current = loadedPublishedEtag;
            const result = draftMenuSchema.safeParse(
              (await draftResponse.json()) as unknown,
            );
            if (!result.success) {
              const first = result.error.issues[0];
              throw new Error(
                `The saved draft did not match the menu schema${
                  first ? ` (${first.path.join(".")}: ${first.message})` : ""
                }.`,
              );
            }
            let nextDraft = result.data;
            const migratedDraft =
              migrateUntouchedLegacyDemoDraft(nextDraft);
            if (migratedDraft !== nextDraft) {
              nextDraft = migratedDraft;
              await saveDriveDraft(nextDraft);
            }

            /*
              A draft that is still the bundled sample while a real menu is
              live means the draft was lost (an import that only reached the
              browser, a failed restore). The published file is what the owner
              actually shipped, so the server rebuilds the draft from it —
              without this, the admin greets the owner with demo content and
              no way to edit their real menu.
            */
            if (isPristineBundledSampleMenu(nextDraft)) {
              try {
                const recovery = await fetch("/api/drive/draft/recover", {
                  method: "POST",
                });
                const recovered = recovery.ok
                  ? draftMenuSchema.safeParse(
                      (await recovery.json()) as unknown,
                    )
                  : null;
                const recoveredDraftEtag =
                  recovery.headers.get("x-draft-etag") ??
                  recovery.headers.get("etag");
                const recoveredPublishedEtag =
                  recovery.headers.get("x-published-etag");

                if (
                  recovered?.success &&
                  recoveredDraftEtag &&
                  recoveredPublishedEtag
                ) {
                  nextDraft = recovered.data;
                  draftEtag.current = recoveredDraftEtag;
                  publishedEtag.current = recoveredPublishedEtag;
                  setDraftRecovered(true);
                } else if (recovery.status !== 409) {
                  /*
                    409 is the benign answer — a fresh install whose published
                    menu is also the sample, or another tab that already saved
                    real work. Anything else means recovery may have rewritten
                    the draft while this tab still holds the sample and a stale
                    token, so the editor is marked unusable: publishing from
                    here would push demo content over the live menu.
                  */
                  setDraftUnavailable(true);
                  setDraftUnavailableReason(
                    `Draft recovery failed (${recovery.status}).`,
                  );
                }
              } catch (error) {
                setDraftUnavailable(true);
                setDraftUnavailableReason(
                  `Draft recovery failed: ${
                    error instanceof Error ? error.message : String(error)
                  }`,
                );
              }
            }

            const pendingLocal = window.localStorage.getItem(DRAFT_STORAGE_KEY);
            if (previousMode !== "drive" && pendingLocal) {
              const localResult = draftMenuSchema.safeParse(
                JSON.parse(pendingLocal),
              );
              if (
                localResult.success &&
                new Date(localResult.data.updatedAt).getTime() >
                  new Date(nextDraft.updatedAt).getTime() &&
                // A leftover copy of the bundled sample must never replace a
                // draft that has real content, no matter how fresh its
                // timestamp is — that is how a stale tab erases a real menu.
                (!isPristineBundledSampleMenu(localResult.data) ||
                  isPristineBundledSampleMenu(nextDraft))
              ) {
                await saveDriveDraft(localResult.data);
                nextDraft = localResult.data;
              }
            }
            storageMode.current = "drive";
            window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
            window.localStorage.removeItem(DRAFT_STORAGE_KEY);
            applyDraft(nextDraft);
          } else {
            // Drive answered but reports no workspace, so the editor falls back
            // to browser storage. Said plainly, because it looks identical to a
            // menu that lost its content.
            if (previousMode === "drive") {
              setDraftUnavailable(true);
              setDraftUnavailableReason(
                `Drive reported no configured workspace (connected: ${String(
                  status.connected,
                )}, configured: ${String(status.configured)}).`,
              );
            }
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
      } catch (error) {
        setDriveStatusState("disconnected");
        if (previousMode !== "drive") {
          try {
            hydrateLocalDraft();
          } catch {
            setDraft(cloneDraft(mockDraftMenu));
          }
        } else {
          setDraftUnavailableReason(
            error instanceof Error ? error.message : String(error),
          );
          /*
            Nothing is applied on this path, so the editor keeps the bundled
            sample menu it was seeded with. Left unflagged that reads as a real
            menu that lost its content — and publishing it would overwrite the
            live menu with demo data. The flag makes the state explicit and
            blocks publishing until a real draft loads.
          */
          setDraftUnavailable(true);
        }
      } finally {
        setHydrated(true);
      }
    }

    void hydrateWorkspace();
  }, [initialPublishedFileId, initialPublishedFolderLink, saveDriveDraft]);

  const persistDraft = useCallback(
    async (snapshot: MenuDraft, version: number) => {
      setSaveState("saving");
      try {
        if (storageMode.current === "drive") {
          await saveDriveDraft(snapshot);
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
    [saveDriveDraft],
  );

  useEffect(() => {
    if (!hydrated || publishing || saveState !== "unsaved") return;
    const version = changeVersion.current;
    const timeout = window.setTimeout(() => {
      if (publishingRef.current) return;
      void persistDraft(draft, version);
    }, 850);
    return () => window.clearTimeout(timeout);
  }, [draft, hydrated, persistDraft, publishing, saveState]);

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
        status.publishedMenuFileId ?? initialPublishedFileId,
      );
      setPublishedFolderId(status.publishedMenuFolderId ?? null);
      setPublishedFolderUrl(
        status.publishedMenuFolderUrl ??
          status.environmentFolderLink ??
          initialPublishedFolderLink,
      );
      setEnvironmentMatches(Boolean(status.environmentMatches));
      if (connected && status.configured) {
        if (!status.draftEtag || !status.publishedEtag) {
          throw new Error(
            "Google Drive did not return menu version identifiers.",
          );
        }
        draftEtag.current = status.draftEtag;
        publishedEtag.current = status.publishedEtag;
        if (storageMode.current === "local") {
          await saveDriveDraft(draft);
        }
        storageMode.current = "drive";
        window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      setDriveStatus("disconnected");
    }
  }, [
    draft,
    initialPublishedFileId,
    initialPublishedFolderLink,
    saveDriveDraft,
    setDriveStatus,
  ]);

  const setupDrive = useCallback(async (): Promise<DriveSetupResult> => {
    setDriveStatusState("checking");
    let workspaceCreated = false;
    try {
      const response = await fetch("/api/drive/setup", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as {
        publishedMenuFileId?: string;
        publishedMenuFolderId?: string;
        publishedMenuFolderUrl?: string;
        draftEtag?: string;
        publishedEtag?: string;
        error?: { message?: string };
      };
      if (
        !response.ok ||
        !body.publishedMenuFileId ||
        !body.publishedMenuFolderId ||
        !body.publishedMenuFolderUrl ||
        !body.draftEtag ||
        !body.publishedEtag
      ) {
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
      setPublishedFolderId(body.publishedMenuFolderId);
      setPublishedFolderUrl(body.publishedMenuFolderUrl);
      draftEtag.current = body.draftEtag;
      publishedEtag.current = body.publishedEtag;
      await saveDriveDraft(draft);
      storageMode.current = "drive";
      window.localStorage.setItem(STORAGE_MODE_KEY, "drive");
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      setSaveState("saved");
      setLastSavedAt(new Date());
      return {
        ok: true,
        publishedFileId: body.publishedMenuFileId,
        publishedFolderUrl: body.publishedMenuFolderUrl,
      };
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
  }, [draft, saveDriveDraft, setDriveStatus]);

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
    // Refuses to push the bundled sample over a real live menu when the saved
    // draft could not be read this session.
    if (draftUnavailable) {
      return {
        ok: false,
        issues: [],
        message:
          "Your saved menu could not be loaded, so this is sample content. Reload the page before publishing.",
      };
    }
    publishingRef.current = true;
    setPublishing(true);
    const versionAtPublish = changeVersion.current;
    try {
      const publicMenu = buildPublicMenu();
      let nextRevision = Math.max(
        publishedRevision + 1,
        Number(publicMenu.revision || 0) + 1,
      );
      let publishedAt = new Date().toISOString();
      await saveChain.current;
      const expectedDraftEtag = draftEtag.current;
      const expectedPublishedEtag = publishedEtag.current;
      if (!expectedDraftEtag || !expectedPublishedEtag) {
        throw new Error(
          "Reload the Google Drive draft before publishing so concurrent edits are not overwritten.",
        );
      }

      const response = await fetch("/api/drive/publish", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-draft-etag": expectedDraftEtag,
          "x-published-etag": expectedPublishedEtag,
        },
        body: JSON.stringify(draft),
      });
      const serverResult = (await response.json().catch(() => ({}))) as {
        revision?: number;
        publishedAt?: string;
        publishedMenuFileId?: string;
        publishedMenuFolderId?: string;
        draftSynchronized?: boolean;
        draftEtag?: string | null;
        publishedEtag?: string | null;
        error?: { message?: string };
      };
      if (!response.ok) {
        if (response.status === 412 || response.status === 409) {
          // Nothing was published. Re-read the tokens so pressing publish again
          // works instead of repeating the same stale precondition failure.
          const refreshed = await resyncDriveTokens();
          throw new Error(
            refreshed
              ? "The draft version was out of date, so nothing was published. Press Publish menu again."
              : serverResult.error?.message ||
                  "The draft changed since it was loaded. Reload the menu before retrying.",
          );
        }
        throw new Error(
          response.status === 401 || response.status === 403
            ? "Reconnect Google Drive before publishing."
            : serverResult.error?.message ||
                "Publishing could not be confirmed. Reload the menu before retrying.",
        );
      }
      nextRevision = serverResult.revision ?? nextRevision;
      publishedAt = serverResult.publishedAt ?? publishedAt;
      if (serverResult.publishedMenuFileId) {
        setPublishedFileId(serverResult.publishedMenuFileId);
      }
      if (serverResult.publishedMenuFolderId) {
        setPublishedFolderId(serverResult.publishedMenuFolderId);
      }
      publishedEtag.current =
        response.headers.get("x-published-etag") ??
        serverResult.publishedEtag ??
        null;
      const nextDraftEtag =
        response.headers.get("x-draft-etag") ??
        serverResult.draftEtag ??
        null;
      const draftSynchronized =
        serverResult.draftSynchronized !== false &&
        Boolean(nextDraftEtag);
      if (draftSynchronized) {
        draftEtag.current = nextDraftEtag;
      } else {
        // The menu went live but the private draft was not rewritten. Clearing
        // the token here would fail every later save and publish with a stale
        // precondition, so re-read the one Drive actually holds.
        await resyncDriveTokens();
      }
      storageMode.current = "drive";
      window.localStorage.setItem(STORAGE_MODE_KEY, "drive");

      const changedDuringPublish =
        versionAtPublish !== changeVersion.current;
      setPublishedRevision(nextRevision);
      setLastPublishedAt(new Date(publishedAt));
      setHasUnpublishedChanges(
        changedDuringPublish || !draftSynchronized,
      );
      if (!draftSynchronized) {
        setSaveState("error");
      } else if (!changedDuringPublish) {
        setSaveState("saved");
        setLastSavedAt(new Date());
      }
      setDraft((current) => {
        const publishedDraft = {
          ...current,
          revision: nextRevision,
          publishedAt,
          updatedAt: changedDuringPublish
            ? current.updatedAt
            : publishedAt,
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
            : "Publishing could not be confirmed. Reload the menu before retrying.",
      };
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  }, [buildPublicMenu, draft, draftUnavailable, publishedRevision, resyncDriveTokens]);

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
      draftUnavailable,
      draftUnavailableReason,
      draftRecovered,
      publishedRevision,
      lastPublishedAt,
      publishedFileId,
      publishedFolderId,
      publishedFolderUrl,
      environmentMatches,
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
      draftUnavailable,
      draftUnavailableReason,
      draftRecovered,
      publishedRevision,
      lastPublishedAt,
      publishedFileId,
      publishedFolderId,
      publishedFolderUrl,
      environmentMatches,
      publishing,
      validateForPublish,
      publishDraft,
    ],
  );

  if (!hydrated) {
    return <AdminBootScreen />;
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
