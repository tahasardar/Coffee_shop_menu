"use client";

import { AlertTriangle, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { useAdminEditor } from "./editor-context";
import { Button, Callout, Panel, PanelHeader } from "./ui";
import { useLocale } from "@/lib/i18n/context";
import {
  parseImageDataUri,
  planPosImport,
  type ImportPlan,
} from "@/lib/menu/pos-import";
import type { MenuDraft } from "@/lib/menu/types";

type Phase =
  | { status: "idle" }
  | { status: "working"; done: number; total: number }
  | { status: "done"; items: number; photoFailures: number }
  | { status: "error"; message: string };

/**
 * Photos are uploaded a few at a time. One at a time makes a hundred-photo
 * import needlessly slow, while a full fan-out would open a hundred concurrent
 * Drive writes and start collecting rate-limit responses.
 */
const UPLOAD_CONCURRENCY = 3;

async function uploadPhoto(
  dataUri: string,
  kind: "category" | "item",
  name: string,
): Promise<string | null> {
  const parsed = parseImageDataUri(dataUri);
  if (!parsed) return null;

  const extension = parsed.mimeType.split("/")[1] === "png" ? "png" : "jpg";
  const body = new FormData();
  body.append(
    "file",
    new File([new Uint8Array(parsed.bytes)], `${name}.${extension}`, {
      type: parsed.mimeType,
    }),
  );
  body.append("kind", kind);

  const response = await fetch("/api/drive/assets", { method: "POST", body });
  if (!response.ok) return null;
  const payload = (await response.json().catch(() => ({}))) as {
    fileId?: string;
  };
  return payload.fileId ?? null;
}

async function runPool<T>(
  jobs: Array<() => Promise<T>>,
  onProgress: (done: number) => void,
): Promise<T[]> {
  const results: T[] = new Array(jobs.length);
  let cursor = 0;
  let done = 0;

  const workers = Array.from(
    { length: Math.min(UPLOAD_CONCURRENCY, jobs.length) },
    async () => {
      while (cursor < jobs.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await jobs[index]();
        done += 1;
        onProgress(done);
      }
    },
  );

  await Promise.all(workers);
  return results;
}

export function PosImportPanel() {
  const { t } = useLocale();
  const { draft, updateDraft, draftUnavailable } = useAdminEditor();
  const categoriesRef = useRef<HTMLInputElement>(null);
  const productsRef = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });

  const analyze = async () => {
    const categoriesFile = categoriesRef.current?.files?.[0];
    const productsFile = productsRef.current?.files?.[0];
    if (!categoriesFile || !productsFile) return;

    setPhase({ status: "idle" });
    try {
      const [categories, products] = await Promise.all([
        categoriesFile.text().then(JSON.parse),
        productsFile.text().then(JSON.parse),
      ]);
      setPlan(
        planPosImport(categories, products, {
          decimalDigits: draft.business.currency.decimalDigits,
          newId: () => crypto.randomUUID(),
        }),
      );
    } catch (error) {
      setPlan(null);
      setPhase({
        status: "error",
        message:
          error instanceof Error ? error.message : "The files could not be read.",
      });
    }
  };

  const runImport = async (mode: "replace" | "append") => {
    if (!plan) return;
    const photoTotal = plan.photoCount;
    setPhase({ status: "working", done: 0, total: photoTotal });

    try {
      // Photos are uploaded before the draft is touched, so a failure part way
      // through leaves the existing menu exactly as it was.
      const photoJobs: Array<() => Promise<void>> = [];
      const categoryFileIds = new Map<string, string>();
      const itemFileIds = new Map<string, string>();
      let photoFailures = 0;

      for (const category of plan.categories) {
        if (!category.image) continue;
        photoJobs.push(async () => {
          const fileId = await uploadPhoto(category.image!, "category", category.name);
          if (fileId) categoryFileIds.set(category.id, fileId);
          else photoFailures += 1;
        });
      }
      for (const item of plan.items) {
        if (!item.image) continue;
        photoJobs.push(async () => {
          const fileId = await uploadPhoto(item.image!, "item", item.name);
          if (fileId) itemFileIds.set(item.id, fileId);
          else photoFailures += 1;
        });
      }

      await runPool(photoJobs, (done) =>
        setPhase({ status: "working", done, total: photoTotal }),
      );

      const localized = (value: string): Record<string, string> =>
        value ? { en: value } : {};

      const importedCategories: MenuDraft["categories"] = plan.categories.map(
        (category) => ({
          id: category.id,
          name: { en: category.name },
          description: localized(category.description),
          imageFileId: categoryFileIds.get(category.id) ?? null,
          sortOrder: category.sortOrder,
          isVisible: category.isVisible,
        }),
      );
      const importedItems: MenuDraft["items"] = plan.items.map((item) => ({
        id: item.id,
        categoryId: item.categoryId,
        name: { en: item.name },
        shortDescription: {},
        fullDescription: {},
        price: item.price,
        imageFileId: itemFileIds.get(item.id) ?? null,
        galleryFileIds: [],
        galleryUrls: [],
        tags: [],
        dietaryLabels: [],
        allergens: [],
        variations: [],
        addOns: [],
        isAvailable: true,
        isFeatured: false,
        sortOrder: item.sortOrder,
        isVisible: item.isVisible,
      }));

      updateDraft((current) => {
        const offset = mode === "append" ? current.categories.length : 0;
        return {
          ...current,
          categories:
            mode === "replace"
              ? importedCategories
              : [
                  ...current.categories,
                  ...importedCategories.map((category) => ({
                    ...category,
                    sortOrder: category.sortOrder + offset,
                  })),
                ],
          items:
            mode === "replace"
              ? importedItems
              : [...current.items, ...importedItems],
        };
      });

      setPhase({ status: "done", items: importedItems.length, photoFailures });
    } catch (error) {
      setPhase({
        status: "error",
        message:
          error instanceof Error ? error.message : "The import did not finish.",
      });
    }
  };

  const busy = phase.status === "working";

  return (
    <Panel>
      <PanelHeader
        title={t("posImport", "title")}
        description={t("posImport", "description")}
        action={<Upload size={17} />}
      />

      {/*
        An import merges into whatever the editor is holding. While the saved
        menu cannot be read that is the bundled sample, so importing here would
        risk pushing demo content over a good draft.
      */}
      {draftUnavailable ? (
        <div style={{ marginTop: 13 }}>
          <Callout tone="danger" title={t("posImport", "blockedTitle")}>
            {t("posImport", "blockedBody")}
          </Callout>
        </div>
      ) : null}

      <div className="admin-import-files" hidden={draftUnavailable}>
        <label>
          <span>{t("posImport", "categoriesFile")}</span>
          <input
            ref={categoriesRef}
            type="file"
            accept="application/json,.json"
            onChange={() => void analyze()}
            disabled={busy}
          />
        </label>
        <label>
          <span>{t("posImport", "productsFile")}</span>
          <input
            ref={productsRef}
            type="file"
            accept="application/json,.json"
            onChange={() => void analyze()}
            disabled={busy}
          />
        </label>
      </div>

      {plan ? (
        <div className="admin-import-summary">
          <strong>
            {t("posImport", "summary", {
              categories: plan.categories.length,
              items: plan.items.length,
              photos: plan.photoCount,
            })}
          </strong>
          {plan.warnings.length > 0 ? (
            <details>
              <summary>
                <AlertTriangle size={13} />
                {t("posImport", "reviewWarnings", {
                  count: plan.warnings.length,
                })}
              </summary>
              <ul>
                {plan.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </details>
          ) : null}
          <div className="admin-import-actions">
            <Button
              variant="primary"
              size="small"
              disabled={busy || plan.items.length === 0}
              onClick={() => void runImport("replace")}
            >
              {busy ? t("posImport", "working") : t("posImport", "replace")}
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={busy || plan.items.length === 0}
              onClick={() => void runImport("append")}
            >
              {t("posImport", "append")}
            </Button>
          </div>
        </div>
      ) : null}

      {phase.status === "working" ? (
        <div style={{ marginTop: 13 }}>
          <Callout tone="info" title={t("posImport", "working")}>
            {t("posImport", "uploading", {
              done: phase.done,
              total: phase.total,
            })}
          </Callout>
        </div>
      ) : null}

      {phase.status === "done" ? (
        <div style={{ marginTop: 13 }}>
          <Callout
            tone="success"
            title={t("posImport", "done", { items: phase.items })}
          >
            {phase.photoFailures > 0
              ? t("posImport", "photoFailures", { count: phase.photoFailures })
              : null}
          </Callout>
        </div>
      ) : null}

      {phase.status === "error" ? (
        <div style={{ marginTop: 13 }}>
          <Callout tone="danger" title={t("posImport", "failed")}>
            {phase.message}
          </Callout>
        </div>
      ) : null}
    </Panel>
  );
}
