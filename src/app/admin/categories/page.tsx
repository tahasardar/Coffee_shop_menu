"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  ImageIcon,
  Layers3,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { DraftCategory } from "@/lib/menu/types";
import { useAdminEditor } from "@/components/admin/editor-context";
import {
  compactLocalizedValue,
  enabledContentLocales,
  LocalizedField,
  localizedValueFrom,
  missingRequiredTranslation,
  type LocalizedValue,
} from "@/components/admin/localized-field";
import { useLocale } from "@/lib/i18n/context";
import { ImageUploader } from "@/components/admin/image-uploader";
import {
  Badge,
  Button,
  Callout,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  PageHeader,
  Panel,
  Toggle,
} from "@/components/admin/ui";

const categoryFormSchema = z.object({
  internalNotes: z.string().trim().max(2_000),
});

type CategoryFormValues = z.infer<typeof categoryFormSchema>;

function CategoryRow({
  category,
  locale,
  itemCount,
  index,
  total,
  onEdit,
  onDelete,
  onVisibilityChange,
  onMove,
}: {
  category: DraftCategory;
  locale: string;
  itemCount: number;
  index: number;
  total: number;
  onEdit: () => void;
  onDelete: () => void;
  onVisibilityChange: (visible: boolean) => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category.id });
  const { t } = useLocale();
  const name =
    category.name[locale] ||
    Object.values(category.name)[0] ||
    t("categories", "untitled");
  const description =
    category.description[locale] || t("categories", "noDescription");
  const imageSource =
    category.imageUrl ||
    (category.imageFileId
      ? `/api/drive/assets/${encodeURIComponent(category.imageFileId)}`
      : null);

  return (
    <div
      ref={setNodeRef}
      className={`admin-list-row admin-category-grid ${isDragging ? "is-dragging" : ""}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="admin-drag-handle"
        aria-label={t("categories", "reorderHint", { name })}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
      <div className="admin-list-identity">
        <span className="admin-list-thumb">
          {imageSource ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageSource} alt="" />
          ) : (
            <ImageIcon size={17} />
          )}
        </span>
        <span>
          <strong>{name}</strong>
          <small>{description}</small>
          <span className="admin-mobile-list-meta">
            <Badge tone="neutral">
              {t(
                "categories",
                itemCount === 1 ? "itemCount" : "itemCountPlural",
                { count: itemCount },
              )}
            </Badge>
            <Badge tone={category.isVisible ? "success" : "neutral"}>
              {category.isVisible ? "Visible" : "Hidden"}
            </Badge>
          </span>
        </span>
      </div>
      <span className="admin-list-secondary">
        {itemCount} {itemCount === 1 ? "item" : "items"}
      </span>
      <Toggle
        checked={category.isVisible}
        onChange={onVisibilityChange}
        label={`${category.isVisible ? "Hide" : "Show"} ${name}`}
      />
      <div className="admin-list-actions">
        <IconButton
          label={`Move ${name} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp size={15} />
        </IconButton>
        <IconButton
          label={`Move ${name} down`}
          disabled={index === total - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown size={15} />
        </IconButton>
        <IconButton label={`Edit ${name}`} onClick={onEdit}>
          <Pencil size={15} />
        </IconButton>
        <IconButton
          label={`Delete ${name}`}
          className="admin-danger-icon"
          onClick={onDelete}
        >
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}

export default function CategoriesPage() {
  const { draft, updateDraft } = useAdminEditor();
  const { t, locale: uiLocale } = useLocale();
  // Content follows the interface language, so the field you see is the
  // translation you are editing.
  const locale = uiLocale;
  const categories = useMemo(
    () => [...draft.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [draft.categories],
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [image, setImage] = useState<{
    fileId?: string | null;
    url?: string | null;
  }>({});
  const [deleteTarget, setDeleteTarget] = useState<DraftCategory | null>(null);
  const [deleteMode, setDeleteMode] = useState<"move" | "delete">("move");
  const [moveTarget, setMoveTarget] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: { internalNotes: "" },
  });
  const [name, setName] = useState<LocalizedValue>({});
  const [description, setDescription] = useState<LocalizedValue>({});
  const [nameError, setNameError] = useState<string | undefined>();

  const editing = categories.find((category) => category.id === editingId);

  function openNewCategory() {
    reset({ internalNotes: "" });
    setName({});
    setDescription({});
    setNameError(undefined);
    setImage({});
    setEditingId(null);
    setModalOpen(true);
  }

  function openCategoryEditor(category: DraftCategory) {
    reset({ internalNotes: category.internalNotes ?? "" });
    setName(localizedValueFrom(category.name));
    setDescription(localizedValueFrom(category.description));
    setNameError(undefined);
    setImage({
      fileId: category.imageFileId,
      url: category.imageUrl,
    });
    setEditingId(category.id);
    setModalOpen(true);
  }

  const saveCategory = handleSubmit((values) => {
    // Badini is what every other language falls back to, so a category without
    // it would render blank for anyone whose language is missing.
    if (missingRequiredTranslation(name)) {
      setNameError(t("categories", "badiniRequired"));
      return;
    }
    setNameError(undefined);
    const nextName = compactLocalizedValue(name);
    const nextDescription = compactLocalizedValue(description);
    updateDraft((current) => {
      const existing = current.categories.find(
        (category) => category.id === editingId,
      );
      const nextCategory: DraftCategory = existing
        ? {
            ...existing,
            name: nextName,
            description: nextDescription,
            internalNotes: values.internalNotes || undefined,
            imageFileId: image.fileId ?? null,
            imageUrl: image.url ?? null,
          }
        : {
            id: crypto.randomUUID(),
            name: nextName,
            description: nextDescription,
            imageFileId: image.fileId ?? null,
            imageUrl: image.url ?? null,
            sortOrder: current.categories.length,
            isVisible: true,
            internalNotes: values.internalNotes || undefined,
          };
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        categories: existing
          ? current.categories.map((category) =>
              category.id === existing.id ? nextCategory : category,
            )
          : [...current.categories, nextCategory],
      };
    });
    setModalOpen(false);
  });

  function reorder(activeId: string, overId: string) {
    const oldIndex = categories.findIndex((category) => category.id === activeId);
    const newIndex = categories.findIndex((category) => category.id === overId);
    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;
    const reordered = arrayMove(categories, oldIndex, newIndex).map(
      (category, index) => ({ ...category, sortOrder: index }),
    );
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      categories: reordered,
    }));
  }

  function handleDragEnd(event: DragEndEvent) {
    if (event.over && event.active.id !== event.over.id) {
      reorder(String(event.active.id), String(event.over.id));
    }
  }

  function moveCategory(id: string, direction: -1 | 1) {
    const index = categories.findIndex((category) => category.id === id);
    const destination = index + direction;
    if (destination < 0 || destination >= categories.length) return;
    reorder(id, categories[destination].id);
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const linkedItems = draft.items.filter(
      (item) => item.categoryId === deleteTarget.id,
    );
    if (linkedItems.length > 0 && deleteMode === "move" && !moveTarget) return;
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      categories: current.categories
        .filter((category) => category.id !== deleteTarget.id)
        .map((category, index) => ({ ...category, sortOrder: index })),
      items:
        linkedItems.length === 0
          ? current.items
          : deleteMode === "move"
            ? current.items.map((item) =>
                item.categoryId === deleteTarget.id
                  ? { ...item, categoryId: moveTarget }
                  : item,
              )
            : current.items.filter(
                (item) => item.categoryId !== deleteTarget.id,
              ),
    }));
    setDeleteTarget(null);
    setMoveTarget("");
    setDeleteMode("move");
  }

  const deleteItemCount = deleteTarget
    ? draft.items.filter((item) => item.categoryId === deleteTarget.id).length
    : 0;

  return (
    <>
      <PageHeader
        eyebrow={t("categories", "eyebrow")}
        title={t("categories", "title")}
        description={t("categories", "description")}
        actions={
          <Button onClick={openNewCategory}>
            <Plus size={16} />
            {t("categories", "add")}
          </Button>
        }
      />

      <Callout tone="info" title={t("categories", "orderingTitle")}>
        {t("categories", "orderingBody")}
      </Callout>

      <Panel padding={false} className="admin-list" style={{ marginTop: 14 }}>
        {categories.length === 0 ? (
          <EmptyState
            icon={<Layers3 size={22} />}
            title={t("categories", "emptyTitle")}
            description={t("categories", "emptyBody")}
            action={
              <Button onClick={openNewCategory}>
                <Plus size={15} />
                {t("categories", "add")}
              </Button>
            }
          />
        ) : (
          <>
            <div className="admin-list-header admin-category-grid">
              <span />
              <span>{t("categories", "colCategory")}</span>
              <span>{t("categories", "colItems")}</span>
              <span>{t("categories", "colVisibility")}</span>
              <span style={{ textAlign: "end" }}>
                {t("categories", "colActions")}
              </span>
            </div>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={categories.map((category) => category.id)}
                strategy={verticalListSortingStrategy}
              >
                {categories.map((category, index) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    locale={locale}
                    index={index}
                    total={categories.length}
                    itemCount={
                      draft.items.filter(
                        (item) => item.categoryId === category.id,
                      ).length
                    }
                    onEdit={() => openCategoryEditor(category)}
                    onDelete={() => {
                      setDeleteTarget(category);
                      setMoveTarget(
                        categories.find((candidate) => candidate.id !== category.id)
                          ?.id ?? "",
                      );
                    }}
                    onVisibilityChange={(isVisible) =>
                      updateDraft((current) => ({
                        ...current,
                        updatedAt: new Date().toISOString(),
                        categories: current.categories.map((candidate) =>
                          candidate.id === category.id
                            ? { ...candidate, isVisible }
                            : candidate,
                        ),
                      }))
                    }
                    onMove={(direction) =>
                      moveCategory(category.id, direction)
                    }
                  />
                ))}
              </SortableContext>
            </DndContext>
            <div className="admin-pagination">
              <span>
                {t("categories", "categoryCount", { count: categories.length })}
              </span>
              <span>{t("categories", "orderAuto")}</span>
            </div>
          </>
        )}
      </Panel>

      <Dialog
        open={modalOpen}
        title={
          editing ? t("categories", "editTitle") : t("categories", "add")
        }
        description={t("categories", "dialogDesc")}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {t("common", "cancel")}
            </Button>
            <Button onClick={() => void saveCategory()}>
              {editing
                ? t("categories", "saveChanges")
                : t("categories", "add")}
            </Button>
          </>
        }
      >
        <form onSubmit={saveCategory} className="admin-section-stack" noValidate>
          <LocalizedField
            label={t("categories", "name")}
            placeholder={t("categories", "namePlaceholder")}
            locales={enabledContentLocales(draft.business.languages)}
            value={name}
            onChange={setName}
            error={nameError}
          />
          <LocalizedField
            label={t("categories", "descriptionLabel")}
            placeholder={t("categories", "descriptionPlaceholder")}
            locales={enabledContentLocales(draft.business.languages)}
            value={description}
            onChange={setDescription}
            required={false}
            multiline
          />
          <ImageUploader
            label={t("categories", "image")}
            description={t("categories", "imageDesc")}
            value={image.url}
            fileId={image.fileId}
            kind="category"
            square
            onChange={setImage}
          />
          <Field
            label={t("categories", "internalNotes")}
            hint={t("categories", "internalNotesHint")}
            error={errors.internalNotes?.message}
          >
            <textarea
              className="admin-textarea"
              placeholder={t("categories", "internalNotesPlaceholder")}
              {...register("internalNotes")}
            />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title={t("categories", "deleteConfirm", {
          name:
            (deleteTarget &&
              (deleteTarget.name[locale] ||
                Object.values(deleteTarget.name)[0])) ||
            t("categories", "fallbackName"),
        })}
        description={t("categories", "deleteDesc")}
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t("common", "cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={
                deleteItemCount > 0 && deleteMode === "move" && !moveTarget
              }
              onClick={confirmDelete}
            >
              <Trash2 size={15} />
              {t("categories", "deleteTitle")}
            </Button>
          </>
        }
      >
        {deleteItemCount > 0 ? (
          <div className="admin-section-stack">
            <Callout tone="warning" title={t("categories", "notEmptyTitle")}>
              {t(
                "categories",
                deleteItemCount === 1 ? "notEmptyBodyOne" : "notEmptyBody",
                { count: deleteItemCount },
              )}
            </Callout>
            <div className="admin-delete-options">
              <label className={deleteMode === "move" ? "is-selected" : ""}>
                <input
                  type="radio"
                  name="deleteMode"
                  checked={deleteMode === "move"}
                  onChange={() => setDeleteMode("move")}
                />
                <span>
                  <strong>{t("categories", "moveItems")}</strong>
                  <small>{t("categories", "moveItemsDesc")}</small>
                </span>
              </label>
              {deleteMode === "move" ? (
                <select
                  className="admin-select"
                  value={moveTarget}
                  onChange={(event) => setMoveTarget(event.target.value)}
                  aria-label={t("categories", "destination")}
                >
                  <option value="">{t("categories", "chooseCategory")}</option>
                  {categories
                    .filter((category) => category.id !== deleteTarget?.id)
                    .map((category) => (
                      <option value={category.id} key={category.id}>
                        {category.name[locale] ||
                          Object.values(category.name)[0]}
                      </option>
                    ))}
                </select>
              ) : null}
              <label className={deleteMode === "delete" ? "is-selected" : ""}>
                <input
                  type="radio"
                  name="deleteMode"
                  checked={deleteMode === "delete"}
                  onChange={() => setDeleteMode("delete")}
                />
                <span>
                  <strong>{t("categories", "deleteItems")}</strong>
                  <small>{t("categories", "deleteItemsDesc")}</small>
                </span>
              </label>
            </div>
          </div>
        ) : (
          <p className="admin-subtle">
            {t("categories", "emptyCategoryNote")}
          </p>
        )}
      </Dialog>
    </>
  );
}
