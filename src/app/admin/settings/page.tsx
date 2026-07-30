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
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { reconnectGoogleDrive } from "@/app/admin/settings/actions";
import { useAdminEditor } from "@/components/admin/editor-context";
import { intlLocale, useLocale } from "@/lib/i18n/context";
import {
  Badge,
  Button,
  Callout,
  IconButton,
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
    publishedFolderUrl,
    environmentMatches,
  } = useAdminEditor();
  const { t, locale } = useLocale();
  const [setupState, setSetupState] = useState<
    | { status: "idle" }
    | { status: "working" }
    | { status: "success" }
    | { status: "error"; message: string }
  >({ status: "idle" });
  const [copied, setCopied] = useState<"folder" | "json" | null>(null);

  const needsWorkspace = driveStatus === "connected" && !driveConfigured;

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
    target: "folder" | "json",
  ) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(target);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.error(t("settings", "clipboardBlocked"));
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={t("settings", "eyebrow")}
        title={t("settings", "title")}
        description={t("settings", "description")}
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
            {driveStatus === "checking" ? t("settings", "checking") : t("settings", "checkConnection")}
          </Button>
        }
      />

      <div className="admin-settings-grid">
        <div className="admin-section-stack">
          <Panel>
            <PanelHeader
              title={t("settings", "connectionTitle")}
              description={t("settings", "connectionDesc")}
            />
            <div className="admin-connection-card">
              <span className="admin-connection-card__icon">
                <Cloud size={22} />
              </span>
              <div>
                <strong>
                  {driveStatus === "connected"
                    ? driveConfigured
                      ? t("settings", "stateConnected")
                      : t("settings", "stateReady")
                    : driveStatus === "checking"
                      ? t("settings", "stateChecking")
                      : t("settings", "stateDisconnected")}
                </strong>
                <p>
                  {driveStatus === "connected"
                    ? driveConfigured
                      ? t("settings", "stateConnectedDesc")
                      : t("settings", "stateReadyDesc")
                    : driveStatus === "checking"
                      ? t("settings", "stateCheckingDesc")
                      : t("settings", "stateDisconnectedDesc")}
                </p>
              </div>
              {needsWorkspace ? (
                <Button
                  size="small"
                  variant="primary"
                  onClick={() => void createWorkspace()}
                  disabled={setupState.status === "working"}
                >
                  <Folder size={14} />
                  {setupState.status === "working"
                    ? t("settings", "creating")
                    : t("settings", "createWorkspace")}
                </Button>
              ) : (
                <form action={reconnectGoogleDrive}>
                  <Button
                    type="submit"
                    size="small"
                    variant={
                      driveStatus === "connected" ? "secondary" : "primary"
                    }
                    disabled={driveStatus === "checking"}
                  >
                    <Link2 size={14} />
                    {driveStatus === "connected"
                      ? t("settings", "reconnect")
                      : t("settings", "connectDrive")}
                  </Button>
                </form>
              )}
            </div>
            {setupState.status === "success" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="success" title={t("settings", "createdTitle")}>
                  {t("settings", "createdBody")}
                </Callout>
              </div>
            ) : null}
            {setupState.status === "error" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="danger" title={t("settings", "setupFailed")}>
                  {setupState.message}
                </Callout>
              </div>
            ) : null}
            {driveStatus === "disconnected" ? (
              <div style={{ marginTop: 13 }}>
                <Callout tone="warning" title={t("settings", "filesSafeTitle")}>
                  {t("settings", "filesSafeBody")}
                </Callout>
              </div>
            ) : null}
            <div className="admin-connection-meta">
              <div>
                <span>{t("settings", "oauthScope")}</span>
                <code>drive.file</code>
              </div>
              <div>
                <span>{t("settings", "lastDraftSave")}</span>
                <strong>
                  {lastSavedAt
                    ? new Intl.DateTimeFormat(intlLocale(locale), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(lastSavedAt)
                    : t("settings", "thisSession")}
                </strong>
              </div>
              <div>
                <span>{t("settings", "publishedRevision")}</span>
                <strong>{publishedRevision || t("settings", "neverPublished")}</strong>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title={t("settings", "appFiles")}
              description={t("settings", "appFilesDesc")}
              action={
                <Badge tone="success">
                  <ShieldCheck size={12} />
                  {t("settings", "privateByDefault")}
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
                  <small>{t("settings", "rootFolder")}</small>
                </span>
                <Badge tone="neutral">{t("settings", "private")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <Settings2 size={15} />
                </span>
                <span>
                  <strong>settings.json</strong>
                  <small>{t("settings", "settingsFile")}</small>
                </span>
                <Badge tone="neutral">{t("settings", "private")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileJson2 size={15} />
                </span>
                <span>
                  <strong>draft-menu.json</strong>
                  <small>{t("settings", "draftFile")}</small>
                </span>
                <Badge tone="neutral">{t("settings", "private")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <ImageIcon size={15} />
                </span>
                <span>
                  <strong>images/</strong>
                  <small>{t("settings", "imagesFolder")}</small>
                </span>
                <Badge tone="neutral">{t("settings", "private")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <Folder size={16} />
                </span>
                <span>
                  <strong>Daily Dose Public Menu/</strong>
                  <small>{t("settings", "publicFolder")}</small>
                </span>
                <Badge tone="success">{t("settings", "publicRead")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileJson2 size={15} />
                </span>
                <span>
                  <strong>published-menu.json</strong>
                  <small>{t("settings", "publishedFile")}</small>
                </span>
                <Badge tone="success">{t("settings", "publicRead")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <FileArchive size={15} />
                </span>
                <span>
                  <strong>manifest.json</strong>
                  <small>{t("settings", "manifestFile")}</small>
                </span>
                <Badge tone="success">{t("settings", "publicRead")}</Badge>
              </div>
              <div className="admin-drive-file">
                <span>
                  <ImageIcon size={15} />
                </span>
                <span>
                  <strong>assets/</strong>
                  <small>{t("settings", "assetsFolder")}</small>
                </span>
                <Badge tone="success">{t("settings", "publicRead")}</Badge>
              </div>
              </div>
            ) : (
              <Callout tone="warning" title={t("settings", "notCreatedTitle")}>
                {t("settings", "notCreatedBody")}
              </Callout>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title={t("settings", "bootstrapTitle")}
              description={t("settings", "bootstrapDesc")}
              action={
                environmentMatches ? (
                  <Badge tone="success">
                    <ShieldCheck size={12} />
                    {t("settings", "envMatches")}
                  </Badge>
                ) : null
              }
            />
            <Callout tone="info" title={t("settings", "stableTitle")}>
              {t("settings", "stableBody")}
            </Callout>
            <div className="admin-file-id-stack">
              <div className="admin-file-id-box">
                <span>
                  <small>{t("settings", "folderLink")}</small>
                  <code>
                    {publishedFolderUrl || t("settings", "notConfigured")}
                  </code>
                </span>
                <div className="admin-file-id-actions">
                  <IconButton
                    label={
                      copied === "folder"
                        ? t("common", "copied")
                        : t("settings", "copyFolderLink")
                    }
                    onClick={() =>
                      void copyFileId(publishedFolderUrl, "folder")
                    }
                    disabled={!publishedFolderUrl}
                  >
                    {copied === "folder" ? (
                      <Check size={15} />
                    ) : (
                      <Link2 size={15} />
                    )}
                  </IconButton>
                </div>
              </div>
              <div className="admin-file-id-box">
                <span>
                  <small>{t("settings", "menuFileId")}</small>
                  <code>{publishedFileId || t("settings", "notConfigured")}</code>
                </span>
                <IconButton
                  label={
                    copied === "json"
                      ? t("common", "copied")
                      : t("settings", "copyFileId")
                  }
                  onClick={() => void copyFileId(publishedFileId, "json")}
                  disabled={!publishedFileId}
                >
                  {copied === "json" ? <Check size={15} /> : <Copy size={15} />}
                </IconButton>
              </div>
            </div>
            <div className="admin-steps">
              <div className="admin-step">
                <div>
                  <strong>{t("settings", "stepCopy")}</strong>
                  <p>{t("settings", "stepCopyBody")}</p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>{t("settings", "stepVercel")}</strong>
                  <p>{t("settings", "stepVercelBody")}</p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>{t("settings", "stepEnv")}</strong>
                  <p>
                    Set{" "}
                    <code className="admin-code">DATA_DRIVE_LINK</code> to the
                    copied folder link, and{" "}
                    <code className="admin-code">
                      GOOGLE_DRIVE_PUBLIC_API_KEY
                    </code>{" "}
                    to a Drive-restricted API key so the site can read the
                    folder.
                  </p>
                </div>
              </div>
              <div className="admin-step">
                <div>
                  <strong>{t("settings", "stepRedeploy")}</strong>
                  <p>{t("settings", "stepRedeployBody")}</p>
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
                {t("settings", "openVercel")}
                <ExternalLink size={14} />
              </a>
            </div>
          </Panel>
        </div>

        <aside
          className="admin-section-stack"
          aria-label={t("settings", "helpAside")}
        >
          <Panel>
            <PanelHeader
              title={t("settings", "security")}
              action={<KeyRound size={17} />}
            />
            <div className="admin-security-list">
              {[
                t("settings", "security1"),
                t("settings", "security2"),
                t("settings", "security3"),
                t("settings", "security4"),
                t("settings", "security5"),
              ].map((item) => (
                <div key={item}>
                  <Check size={13} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title={t("settings", "troubleshooting")} />
            <div className="admin-troubleshooting">
              <details>
                <summary>{t("settings", "troubleRevoked")}</summary>
                <p>{t("settings", "troubleRevokedBody")}</p>
              </details>
              <details>
                <summary>{t("settings", "troublePrivate")}</summary>
                <p>{t("settings", "troublePrivateBody")}</p>
              </details>
              <details>
                <summary>{t("settings", "troubleInvalid")}</summary>
                <p>{t("settings", "troubleInvalidBody")}</p>
              </details>
              <details>
                <summary>{t("settings", "troubleQuota")}</summary>
                <p>{t("settings", "troubleQuotaBody")}</p>
              </details>
            </div>
          </Panel>

        </aside>
      </div>

    </>
  );
}
