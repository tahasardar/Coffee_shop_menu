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
  name: z.string().trim().min(1, "Category name is required.").max(100),
  description: z.string().trim().max(500),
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
  const name = category.name[locale] || Object.values(category.name)[0] || "Untitled";
  const description =
    category.description[locale] || "No category description";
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
        aria-label={`Reorder ${name}. Use arrow keys while dragging.`}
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
              {itemCount} {itemCount === 1 ? "item" : "items"}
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
  const locale = draft.business.defaultLanguage;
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
    defaultValues: { name: "", description: "", internalNotes: "" },
  });

  const editing = categories.find((category) => category.id === editingId);

  function openNewCategory() {
    reset({ name: "", description: "", internalNotes: "" });
    setImage({});
    setEditingId(null);
    setModalOpen(true);
  }

  function openCategoryEditor(category: DraftCategory) {
    reset({
      name: category.name[locale] ?? "",
      description: category.description[locale] ?? "",
      internalNotes: category.internalNotes ?? "",
    });
    setImage({
      fileId: category.imageFileId,
      url: category.imageUrl,
    });
    setEditingId(category.id);
    setModalOpen(true);
  }

  const saveCategory = handleSubmit((values) => {
    updateDraft((current) => {
      const existing = current.categories.find(
        (category) => category.id === editingId,
      );
      const nextCategory: DraftCategory = existing
        ? {
            ...existing,
            name: { ...existing.name, [locale]: values.name },
            description: {
              ...existing.description,
              [locale]: values.description,
            },
            internalNotes: values.internalNotes || undefined,
            imageFileId: image.fileId ?? null,
            imageUrl: image.url ?? null,
          }
        : {
            id: crypto.randomUUID(),
            name: { [locale]: values.name },
            description: { [locale]: values.description },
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
        eyebrow="Menu structure"
        title="Categories"
        description="Group related items so guests can scan the menu quickly. Drag rows or use the arrow controls to change their order."
        actions={
          <Button onClick={openNewCategory}>
            <Plus size={16} />
            Add category
          </Button>
        }
      />

      <Callout tone="info" title="Ordering is accessible">
        Drag with a pointer, press Space on a handle and use arrow keys, or use
        each row’s move up and move down buttons.
      </Callout>

      <Panel padding={false} className="admin-list" style={{ marginTop: 14 }}>
        {categories.length === 0 ? (
          <EmptyState
            icon={<Layers3 size={22} />}
            title="Create your first category"
            description="Start with a simple section such as Hot Coffee, Breakfast, or Desserts."
            action={
              <Button onClick={openNewCategory}>
                <Plus size={15} />
                Add category
              </Button>
            }
          />
        ) : (
          <>
            <div className="admin-list-header admin-category-grid">
              <span />
              <span>Category</span>
              <span>Items</span>
              <span>Visibility</span>
              <span style={{ textAlign: "right" }}>Actions</span>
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
                {categories.length}{" "}
                {categories.length === 1 ? "category" : "categories"}
              </span>
              <span>Draft order updates automatically</span>
            </div>
          </>
        )}
      </Panel>

      <Dialog
        open={modalOpen}
        title={editing ? "Edit category" : "Add category"}
        description="Category names and descriptions are shown in the menu navigation."
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void saveCategory()}>
              {editing ? "Save changes" : "Add category"}
            </Button>
          </>
        }
      >
        <form onSubmit={saveCategory} className="admin-section-stack" noValidate>
          <Field label="Name" error={errors.name?.message}>
            <input
              className="admin-input"
              placeholder="e.g. Hot Coffee"
              autoFocus
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
          </Field>
          <Field
            label="Description"
            hint="Optional"
            error={errors.description?.message}
          >
            <textarea
              className="admin-textarea"
              placeholder="A short introduction to this section…"
              {...register("description")}
            />
          </Field>
          <ImageUploader
            label="Category image"
            description="Optional square image. JPEG, PNG, or WebP under 8 MB."
            value={image.url}
            fileId={image.fileId}
            kind="category"
            square
            onChange={setImage}
          />
          <Field
            label="Internal notes"
            hint="Never published"
            error={errors.internalNotes?.message}
          >
            <textarea
              className="admin-textarea"
              placeholder="Private reminder for the team…"
              {...register("internalNotes")}
            />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title={`Delete ${
          deleteTarget
            ? deleteTarget.name[locale] ||
              Object.values(deleteTarget.name)[0] ||
              "category"
            : "category"
        }?`}
        description="This action changes your draft only. Your live menu remains unchanged until publish."
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={
                deleteItemCount > 0 && deleteMode === "move" && !moveTarget
              }
              onClick={confirmDelete}
            >
              <Trash2 size={15} />
              Delete category
            </Button>
          </>
        }
      >
        {deleteItemCount > 0 ? (
          <div className="admin-section-stack">
            <Callout tone="warning" title="This category is not empty">
              It contains {deleteItemCount}{" "}
              {deleteItemCount === 1 ? "item" : "items"}. Choose what happens to
              them before deleting the category.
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
                  <strong>Move items to another category</strong>
                  <small>Keeps every item and its settings.</small>
                </span>
              </label>
              {deleteMode === "move" ? (
                <select
                  className="admin-select"
                  value={moveTarget}
                  onChange={(event) => setMoveTarget(event.target.value)}
                  aria-label="Destination category"
                >
                  <option value="">Choose a category…</option>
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
                  <strong>Delete the items too</strong>
                  <small>This removes all linked items from the draft.</small>
                </span>
              </label>
            </div>
          </div>
        ) : (
          <p className="admin-subtle">
            The category is empty, so no menu items will be affected.
          </p>
        )}
      </Dialog>
    </>
  );
}
