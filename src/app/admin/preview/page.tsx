"use client";

import { Monitor, Send, Smartphone, Tablet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PublicMenuExperience } from "@/components/public/menu-experience";
import { sanitizeMenuForPublic } from "@/lib/menu/sanitize";
import { useAdminEditor } from "@/components/admin/editor-context";
import { useLocale } from "@/lib/i18n/context";
import {
  Badge,
  Callout,
  PageHeader,
  SegmentedControl,
} from "@/components/admin/ui";
import "@/styles/public-menu.css";

type Device = "desktop" | "tablet" | "mobile";

export default function PreviewPage() {
  const { draft, publishedRevision, hasUnpublishedChanges } = useAdminEditor();
  const { t } = useLocale();
  const [device, setDevice] = useState<Device>("desktop");
  const previewMenu = useMemo(() => {
    const sanitized = sanitizeMenuForPublic(draft, {
      revision: Math.max(1, publishedRevision + 1),
      publishedAt: draft.updatedAt,
    });
    const privateAssetUrl = (fileId: string | null | undefined) =>
      fileId
        ? `/api/drive/assets/${encodeURIComponent(fileId)}`
        : undefined;

    // The shared public component normally resolves Drive IDs through the public
    // asset route. Draft images are intentionally private, so preview swaps only
    // those references to the authenticated admin asset route.
    return {
      ...sanitized,
      business: {
        ...sanitized.business,
        logoUrl:
          privateAssetUrl(sanitized.business.logoFileId) ??
          sanitized.business.logoUrl,
        logoFileId: null,
        coverUrl:
          privateAssetUrl(sanitized.business.coverFileId) ??
          sanitized.business.coverUrl,
        coverFileId: null,
      },
      categories: sanitized.categories.map((category) => ({
        ...category,
        imageUrl:
          privateAssetUrl(category.imageFileId) ?? category.imageUrl,
        imageFileId: null,
      })),
      items: sanitized.items.map((item) => ({
        ...item,
        imageUrl: privateAssetUrl(item.imageFileId) ?? item.imageUrl,
        imageFileId: null,
        galleryUrls: [
          ...item.galleryFileIds.map(
            (fileId) => `/api/drive/assets/${encodeURIComponent(fileId)}`,
          ),
          ...item.galleryUrls,
        ],
        galleryFileIds: [],
      })),
    };
  }, [draft, publishedRevision]);

  return (
    <>
      <PageHeader
        eyebrow={t("preview", "eyebrow")}
        title={t("preview", "title")}
        description={t("preview", "description")}
        actions={
          <>
            <Badge tone={hasUnpublishedChanges ? "warning" : "success"} dot>
              {hasUnpublishedChanges
                ? t("preview", "draftChanges")
                : t("preview", "matchesLive")}
            </Badge>
            <Link
              href="/admin/publish"
              className="admin-button admin-button--primary"
            >
              <Send size={16} />
              {t("preview", "reviewPublish")}
            </Link>
          </>
        }
      />

      <div className="admin-preview-toolbar">
        <SegmentedControl
          value={device}
          label={t("preview", "deviceSize")}
          options={[
            {
              value: "desktop",
              label: t("preview", "desktop"),
              icon: <Monitor size={14} />,
            },
            {
              value: "tablet",
              label: t("preview", "tablet"),
              icon: <Tablet size={14} />,
            },
            {
              value: "mobile",
              label: t("preview", "mobile"),
              icon: <Smartphone size={14} />,
            },
          ]}
          onChange={setDevice}
        />
        <span className="admin-subtle">
          {device === "desktop"
            ? t("preview", "responsiveWidth")
            : device === "tablet"
              ? t("preview", "tabletViewport")
              : t("preview", "mobileViewport")}
        </span>
      </div>

      <Callout tone="info" title={t("preview", "privateTitle")}>
        {t("preview", "privateBody")}
      </Callout>

      <div className="admin-preview-stage" style={{ marginTop: 14 }}>
        <div
          className={`admin-preview-frame admin-preview-frame--${device} admin-preview-render`}
        >
          <PublicMenuExperience initialMenu={previewMenu} />
        </div>
      </div>
    </>
  );
}
