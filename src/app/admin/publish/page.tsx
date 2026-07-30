"use client";

import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  Copy,
  Eye,
  FileArchive,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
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

type PublishIssueView = {
  key: string;
  title: string;
  description: string;
  href: string;
};

function issueDestination(path: string) {
  if (path.startsWith("business.theme")) {
    return { key: "destAppearance", href: "/admin/appearance" } as const;
  }
  if (path.startsWith("business")) {
    return { key: "destBusiness", href: "/admin/business" } as const;
  }
  if (path.startsWith("categories")) {
    return { key: "destCategories", href: "/admin/categories" } as const;
  }
  if (path.startsWith("items")) {
    return { key: "destItems", href: "/admin/items" } as const;
  }
  return { key: "destMenu", href: "/admin" } as const;
}

export default function PublishPage() {
  const {
    draft,
    driveStatus,
    driveConfigured,
    hasUnpublishedChanges,
    publishedRevision,
    publishedFolderUrl,
    lastPublishedAt,
    publishing,
    validateForPublish,
    publishDraft,
  } = useAdminEditor();
  const { t, locale } = useLocale();
  const longDateFormat = new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const [result, setResult] = useState<
    | { state: "idle" }
    | { state: "success"; revision: number; publishedAt: string }
    | { state: "error"; message: string }
  >({ state: "idle" });
  const [folderLinkCopied, setFolderLinkCopied] = useState(false);

  const schemaIssues = validateForPublish();
  const issueViews = useMemo(() => {
    const issues: PublishIssueView[] = schemaIssues.map((issue, index) => {
      const destination = issueDestination(issue.path);
      return {
        key: `${issue.path}-${index}`,
        title: t("publish", destination.key),
        description: issue.message,
        href: destination.href,
      };
    });
    if (!draft.categories.some((category) => category.isVisible)) {
      issues.push({
        key: "visible-category",
        title: t("publish", "issueCategory"),
        description: t("publish", "issueCategoryDesc"),
        href: "/admin/categories",
      });
    }
    if (!draft.items.some((item) => item.isVisible)) {
      issues.push({
        key: "visible-item",
        title: t("publish", "issueItem"),
        description: t("publish", "issueItemDesc"),
        href: "/admin/items",
      });
    }
    if (driveStatus !== "connected" || !driveConfigured) {
      issues.push({
        key: "drive",
        title:
          driveStatus === "connected"
            ? t("publish", "issueDrive")
            : t("publish", "issueDriveReconnect"),
        description:
          driveStatus === "connected"
            ? t("publish", "issueDriveSetupDesc")
            : t("publish", "issueDriveReconnectDesc"),
        href: "/admin/settings",
      });
    }
    return Array.from(
      new Map(issues.map((issue) => [issue.key, issue])).values(),
    );
  }, [
    draft.categories,
    draft.items,
    driveConfigured,
    driveStatus,
    schemaIssues,
    t,
  ]);

  const canPublish = issueViews.length === 0 && !publishing;
  const visibleCategories = draft.categories.filter(
    (category) => category.isVisible,
  ).length;
  const visibleItems = draft.items.filter((item) => item.isVisible).length;
  const hiddenItems = draft.items.length - visibleItems;

  async function handlePublish() {
    setResult({ state: "idle" });
    const publishResult = await publishDraft();
    if (publishResult.ok) {
      setResult({
        state: "success",
        revision: publishResult.revision,
        publishedAt: publishResult.publishedAt,
      });
    } else {
      setResult({ state: "error", message: publishResult.message });
    }
  }

  async function copyFolderLink() {
    if (!publishedFolderUrl) return;
    try {
      await navigator.clipboard.writeText(publishedFolderUrl);
      setFolderLinkCopied(true);
      window.setTimeout(() => setFolderLinkCopied(false), 1600);
    } catch {
      toast.error(t("publish", "clipboardBlocked"));
    }
  }

  if (result.state === "success") {
    return (
      <>
        <PageHeader
          eyebrow={t("publish", "successEyebrow")}
          title={t("publish", "successTitle")}
          description={t("publish", "successDesc")}
        />
        <Panel className="admin-publish-success">
          <div>
            <motion.div
              className="admin-success-ring"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
            >
              <motion.div
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
              >
                <Check size={34} strokeWidth={2.4} />
              </motion.div>
            </motion.div>
            <motion.h2
              initial={{ opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 }}
            >
              {t("publish", "revisionPublished", { revision: result.revision })}
            </motion.h2>
            <p>
              {t("publish", "publishedOn", {
                date: longDateFormat.format(new Date(result.publishedAt)),
              })}
            </p>
            <div className="admin-file-id-box">
              <span>
                <small>{t("publish", "folderLink")}</small>
                <code>
                  {publishedFolderUrl || t("publish", "notConfigured")}
                </code>
              </span>
              <IconButton
                label={
                  folderLinkCopied
                    ? t("common", "copied")
                    : t("publish", "copyFolderLink")
                }
                onClick={() => void copyFolderLink()}
                disabled={!publishedFolderUrl}
              >
                {folderLinkCopied ? <Check size={15} /> : <Copy size={15} />}
              </IconButton>
            </div>
            <div className="admin-page-actions" style={{ justifyContent: "center" }}>
              <Link
                href="/"
                target="_blank"
                className="admin-button admin-button--primary"
              >
                <Eye size={16} />
                {t("publish", "viewLiveMenu")}
              </Link>
              <Button variant="secondary" onClick={() => setResult({ state: "idle" })}>
                {t("publish", "continueEditing")}
              </Button>
            </div>
          </div>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={t("publish", "eyebrow")}
        title={t("publish", "title")}
        description={t("publish", "description")}
        actions={
          publishedRevision ? (
            <Badge tone={hasUnpublishedChanges ? "warning" : "success"} dot>
              {hasUnpublishedChanges
                ? t("publish", "unpublishedChanges")
                : t("publish", "published")}
            </Badge>
          ) : (
            <Badge tone="neutral" dot>
              {t("publish", "neverPublished")}
            </Badge>
          )
        }
      />

      {result.state === "error" ? (
        <Callout tone="danger" title={t("publish", "failedTitle")}>
          {result.message} {t("publish", "failedSuffix")}
        </Callout>
      ) : null}

      <div
        className="admin-publish-layout"
        style={{ marginTop: result.state === "error" ? 14 : 0 }}
      >
        <div className="admin-section-stack">
          <Panel className="admin-publish-hero">
            <div className="admin-publish-icon">
              <CloudUpload size={29} />
            </div>
            <h2>
              {publishedRevision
                ? hasUnpublishedChanges
                  ? t("publish", "heroUpdates")
                  : t("publish", "heroUpToDate")
                : t("publish", "heroFirst")}
            </h2>
            <p>
              {t("publish", "heroSummary", {
                categories: visibleCategories,
                items: visibleItems,
                hidden: hiddenItems,
              })}
            </p>
            <Button
              className="admin-publish-button"
              disabled={!canPublish}
              onClick={() => void handlePublish()}
            >
              {publishing ? (
                <>
                  <RefreshCw size={16} className="admin-upload-spinner" />
                  {t("publish", "publishing")}
                </>
              ) : (
                <>
                  <Send size={16} />
                  {t("publish", "publishMenu")}
                </>
              )}
            </Button>
            {!canPublish && !publishing ? (
              <span className="admin-subtle" style={{ marginTop: 10 }}>
                {t("publish", "resolveChecks")}
              </span>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader
              title={t("publish", "whatItDoes")}
              description={t("publish", "whatItDoesDesc")}
            />
            <div className="admin-publish-process">
              {[
                {
                  icon: ShieldCheck,
                  title: t("publish", "stepValidate"),
                  copy: t("publish", "stepValidateCopy"),
                },
                {
                  icon: FileArchive,
                  title: t("publish", "stepPrivate"),
                  copy: t("publish", "stepPrivateCopy"),
                },
                {
                  icon: CloudUpload,
                  title: t("publish", "stepUpdate"),
                  copy: t("publish", "stepUpdateCopy"),
                },
              ].map(({ icon: Icon, title, copy }) => (
                <div className="admin-publish-process__item" key={title}>
                  <span>
                    <Icon size={17} />
                  </span>
                  <div>
                    <strong>{title}</strong>
                    <p>{copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <aside
          className="admin-section-stack"
          aria-label={t("publish", "checksAside")}
        >
          <Panel>
            <PanelHeader
              title={t("publish", "checksTitle")}
              action={
                issueViews.length ? (
                  <Badge tone="danger">
                    {t("publish", "toFix", { count: issueViews.length })}
                  </Badge>
                ) : (
                  <Badge tone="success">
                    <Check size={12} /> {t("publish", "allPassed")}
                  </Badge>
                )
              }
            />
            <div className="admin-validation-list">
              {issueViews.length ? (
                issueViews.map((issue) => (
                  <Link
                    href={issue.href}
                    className="admin-validation-item is-error"
                    key={issue.key}
                  >
                    <span>
                      <AlertTriangle size={12} />
                    </span>
                    <span>
                      <strong>{issue.title}</strong>
                      <small>{issue.description}</small>
                    </span>
                    <ChevronRight size={14} />
                  </Link>
                ))
              ) : (
                <>
                  {[
                    [t("publish", "okBusiness"), t("publish", "okBusinessDesc")],
                    [t("publish", "okStructure"), t("publish", "okStructureDesc")],
                    [t("publish", "okPrivacy"), t("publish", "okPrivacyDesc")],
                    [t("publish", "okDrive"), t("publish", "okDriveDesc")],
                  ].map(([title, description]) => (
                    <div className="admin-validation-item" key={title}>
                      <span>
                        <Check size={12} />
                      </span>
                      <span>
                        <strong>{title}</strong>
                        <small>{description}</small>
                      </span>
                      <CheckCircle2 size={14} />
                    </div>
                  ))}
                </>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title={t("publish", "currentVersion")} />
            <div className="admin-live-version">
              <div>
                <strong>
                  {publishedRevision
                    ? t("publish", "revisionN", { revision: publishedRevision })
                    : t("publish", "notPublished")}
                </strong>
                <Badge tone={publishedRevision ? "success" : "neutral"}>
                  {publishedRevision
                    ? t("publish", "live")
                    : t("publish", "draftOnly")}
                </Badge>
              </div>
              <p>
                {lastPublishedAt
                  ? t("publish", "publishedOn", {
                      date: longDateFormat.format(lastPublishedAt),
                    })
                  : t("publish", "publishOnce")}
              </p>
              <div className="admin-file-id-box">
                <span>
                  <small>{t("publish", "folderLink")}</small>
                  <code>
                    {publishedFolderUrl || t("publish", "notConfigured")}
                  </code>
                </span>
                <IconButton
                label={
                  folderLinkCopied
                    ? t("common", "copied")
                    : t("publish", "copyFolderLink")
                }
                onClick={() => void copyFolderLink()}
                disabled={!publishedFolderUrl}
              >
                {folderLinkCopied ? <Check size={15} /> : <Copy size={15} />}
              </IconButton>
              </div>
              {publishedRevision ? (
                <Link href="/" target="_blank">
                  {t("publish", "openLiveMenu")} <ArrowRight size={13} />
                </Link>
              ) : null}
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
