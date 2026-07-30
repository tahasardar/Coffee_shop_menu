"use client";

import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  Circle,
  Clock3,
  EyeOff,
  ImageIcon,
  Layers3,
  PackageCheck,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { useAdminEditor } from "@/components/admin/editor-context";
import {
  Badge,
  Button,
  PageHeader,
  Panel,
  PanelHeader,
} from "@/components/admin/ui";

function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: number | string;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <article className="admin-stat-card">
      <div className="admin-stat-card__heading">
        <span>{label}</span>
        <span className="admin-stat-card__icon">{icon}</span>
      </div>
      <strong>{value}</strong>
      <footer>{detail}</footer>
    </article>
  );
}

export default function AdminOverviewPage() {
  const {
    draft,
    driveStatus,
    driveConfigured,
    saveState,
    hasUnpublishedChanges,
    publishedRevision,
    lastPublishedAt,
  } = useAdminEditor();
  const locale = draft.business.defaultLanguage;
  const businessName =
    draft.business.name[locale] || Object.values(draft.business.name)[0] || "Your café";
  const visibleCategories = draft.categories.filter(
    (category) => category.isVisible,
  ).length;
  const visibleItems = draft.items.filter((item) => item.isVisible).length;
  const soldOutItems = draft.items.filter(
    (item) => item.isVisible && !item.isAvailable,
  ).length;
  const hiddenItems = draft.items.length - visibleItems;
  const profileComplete = Boolean(
    businessName &&
      draft.business.shortDescription[locale] &&
      (draft.business.coverUrl || draft.business.coverFileId),
  );
  const menuReady =
    visibleCategories > 0 && visibleItems > 0 && soldOutItems < visibleItems;

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title={`Good to see you, ${businessName}`}
        description="Your menu is in good shape. Review what has changed, keep availability current, and publish when you are ready."
        actions={
          <>
            <Button variant="secondary" onClick={() => window.open("/admin/preview", "_self")}>
              <Sparkles size={16} />
              Preview draft
            </Button>
            <Button onClick={() => window.open("/admin/publish", "_self")}>
              <Send size={16} />
              Publish menu
            </Button>
          </>
        }
      />

      <div className="admin-stats">
        <StatCard
          label="Categories"
          value={draft.categories.length}
          detail={`${visibleCategories} visible on your menu`}
          icon={<Layers3 size={16} />}
        />
        <StatCard
          label="Menu items"
          value={draft.items.length}
          detail={`${visibleItems} visible · ${hiddenItems} hidden`}
          icon={<ShoppingBag size={16} />}
        />
        <StatCard
          label="Sold out"
          value={soldOutItems}
          detail={
            soldOutItems === 0 ? "Everything is available" : "Marked for customers"
          }
          icon={<PackageCheck size={16} />}
        />
        <StatCard
          label="Live revision"
          value={publishedRevision || "—"}
          detail={
            lastPublishedAt
              ? `Published ${new Intl.DateTimeFormat("en", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                }).format(lastPublishedAt)}`
              : "This menu has not been published"
          }
          icon={<Send size={16} />}
        />
      </div>

      <div className="admin-dashboard-grid">
        <Panel>
          <PanelHeader
            title="Quick actions"
            description="The most common menu tasks, one click away."
          />
          <div className="admin-quick-actions">
            <Link href="/admin/items?new=1" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <Plus size={17} />
              </span>
              <span>
                <strong>Add an item</strong>
                <small>Create a new menu listing</small>
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link href="/admin/business" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <Building2 size={17} />
              </span>
              <span>
                <strong>Update profile</strong>
                <small>Hours, details, and contact links</small>
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link href="/admin/appearance" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <ImageIcon size={17} />
              </span>
              <span>
                <strong>Change the look</strong>
                <small>Theme and brand colors</small>
              </span>
              <ArrowRight size={15} />
            </Link>
          </div>

          <hr className="admin-divider" />

          <PanelHeader
            title="Launch checklist"
            description="Complete these essentials before sharing your menu."
            action={
              menuReady && profileComplete ? (
                <Badge tone="success" dot>
                  Ready
                </Badge>
              ) : (
                <Badge tone="warning" dot>
                  In progress
                </Badge>
              )
            }
          />
          <div className="admin-checklist">
            {[
              {
                complete: profileComplete,
                title: "Complete your business profile",
                copy: "Add a cover, description, location, and opening hours.",
                href: "/admin/business",
              },
              {
                complete: draft.categories.length > 0,
                title: "Organize menu categories",
                copy: "Keep sections focused and easy to scan.",
                href: "/admin/categories",
              },
              {
                complete: draft.items.length > 0,
                title: "Add menu items",
                copy: "Include prices, descriptions, and appetizing photos.",
                href: "/admin/items",
              },
              {
                complete: driveStatus === "connected" && driveConfigured,
                title: "Connect Google Drive",
                copy: "Your private drafts and public menu stay in your Drive.",
                href: "/admin/settings",
              },
            ].map((item) => (
              <div
                key={item.title}
                className={`admin-checklist__item ${item.complete ? "is-complete" : ""}`}
              >
                <span className="admin-checklist__status">
                  {item.complete ? <Check size={14} /> : <Circle size={11} />}
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.copy}</p>
                </div>
                <Link href={item.href}>
                  {item.complete ? "Review" : "Set up"}
                </Link>
              </div>
            ))}
          </div>
        </Panel>

        <div className="admin-section-stack">
          <Panel>
            <PanelHeader
              title="Menu status"
              action={
                hasUnpublishedChanges ? (
                  <Badge tone="warning" dot>
                    Draft changes
                  </Badge>
                ) : publishedRevision ? (
                  <Badge tone="success" dot>
                    Published
                  </Badge>
                ) : (
                  <Badge tone="neutral" dot>
                    Never published
                  </Badge>
                )
              }
            />
            <div className="admin-callout admin-callout--success">
              <Check size={18} />
              <div>
                <strong>Your live menu is safe</strong>
                <div>
                  Draft edits never appear to customers until you publish them.
                </div>
              </div>
            </div>
            <div className="admin-form-footer">
              <Link href="/admin/publish" className="admin-button admin-button--primary admin-button--small">
                Review and publish
                <ArrowRight size={14} />
              </Link>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Recent activity" />
            <div className="admin-activity">
              <div className="admin-activity__item">
                <span className="admin-activity__icon">
                  <Clock3 size={15} />
                </span>
                <div>
                  <p>
                    {saveState === "saving"
                      ? "Saving your latest draft changes"
                      : saveState === "error"
                        ? "A draft save needs your attention"
                        : "Draft is safely stored"}
                  </p>
                  <time>Current session</time>
                </div>
              </div>
              {lastPublishedAt ? (
                <div className="admin-activity__item">
                  <span className="admin-activity__icon">
                    <Send size={15} />
                  </span>
                  <div>
                    <p>Menu revision {publishedRevision} went live</p>
                    <time>
                      {new Intl.DateTimeFormat("en", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(lastPublishedAt)}
                    </time>
                  </div>
                </div>
              ) : null}
              {hiddenItems > 0 ? (
                <div className="admin-activity__item">
                  <span className="admin-activity__icon">
                    <EyeOff size={15} />
                  </span>
                  <div>
                    <p>
                      {hiddenItems} hidden {hiddenItems === 1 ? "item is" : "items are"} kept in your
                      draft
                    </p>
                    <time>Private to administrators</time>
                  </div>
                </div>
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
