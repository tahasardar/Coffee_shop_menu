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
import { intlLocale, useLocale } from "@/lib/i18n/context";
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
  const { t, locale: uiLocale } = useLocale();
  // Content follows the interface language, so the field you see is the
  // translation you are editing.
  const locale = uiLocale;
  const dateFormat = new Intl.DateTimeFormat(intlLocale(uiLocale), {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const businessName =
    draft.business.name[locale] ||
    Object.values(draft.business.name)[0] ||
    t("overview", "fallbackName");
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
        eyebrow={t("overview", "eyebrow")}
        title={t("overview", "greeting", { name: businessName })}
        description={t("overview", "description")}
        actions={
          <>
            <Button variant="secondary" onClick={() => window.open("/admin/preview", "_self")}>
              <Sparkles size={16} />
              {t("overview", "previewDraft")}
            </Button>
            <Button onClick={() => window.open("/admin/publish", "_self")}>
              <Send size={16} />
              {t("overview", "publishMenu")}
            </Button>
          </>
        }
      />

      <div className="admin-stats">
        <StatCard
          label={t("overview", "categories")}
          value={draft.categories.length}
          detail={t("overview", "categoriesDetail", {
            count: visibleCategories,
          })}
          icon={<Layers3 size={16} />}
        />
        <StatCard
          label={t("overview", "items")}
          value={draft.items.length}
          detail={t("overview", "itemsDetail", {
            visible: visibleItems,
            hidden: hiddenItems,
          })}
          icon={<ShoppingBag size={16} />}
        />
        <StatCard
          label={t("overview", "soldOut")}
          value={soldOutItems}
          detail={
            soldOutItems === 0
              ? t("overview", "allAvailable")
              : t("overview", "markedForCustomers")
          }
          icon={<PackageCheck size={16} />}
        />
        <StatCard
          label={t("overview", "liveRevision")}
          value={publishedRevision || "—"}
          detail={
            lastPublishedAt
              ? t("overview", "publishedOn", {
                  date: dateFormat.format(lastPublishedAt),
                })
              : t("overview", "neverPublishedDetail")
          }
          icon={<Send size={16} />}
        />
      </div>

      <div className="admin-dashboard-grid">
        <Panel>
          <PanelHeader
            title={t("overview", "quickActions")}
            description={t("overview", "quickActionsDesc")}
          />
          <div className="admin-quick-actions">
            <Link href="/admin/items?new=1" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <Plus size={17} />
              </span>
              <span>
                <strong>{t("overview", "addItem")}</strong>
                <small>{t("overview", "addItemDesc")}</small>
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link href="/admin/business" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <Building2 size={17} />
              </span>
              <span>
                <strong>{t("overview", "updateProfile")}</strong>
                <small>{t("overview", "updateProfileDesc")}</small>
              </span>
              <ArrowRight size={15} />
            </Link>
            <Link href="/admin/appearance" className="admin-quick-action">
              <span className="admin-quick-action__icon">
                <ImageIcon size={17} />
              </span>
              <span>
                <strong>{t("overview", "changeLook")}</strong>
                <small>{t("overview", "changeLookDesc")}</small>
              </span>
              <ArrowRight size={15} />
            </Link>
          </div>

          <hr className="admin-divider" />

          <PanelHeader
            title={t("overview", "checklist")}
            description={t("overview", "checklistDesc")}
            action={
              menuReady && profileComplete ? (
                <Badge tone="success" dot>
                  {t("overview", "ready")}
                </Badge>
              ) : (
                <Badge tone="warning" dot>
                  {t("overview", "inProgress")}
                </Badge>
              )
            }
          />
          <div className="admin-checklist">
            {[
              {
                complete: profileComplete,
                title: t("overview", "taskProfile"),
                copy: t("overview", "taskProfileCopy"),
                href: "/admin/business",
              },
              {
                complete: draft.categories.length > 0,
                title: t("overview", "taskCategories"),
                copy: t("overview", "taskCategoriesCopy"),
                href: "/admin/categories",
              },
              {
                complete: draft.items.length > 0,
                title: t("overview", "taskItems"),
                copy: t("overview", "taskItemsCopy"),
                href: "/admin/items",
              },
              {
                complete: driveStatus === "connected" && driveConfigured,
                title: t("overview", "taskDrive"),
                copy: t("overview", "taskDriveCopy"),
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
                  {item.complete ? t("overview", "review") : t("overview", "setUp")}
                </Link>
              </div>
            ))}
          </div>
        </Panel>

        <div className="admin-section-stack">
          <Panel>
            <PanelHeader
              title={t("overview", "menuStatus")}
              action={
                hasUnpublishedChanges ? (
                  <Badge tone="warning" dot>
                    {t("overview", "draftChanges")}
                  </Badge>
                ) : publishedRevision ? (
                  <Badge tone="success" dot>
                    {t("overview", "published")}
                  </Badge>
                ) : (
                  <Badge tone="neutral" dot>
                    {t("overview", "neverPublished")}
                  </Badge>
                )
              }
            />
            <div className="admin-callout admin-callout--success">
              <Check size={18} />
              <div>
                <strong>{t("overview", "liveSafe")}</strong>
                <div>{t("overview", "liveSafeBody")}</div>
              </div>
            </div>
            <div className="admin-form-footer">
              <Link href="/admin/publish" className="admin-button admin-button--primary admin-button--small">
                {t("overview", "reviewAndPublish")}
                <ArrowRight size={14} />
              </Link>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title={t("overview", "recentActivity")} />
            <div className="admin-activity">
              <div className="admin-activity__item">
                <span className="admin-activity__icon">
                  <Clock3 size={15} />
                </span>
                <div>
                  <p>
                    {saveState === "saving"
                      ? t("overview", "savingDraft")
                      : saveState === "error"
                        ? t("overview", "saveNeedsAttention")
                        : t("overview", "draftStored")}
                  </p>
                  <time>{t("overview", "currentSession")}</time>
                </div>
              </div>
              {lastPublishedAt ? (
                <div className="admin-activity__item">
                  <span className="admin-activity__icon">
                    <Send size={15} />
                  </span>
                  <div>
                    <p>
                      {t("overview", "revisionLive", {
                        revision: publishedRevision,
                      })}
                    </p>
                    <time>
                      {dateFormat.format(lastPublishedAt)}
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
                      {t(
                        "overview",
                        hiddenItems === 1 ? "hiddenKeptOne" : "hiddenKept",
                        { count: hiddenItems },
                      )}
                    </p>
                    <time>{t("overview", "privateToAdmins")}</time>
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
