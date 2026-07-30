"use client";

import {
  Check,
  Cloud,
  Copy,
  ExternalLink,
  FileArchive,
  FileJson2,
  Folder,
  ImageIcon,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAdminEditor } from "@/components/admin/editor-context";
import {
  Badge,
  Button,
  Callout,
  Dialog,
  PageHeader,
  Panel,
  PanelHeader,
} from "@/components/admin/ui";

export default function SettingsPage() {
  const {
    driveStatus,
    driveConfigured,
    refreshDriveStatus,
    setupDrive,
    lastSavedAt,
    publishedRevision,
    publishedFileId,
    publishedZipFileId,
    resetDraft,
  } = useAdminEditor();
  const [setupState, setSetupState] = useState<
    | { status: "idle" }
    | { status: "working" }
    | { status: "success" }
    | { status: "error"; message: string }
  >({ status: "idle" });
  const [copied, setCopied] = useState<
    "zip" | "zip-link" | "json" | null
  >(null);
  const [resetOpen, setResetOpen] = useState(false);
  const publishedZipShareUrl = publishedZipFileId
    ? `https://drive.google.com/file/d/${encodeURIComponent(
        publishedZipFileId,
      )}/view?usp=sharing`
    : null;

  function reconnect() {
    const callback = encodeURIComponent("/admin/settings");
    window.location.href = `/api/auth/signin/google?callbackUrl=${callback}`;
  }

  async function createWorkspace() {
    setSetupState({ status: "working" });
    const result = await setupDrive();
    setSetupState(
      result.ok
        ? { status: "success" }
        : { status: "error", message: result.message },
    );
  }

  async function copyFileId(
    value: string | null,
    target: "zip" | "zip-link" | "json",
  ) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(target);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.error("Clipboard access was blocked. Select and copy the value.");
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Workspace settings"
        title="Google Drive & settings"
        description="Manage the private Drive connection that stores your menu, images, drafts, and stable published bundle."
        actions={
          <Button
            variant="secondary"
            onClick={() => void refreshDriveStatus()}
            disabled={driveStatus === "checking"}
          >
            <RefreshCw
              size={16}
              className={
                driveStatus === "checking" ? "admin-upload-spinner" : ""
              }
            />
            {driveStatus === "checking" ? "Checking…" : "Check connection"}
          </Button>
        }
      />

      <div className="admin-settings-grid">
        <div className="admin-section-stack">
          <Panel>
            <PanelHeader
              title="Drive connection"
              description="Menu Studio requests only the drive.file scope for files it creates."
            />
            <div className="admin-connection-card">
              <span className="admin-connection-card__icon">
                <Cloud size={22} />
              </span>
              <div>
                <strong>
                  {driveStatus === "connected"
                    ? driveConfigured
                      ? "Google Drive is connected"
                      : "Google Drive is ready to set up"
                    : driveStatus === "checking"
                      ? "Checking Google Drive…"
                      : "Google Drive needs to be reconnected"}
                </strong>
                <p>
                  {driveStatus === "connected"
                    ? driveConfigured
                      ? "Draft autosave and publishing permissions are available."
                      : "Create the app-owned folder and stable public menu files to begin."
                    : driveStatus === "checking"
                      ? "Verifying access to app-created files."
                      : "Access may have expired or been revoked. Existing files are not deleted."}
                </p>
              </div>
              <Button
                size="small"
                variant={
                  driveStatus === "connected" && driveConfigured
                    ? "secondary"
                    : "primary"
                }
                onClick={
                  driveStatus === "connected" && !driveConfigured
                    ? () => void createWorkspace()
                    : reconnect
                }
                disabled={
                  driveStatus === "checking" ||
                  setupState.status === "working"
                }
              >
                {driveStatus === "connected" && !driveConfigured ? (
                  <Folder size={14} />
                ) : (
                  <Link2 size={14} />
                )}
                {setupState.status === "working"
                  ? "Creating…"
                  : driveStatus === "connected"
                    ? driveConfigured
                      ? "Reconnect"
                      : "Create Drive workspace"
                    : "Connect Drive"}
              </Button>
            </div>
            {setupState.status === "success" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="success" title="Drive workspace created">
                  Your current draft is now stored in the app-owned folder. Copy
                  the stable published ZIP file ID below into Vercel.
                </Callout>
              </div>
            ) : null}
            {setupState.status === "error" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="danger" title="Workspace setup failed">
                  {setupState.message}
                </Callout>
              </div>
            ) : null}
            {driveStatus === "disconnected" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="warning" title="Your menu files are safe">
                  Reconnecting grants access to the same app-created folder. It does
                  not create a new folder or erase the current files.
                </Callout>
              </div>
            ) : null}
            <div className="admin-connection-meta">
              <div>
                <span>OAuth scope</span>
                <code>drive.file</code>
              </div>
              <div>
                <span>Last draft save</span>
                <strong>
                  {lastSavedAt
                    ? new Intl.DateTimeFormat("en", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(lastSavedAt)
                    : "This session"}
                </strong>
              </div>
              <div>
                <span>Published revision</span>
                <strong>{publishedRevision || "Never published"}</strong>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="App-created files"
              description="Only the published bundle, its compatibility backup, and referenced images receive public read access."
              action={
                <Badge tone="success">
                  <ShieldCheck size={12} />
                  Private by default
                </Badge>
              }
            />
            {driveConfigured ? (
              <div className="admin-drive-files">
              <div className="admin-drive-file">
                <span>
                  <Folder size={16} />
                </span>
                <span>
                  <strong>Cafe Digital Menu/</strong>
                  <small>Root folder managed by this deployment</small>
                </span>
                <Badge tone="neutral">Private</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <Settings2 size={15} />
                </span>
                <span>
                  <strong>settings.json</strong>
                  <small>Folder IDs and private app configuration</small>
                </span>
                <Badge tone="neutral">Private</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileJson2 size={15} />
                </span>
                <span>
                  <strong>draft-menu.json</strong>
                  <small>Autosaved owner editing copy</small>
                </span>
                <Badge tone="neutral">Private</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileArchive size={15} />
                </span>
                <span>
                  <strong>published-menu.zip</strong>
                  <small>Primary public bundle read by the website</small>
                </span>
                <Badge tone="success">Public read</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileJson2 size={15} />
                </span>
                <span>
                  <strong>published-menu.json</strong>
                  <small>Compatibility backup for earlier deployments</small>
                </span>
                <Badge tone="info">Backup</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <ImageIcon size={15} />
                </span>
                <span>
                  <strong>images/</strong>
                  <small>Logo, cover, category, and item subfolders</small>
                </span>
                <Badge tone="info">Mixed access</Badge>
              </div>
              </div>
            ) : (
              <Callout tone="warning" title="Workspace not created yet">
                Use Create Drive workspace above. Menu Studio will create this
                folder structure once and immediately save your current draft.
              </Callout>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Published menu bootstrap"
              description="The public website needs the permanent published-menu.zip Drive file ID in Vercel."
            />
            <Callout tone="info" title="The ZIP file ID stays stable">
              Every publish updates the existing ZIP bundle in place. The JSON
              file remains available as a compatibility backup.
            </Callout>
            <div className="admin-file-id-stack">
              <div className="admin-file-id-box">
                <span>
                  <small>Primary published-menu.zip file ID</small>
                  <code>
                    {publishedZipFileId || "Not created or configured yet"}
                  </code>
                </span>
                <div className="admin-file-id-actions">
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() =>
                      void copyFileId(publishedZipFileId, "zip")
                    }
                    disabled={!publishedZipFileId}
                  >
                    {copied === "zip" ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                    {copied === "zip" ? "Copied" : "Copy ZIP ID"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() =>
                      void copyFileId(publishedZipShareUrl, "zip-link")
                    }
                    disabled={!publishedZipShareUrl}
                  >
                    {copied === "zip-link" ? (
                      <Check size={14} />
                    ) : (
                      <Link2 size={14} />
                    )}
                    {copied === "zip-link" ? "Copied" : "Copy ZIP link"}
                  </Button>
                </div>
              </div>
              <div className="admin-file-id-box">
                <span>
                  <small>Backup published-menu.json file ID</small>
                  <code>{publishedFileId || "Not created or configured yet"}</code>
                </span>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => void copyFileId(publishedFileId, "json")}
                  disabled={!publishedFileId}
                >
                  {copied === "json" ? (
                    <Check size={14} />
                  ) : (
                    <Copy size={14} />
                  )}
                  {copied === "json" ? "Copied" : "Copy backup ID"}
                </Button>
              </div>
            </div>
            <div className="admin-steps">
              <div className="admin-step">
                <div>
                  <strong>Copy the stable file ID above</strong>
                  <p>
                    The primary published-menu.zip ID is recommended. The
                    copied ZIP share link is also accepted; do not use the
                    enclosing folder or JSON backup.
                  </p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>Open your Vercel project settings</strong>
                  <p>
                    Go to Settings → Environment Variables and add it to Production,
                    Preview, and Development as needed.
                  </p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>Add the environment variable</strong>
                  <p>
                    Name it{" "}
                    <code className="admin-code">
                      GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID
                    </code>{" "}
                    and paste the ZIP ID or copied ZIP link as its value.
                  </p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>Redeploy once</strong>
                  <p>
                    Future publishes update that same file and require no redeploy.
                  </p>
                </div>
              </div>
            </div>
            <div className="admin-form-footer">
              <a
                href="https://vercel.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="admin-button admin-button--secondary admin-button--small"
              >
                Open Vercel dashboard
                <ExternalLink size={14} />
              </a>
            </div>
          </Panel>
        </div>

        <aside
          className="admin-section-stack"
          aria-label="Drive help and security"
        >
          <Panel>
            <PanelHeader
              title="Security at a glance"
              action={<KeyRound size={17} />}
            />
            <div className="admin-security-list">
              {[
                "OAuth tokens stay in encrypted HTTP-only sessions.",
                "Only allowlisted administrator emails can enter.",
                "Draft files and settings remain private.",
                "Public ZIP and backup JSON use an explicit field allowlist.",
                "Only referenced published images become readable.",
              ].map((item) => (
                <div key={item}>
                  <Check size={13} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Troubleshooting" />
            <div className="admin-troubleshooting">
              <details>
                <summary>Google access was revoked</summary>
                <p>
                  Choose Reconnect above, sign in with the same allowlisted account,
                  and approve Drive access again.
                </p>
              </details>
              <details>
                <summary>The public menu file is private</summary>
                <p>
                  Reconnect Drive, then publish again. The app repairs read-only
                  sharing on the existing ZIP bundle and JSON backup.
                </p>
              </details>
              <details>
                <summary>Vercel reports an invalid file ID</summary>
                <p>
                  Paste only the Drive file ID—never a full URL—and redeploy after
                  changing an environment variable.
                </p>
              </details>
              <details>
                <summary>Drive quota or rate limit</summary>
                <p>
                  Wait briefly and retry. Your previous live menu and current
                  browser draft remain intact.
                </p>
              </details>
            </div>
          </Panel>

          <Panel className="admin-danger-zone">
            <PanelHeader
              title="Restore sample draft"
              description="Replace the editable draft with the included sample menu."
              action={<TriangleAlert size={17} />}
            />
            <p className="admin-subtle">
              This changes the private draft only. It does not delete Drive images
              or alter the current live menu until you publish.
            </p>
            <Button
              variant="secondary"
              size="small"
              onClick={() => setResetOpen(true)}
            >
              <RotateCcw size={14} />
              Restore sample draft
            </Button>
          </Panel>
        </aside>
      </div>

      <Dialog
        open={resetOpen}
        title="Restore the sample draft?"
        description="Your current editable draft in this workspace will be replaced."
        onClose={() => setResetOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                resetDraft();
                setResetOpen(false);
              }}
            >
              <RotateCcw size={15} />
              Restore sample
            </Button>
          </>
        }
      >
        <Callout tone="warning" title="Published menu is unaffected">
          This only replaces the editable draft saved in this browser and Drive
          when autosave runs.
        </Callout>
      </Dialog>
    </>
  );
}
