"use client";

import { Monitor, Send, Smartphone, Tablet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PublicMenuExperience } from "@/components/public/menu-experience";
import { sanitizeMenuForPublic } from "@/lib/menu/sanitize";
import { useAdminEditor } from "@/components/admin/editor-context";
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
        eyebrow="Draft preview"
        title="See what guests will see"
        description="This preview uses the exact public menu component with your private draft sanitized the same way as publishing."
        actions={
          <>
            <Badge tone={hasUnpublishedChanges ? "warning" : "success"} dot>
              {hasUnpublishedChanges ? "Draft changes" : "Matches live"}
            </Badge>
            <Link
              href="/admin/publish"
              className="admin-button admin-button--primary"
            >
              <Send size={16} />
              Review & publish
            </Link>
          </>
        }
      />

      <div className="admin-preview-toolbar">
        <SegmentedControl
          value={device}
          label="Preview device size"
          options={[
            {
              value: "desktop",
              label: "Desktop",
              icon: <Monitor size={14} />,
            },
            {
              value: "tablet",
              label: "Tablet",
              icon: <Tablet size={14} />,
            },
            {
              value: "mobile",
              label: "Mobile",
              icon: <Smartphone size={14} />,
            },
          ]}
          onChange={setDevice}
        />
        <span className="admin-subtle">
          {device === "desktop"
            ? "Responsive width"
            : device === "tablet"
              ? "768 px viewport"
              : "390 px viewport"}
        </span>
      </div>

      <Callout tone="info" title="Preview stays private">
        Hidden categories, hidden items, internal notes, and administrator details
        have already been removed from this view.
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
