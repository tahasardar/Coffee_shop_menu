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
import {
  Badge,
  Button,
  Callout,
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
    return { title: "Review appearance", href: "/admin/appearance" };
  }
  if (path.startsWith("business")) {
    return { title: "Complete business profile", href: "/admin/business" };
  }
  if (path.startsWith("categories")) {
    return { title: "Fix category details", href: "/admin/categories" };
  }
  if (path.startsWith("items")) {
    return { title: "Fix menu item details", href: "/admin/items" };
  }
  return { title: "Review menu data", href: "/admin" };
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
        title: destination.title,
        description: issue.message,
        href: destination.href,
      };
    });
    if (!draft.categories.some((category) => category.isVisible)) {
      issues.push({
        key: "visible-category",
        title: "Show at least one category",
        description: "A public menu needs a visible category.",
        href: "/admin/categories",
      });
    }
    if (!draft.items.some((item) => item.isVisible)) {
      issues.push({
        key: "visible-item",
        title: "Show at least one menu item",
        description: "A public menu needs an item guests can see.",
        href: "/admin/items",
      });
    }
    if (driveStatus !== "connected" || !driveConfigured) {
      issues.push({
        key: "drive",
        title:
          driveStatus === "connected"
            ? "Create Google Drive workspace"
            : "Reconnect Google Drive",
        description:
          driveStatus === "connected"
            ? "First-time setup creates the public menu folder."
            : "Publishing needs permission to update the public menu folder.",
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
      toast.error(
        "Clipboard access was blocked. Select and copy the folder link.",
      );
    }
  }

  if (result.state === "success") {
    return (
      <>
        <PageHeader
          eyebrow="Published"
          title="Your menu is live"
          description="The public menu folder was safely updated, and customers can now see your latest menu."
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
              Revision {result.revision} published
            </motion.h2>
            <p>
              Published{" "}
              {new Intl.DateTimeFormat("en", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(result.publishedAt))}
              . The public menu folder link did not change.
            </p>
            <div className="admin-file-id-box">
              <span>
                <small>Public menu folder link</small>
                <code>
                  {publishedFolderUrl || "Not created or configured yet"}
                </code>
              </span>
              <Button
                variant="secondary"
                size="small"
                onClick={() => void copyFolderLink()}
                disabled={!publishedFolderUrl}
              >
                {folderLinkCopied ? <Check size={14} /> : <Copy size={14} />}
                {folderLinkCopied ? "Copied" : "Copy folder link"}
              </Button>
            </div>
            <div className="admin-page-actions" style={{ justifyContent: "center" }}>
              <Link
                href="/"
                target="_blank"
                className="admin-button admin-button--primary"
              >
                <Eye size={16} />
                View live menu
              </Link>
              <Button variant="secondary" onClick={() => setResult({ state: "idle" })}>
                Continue editing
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
        eyebrow="Publishing"
        title="Review and publish"
        description="Run a final safety check, then update the public menu folder. Your last valid menu stays live if anything fails."
        actions={
          publishedRevision ? (
            <Badge tone={hasUnpublishedChanges ? "warning" : "success"} dot>
              {hasUnpublishedChanges ? "Unpublished changes" : "Published"}
            </Badge>
          ) : (
            <Badge tone="neutral" dot>
              Never published
            </Badge>
          )
        }
      />

      {result.state === "error" ? (
        <Callout tone="danger" title="Publishing did not finish">
          {result.message} Your previous live menu is still intact.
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
                  ? "Ready to share your updates?"
                  : "Your menu is already up to date"
                : "Ready for your first publish?"}
            </h2>
            <p>
              Publishing sends {visibleCategories} visible{" "}
              {visibleCategories === 1 ? "category" : "categories"} and{" "}
              {visibleItems} visible {visibleItems === 1 ? "item" : "items"} to
              the customer menu. {hiddenItems} hidden{" "}
              {hiddenItems === 1 ? "item stays" : "items stay"} private.
            </p>
            <Button
              className="admin-publish-button"
              disabled={!canPublish}
              onClick={() => void handlePublish()}
            >
              {publishing ? (
                <>
                  <RefreshCw size={16} className="admin-upload-spinner" />
                  Publishing…
                </>
              ) : (
                <>
                  <Send size={16} />
                  Publish menu
                </>
              )}
            </Button>
            {!canPublish && !publishing ? (
              <span className="admin-subtle" style={{ marginTop: 10 }}>
                Resolve the checks listed beside this panel to continue.
              </span>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader
              title="What publishing does"
              description="A predictable, failure-safe update to your customer menu."
            />
            <div className="admin-publish-process">
              {[
                {
                  icon: ShieldCheck,
                  title: "Validates the complete draft",
                  copy: "Checks relationships, prices, translations, links, and image references.",
                },
                {
                  icon: FileArchive,
                  title: "Removes private information",
                  copy: "Builds published-menu.json from an explicit allowlist, so hidden content and administrator details stay private.",
                },
                {
                  icon: CloudUpload,
                  title: "Updates the stable public files",
                  copy: "published-menu.json is replaced in place and manifest.json is refreshed so readers can verify the folder.",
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
          aria-label="Pre-publish checks"
        >
          <Panel>
            <PanelHeader
              title="Pre-publish checks"
              action={
                issueViews.length ? (
                  <Badge tone="danger">{issueViews.length} to fix</Badge>
                ) : (
                  <Badge tone="success">
                    <Check size={12} /> All passed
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
                    ["Business profile", "Required identity fields are valid."],
                    ["Menu structure", "Categories and item links are valid."],
                    ["Privacy", "Hidden and private fields will be removed."],
                    ["Google Drive", "Public menu folder is ready to update."],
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
            <PanelHeader title="Current live version" />
            <div className="admin-live-version">
              <div>
                <strong>{publishedRevision ? `Revision ${publishedRevision}` : "Not published"}</strong>
                <Badge tone={publishedRevision ? "success" : "neutral"}>
                  {publishedRevision ? "Live" : "Draft only"}
                </Badge>
              </div>
              <p>
                {lastPublishedAt
                  ? `Published ${new Intl.DateTimeFormat("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(lastPublishedAt)}`
                  : "Publish once to create the customer-facing version."}
              </p>
              <div className="admin-file-id-box">
                <span>
                  <small>Public menu folder link</small>
                  <code>
                    {publishedFolderUrl || "Not created or configured yet"}
                  </code>
                </span>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => void copyFolderLink()}
                  disabled={!publishedFolderUrl}
                >
                  {folderLinkCopied ? <Check size={14} /> : <Copy size={14} />}
                  {folderLinkCopied ? "Copied" : "Copy folder link"}
                </Button>
              </div>
              {publishedRevision ? (
                <Link href="/" target="_blank">
                  Open live menu <ArrowRight size={13} />
                </Link>
              ) : null}
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
