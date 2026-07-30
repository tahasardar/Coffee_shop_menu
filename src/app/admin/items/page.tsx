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
  CircleDollarSign,
  Copy,
  GripVertical,
  ImageIcon,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { DraftItem } from "@/lib/menu/types";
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

const priceString = z
  .string()
  .trim()
  .min(1, "Enter a price.")
  .refine(
    (value) => Number.isFinite(Number(value)) && Number(value) >= 0,
    "Enter a valid positive price.",
  );

const itemFormSchema = z.object({
  name: z.string().trim().min(1, "Item name is required.").max(140),
  categoryId: z.string().uuid("Choose a category."),
  shortDescription: z.string().trim().max(500),
  fullDescription: z.string().trim().max(2_000),
  price: priceString,
  compareAtPrice: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" ||
        (Number.isFinite(Number(value)) && Number(value) >= 0),
      "Enter a valid price.",
    ),
  tags: z.string().max(500),
  dietaryLabels: z.string().max(500),
  allergens: z.string().max(1_000),
  internalNotes: z.string().trim().max(2_000),
  isAvailable: z.boolean(),
  isVisible: z.boolean(),
  isFeatured: z.boolean(),
});

type ItemFormValues = z.infer<typeof itemFormSchema>;
type PriceOption = { id: string; name: string; price: string };

function listFromCommaSeparated(value: string) {
  return Array.from(
    new Set(
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  );
}

function toMinorUnits(value: string, decimalDigits: number) {
  return Math.round(Number(value) * 10 ** decimalDigits);
}

function fromMinorUnits(value: number, decimalDigits: number) {
  if (decimalDigits === 0) return String(value);
  return (value / 10 ** decimalDigits).toFixed(decimalDigits);
}

function displayPrice(
  amount: number,
  currency: {
    code: string;
    symbol?: string;
    symbolPosition: "before" | "after";
    decimalDigits: number;
  },
) {
  const number = new Intl.NumberFormat("en", {
    minimumFractionDigits: currency.decimalDigits,
    maximumFractionDigits: currency.decimalDigits,
  }).format(amount / 10 ** currency.decimalDigits);
  const symbol = currency.symbol || currency.code;
  return currency.symbolPosition === "before"
    ? `${symbol}${number}`
    : `${number} ${symbol}`;
}

function PriceOptionsEditor({
  label,
  description,
  values,
  decimalDigits,
  onChange,
}: {
  label: string;
  description: string;
  values: PriceOption[];
  decimalDigits: number;
  onChange: (values: PriceOption[]) => void;
}) {
  return (
    <div className="admin-option-editor">
      <div className="admin-field__heading">
        <label>{label}</label>
        <span>{description}</span>
      </div>
      {values.length ? (
        <div className="admin-option-editor__rows">
          {values.map((option, index) => (
            <div className="admin-option-row" key={option.id}>
              <input
                className="admin-input"
                value={option.name}
                placeholder={label === "Variations" ? "e.g. Large" : "e.g. Extra shot"}
                aria-label={`${label} option ${index + 1} name`}
                onChange={(event) =>
                  onChange(
                    values.map((value) =>
                      value.id === option.id
                        ? { ...value, name: event.target.value }
                        : value,
                    ),
                  )
                }
              />
              <input
                className="admin-input"
                value={option.price}
                inputMode="decimal"
                placeholder={decimalDigits ? "0.00" : "0"}
                aria-label={`${label} option ${index + 1} price`}
                onChange={(event) =>
                  onChange(
                    values.map((value) =>
                      value.id === option.id
                        ? { ...value, price: event.target.value }
                        : value,
                    ),
                  )
                }
              />
              <IconButton
                label={`Remove ${option.name || "option"}`}
                onClick={() =>
                  onChange(values.filter((value) => value.id !== option.id))
                }
              >
                <X size={15} />
              </IconButton>
            </div>
          ))}
        </div>
      ) : null}
      <Button
        variant="secondary"
        size="small"
        onClick={() =>
          onChange([
            ...values,
            { id: crypto.randomUUID(), name: "", price: "" },
          ])
        }
      >
        <Plus size={14} />
        Add option
      </Button>
    </div>
  );
}

function ItemRow({
  item,
  locale,
  categoryName,
  priceLabel,
  index,
  total,
  onEdit,
  onDuplicate,
  onDelete,
  onMove,
  onAvailabilityChange,
  onVisibilityChange,
}: {
  item: DraftItem;
  locale: string;
  categoryName: string;
  priceLabel: string;
  index: number;
  total: number;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
  onAvailabilityChange: (available: boolean) => void;
  onVisibilityChange: (visible: boolean) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  const name = item.name[locale] || Object.values(item.name)[0] || "Untitled";
  const description =
    item.shortDescription[locale] || "No short description";
  const imageSource =
    item.imageUrl ||
    (item.imageFileId
      ? `/api/drive/assets/${encodeURIComponent(item.imageFileId)}`
      : null);

  return (
    <div
      ref={setNodeRef}
      className={`admin-list-row admin-item-grid ${isDragging ? "is-dragging" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="admin-list-identity">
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
        <span className="admin-list-thumb">
          {imageSource ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageSource} alt="" />
          ) : (
            <ImageIcon size={17} />
          )}
        </span>
        <span>
          <strong>
            {name}
            {item.isFeatured ? (
              <Sparkles
                size={12}
                className="admin-featured-icon"
                aria-label="Featured"
              />
            ) : null}
          </strong>
          <small>{description}</small>
          <span className="admin-mobile-list-meta">
            <span className="admin-mobile-item-price">{priceLabel}</span>
            <Badge>{categoryName}</Badge>
            <Badge tone={item.isAvailable ? "success" : "warning"}>
              {item.isAvailable ? "Available" : "Sold out"}
            </Badge>
            {!item.isVisible ? <Badge>Hidden</Badge> : null}
          </span>
        </span>
      </div>
      <span className="admin-list-secondary">{categoryName}</span>
      <span className="admin-item-price">{priceLabel}</span>
      <button
        type="button"
        className={`admin-status-button ${item.isAvailable ? "is-available" : "is-sold-out"}`}
        onClick={() => onAvailabilityChange(!item.isAvailable)}
        aria-label={`Mark ${name} as ${item.isAvailable ? "sold out" : "available"}`}
      >
        <span />
        {item.isAvailable ? "Available" : "Sold out"}
      </button>
      <Toggle
        checked={item.isVisible}
        onChange={onVisibilityChange}
        label={`${item.isVisible ? "Hide" : "Show"} ${name}`}
      />
      <div className="admin-list-actions admin-item-actions">
        <IconButton
          label={`Move ${name} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp size={14} />
        </IconButton>
        <IconButton
          label={`Move ${name} down`}
          disabled={index === total - 1}
          onClick={() => onMove(1)}
        >
          <ArrowDown size={14} />
        </IconButton>
        <IconButton label={`Duplicate ${name}`} onClick={onDuplicate}>
          <Copy size={14} />
        </IconButton>
        <IconButton label={`Edit ${name}`} onClick={onEdit}>
          <Pencil size={14} />
        </IconButton>
        <IconButton
          label={`Delete ${name}`}
          className="admin-danger-icon"
          onClick={onDelete}
        >
          <Trash2 size={14} />
        </IconButton>
      </div>
    </div>
  );
}

export default function ItemsPage() {
  const { draft, updateDraft } = useAdminEditor();
  const locale = draft.business.defaultLanguage;
  const decimalDigits = draft.business.currency.decimalDigits;
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("new") === "1",
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DraftItem | null>(null);
  const [image, setImage] = useState<{
    fileId?: string | null;
    url?: string | null;
  }>({});
  const [variations, setVariations] = useState<PriceOption[]>([]);
  const [addOns, setAddOns] = useState<PriceOption[]>([]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const categories = useMemo(
    () => [...draft.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [draft.categories],
  );
  const sortedItems = useMemo(
    () => [...draft.items].sort((a, b) => a.sortOrder - b.sortOrder),
    [draft.items],
  );
  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return sortedItems.filter((item) => {
      if (categoryFilter !== "all" && item.categoryId !== categoryFilter) {
        return false;
      }
      if (statusFilter === "available" && !item.isAvailable) return false;
      if (statusFilter === "sold-out" && item.isAvailable) return false;
      if (statusFilter === "hidden" && item.isVisible) return false;
      if (statusFilter === "featured" && !item.isFeatured) return false;
      if (!normalizedQuery) return true;
      const searchable = [
        ...Object.values(item.name),
        ...Object.values(item.shortDescription),
        ...item.tags,
        ...item.dietaryLabels,
      ]
        .join(" ")
        .toLocaleLowerCase();
      return searchable.includes(normalizedQuery);
    });
  }, [categoryFilter, query, sortedItems, statusFilter]);

  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: {
      name: "",
      categoryId: categories[0]?.id ?? "",
      shortDescription: "",
      fullDescription: "",
      price: "",
      compareAtPrice: "",
      tags: "",
      dietaryLabels: "",
      allergens: "",
      internalNotes: "",
      isAvailable: true,
      isVisible: true,
      isFeatured: false,
    },
  });

  const editing = draft.items.find((item) => item.id === editingId);

  function openNewItem() {
    reset({
      name: "",
      categoryId:
        categoryFilter !== "all" ? categoryFilter : categories[0]?.id ?? "",
      shortDescription: "",
      fullDescription: "",
      price: "",
      compareAtPrice: "",
      tags: "",
      dietaryLabels: "",
      allergens: "",
      internalNotes: "",
      isAvailable: true,
      isVisible: true,
      isFeatured: false,
    });
    setImage({});
    setVariations([]);
    setAddOns([]);
    setEditingId(null);
    setModalOpen(true);
  }

  function openItemEditor(item: DraftItem) {
    reset({
      name: item.name[locale] ?? "",
      categoryId: item.categoryId,
      shortDescription: item.shortDescription[locale] ?? "",
      fullDescription: item.fullDescription[locale] ?? "",
      price: fromMinorUnits(item.price, decimalDigits),
      compareAtPrice:
        item.compareAtPrice == null
          ? ""
          : fromMinorUnits(item.compareAtPrice, decimalDigits),
      tags: item.tags.join(", "),
      dietaryLabels: item.dietaryLabels.join(", "),
      allergens: item.allergens.join(", "),
      internalNotes: item.internalNotes ?? "",
      isAvailable: item.isAvailable,
      isVisible: item.isVisible,
      isFeatured: item.isFeatured,
    });
    setImage({ fileId: item.imageFileId, url: item.imageUrl });
    setVariations(
      item.variations.map((option) => ({
        id: option.id,
        name: option.name[locale] ?? Object.values(option.name)[0] ?? "",
        price: fromMinorUnits(option.price, decimalDigits),
      })),
    );
    setAddOns(
      item.addOns.map((option) => ({
        id: option.id,
        name: option.name[locale] ?? Object.values(option.name)[0] ?? "",
        price: fromMinorUnits(option.price, decimalDigits),
      })),
    );
    setEditingId(item.id);
    setModalOpen(true);
  }

  const saveItem = handleSubmit((values) => {
    const price = toMinorUnits(values.price, decimalDigits);
    const compareAtPrice = values.compareAtPrice
      ? toMinorUnits(values.compareAtPrice, decimalDigits)
      : null;
    if (compareAtPrice != null && compareAtPrice <= price) {
      return;
    }

    updateDraft((current) => {
      const existing = current.items.find((item) => item.id === editingId);
      const base = {
        categoryId: values.categoryId,
        name: {
          ...(existing?.name ?? {}),
          [locale]: values.name,
        },
        shortDescription: {
          ...(existing?.shortDescription ?? {}),
          [locale]: values.shortDescription,
        },
        fullDescription: {
          ...(existing?.fullDescription ?? {}),
          [locale]: values.fullDescription,
        },
        price,
        compareAtPrice,
        imageFileId: image.fileId ?? null,
        imageUrl: image.url ?? null,
        tags: listFromCommaSeparated(values.tags),
        dietaryLabels: listFromCommaSeparated(values.dietaryLabels),
        allergens: listFromCommaSeparated(values.allergens),
        variations: variations
          .filter(
            (option) =>
              option.name.trim() &&
              option.price.trim() &&
              Number.isFinite(Number(option.price)) &&
              Number(option.price) >= 0,
          )
          .map((option) => ({
            id: option.id,
            name: { [locale]: option.name.trim() },
            price: toMinorUnits(option.price, decimalDigits),
          })),
        addOns: addOns
          .filter(
            (option) =>
              option.name.trim() &&
              option.price.trim() &&
              Number.isFinite(Number(option.price)) &&
              Number(option.price) >= 0,
          )
          .map((option) => ({
            id: option.id,
            name: { [locale]: option.name.trim() },
            price: toMinorUnits(option.price, decimalDigits),
          })),
        isAvailable: values.isAvailable,
        isVisible: values.isVisible,
        isFeatured: values.isFeatured,
        internalNotes: values.internalNotes || undefined,
      };
      const nextItem: DraftItem = existing
        ? { ...existing, ...base }
        : {
            id: crypto.randomUUID(),
            ...base,
            galleryFileIds: [],
            galleryUrls: [],
            sortOrder: current.items.length,
          };
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        items: existing
          ? current.items.map((item) =>
              item.id === existing.id ? nextItem : item,
            )
          : [...current.items, nextItem],
      };
    });
    setModalOpen(false);
  });

  function reorder(activeId: string, overId: string) {
    const oldIndex = filteredItems.findIndex((item) => item.id === activeId);
    const newIndex = filteredItems.findIndex((item) => item.id === overId);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;
    const reordered = arrayMove(filteredItems, oldIndex, newIndex);
    const existingSlots = filteredItems
      .map((item) => item.sortOrder)
      .sort((a, b) => a - b);
    const orders = new Map(
      reordered.map((item, index) => [item.id, existingSlots[index]]),
    );
    updateDraft((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      items: current.items.map((item) =>
        orders.has(item.id) ? { ...item, sortOrder: orders.get(item.id)! } : item,
      ),
    }));
  }

  function handleDragEnd(event: DragEndEvent) {
    if (event.over && event.over.id !== event.active.id) {
      reorder(String(event.active.id), String(event.over.id));
    }
  }

  function duplicateItem(item: DraftItem) {
    const name =
      item.name[locale] || Object.values(item.name)[0] || "Untitled item";
    updateDraft((current) => {
      const duplicate: DraftItem = {
        ...structuredClone(item),
        id: crypto.randomUUID(),
        name: { ...item.name, [locale]: `${name} (copy)` },
        isVisible: false,
        sortOrder: current.items.length,
        variations: item.variations.map((option) => ({
          ...structuredClone(option),
          id: crypto.randomUUID(),
        })),
        addOns: item.addOns.map((option) => ({
          ...structuredClone(option),
          id: crypto.randomUUID(),
        })),
      };
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        items: [...current.items, duplicate],
      };
    });
  }

  const watchedAvailable = useWatch({ control, name: "isAvailable" });
  const watchedVisible = useWatch({ control, name: "isVisible" });
  const watchedFeatured = useWatch({ control, name: "isFeatured" });
  const watchedPrice = useWatch({ control, name: "price" });
  const watchedCompare = useWatch({ control, name: "compareAtPrice" });
  const comparePriceInvalid =
    Boolean(watchedCompare) &&
    Number(watchedCompare) <= Number(watchedPrice || 0);

  return (
    <>
      <PageHeader
        eyebrow="Menu catalog"
        title="Menu items"
        description="Keep prices, descriptions, photos, visibility, and sold-out status accurate. Changes remain private until publish."
        actions={
          <Button onClick={openNewItem} disabled={categories.length === 0}>
            <Plus size={16} />
            Add item
          </Button>
        }
      />

      {categories.length === 0 ? (
        <Callout tone="warning" title="Create a category first">
          Every item needs a category. Add one on the Categories page, then return
          here to build your menu.
        </Callout>
      ) : null}

      <div className="admin-toolbar" style={{ marginTop: categories.length ? 0 : 14 }}>
        <div className="admin-toolbar__filters">
          <div className="admin-input-with-icon admin-toolbar__search">
            <Search size={16} />
            <input
              className="admin-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, tag, or description…"
              aria-label="Search menu items"
            />
          </div>
          <select
            className="admin-select"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option value={category.id} key={category.id}>
                {category.name[locale] || Object.values(category.name)[0]}
              </option>
            ))}
          </select>
          <select
            className="admin-select"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="available">Available</option>
            <option value="sold-out">Sold out</option>
            <option value="hidden">Hidden</option>
            <option value="featured">Featured</option>
          </select>
        </div>
        <Badge>
          {filteredItems.length}{" "}
          {filteredItems.length === 1 ? "result" : "results"}
        </Badge>
      </div>

      <Panel padding={false} className="admin-list">
        {filteredItems.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag size={22} />}
            title={draft.items.length ? "No items match" : "Add your first menu item"}
            description={
              draft.items.length
                ? "Try a different search or clear one of the filters."
                : "Add a name, photo, price, and category. You can refine the details any time."
            }
            action={
              draft.items.length ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setCategoryFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button onClick={openNewItem} disabled={!categories.length}>
                  <Plus size={15} />
                  Add item
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="admin-list-header admin-item-grid">
              <span>Item</span>
              <span>Category</span>
              <span>Price</span>
              <span>Availability</span>
              <span>Visibility</span>
              <span style={{ textAlign: "right" }}>Actions</span>
            </div>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={filteredItems.map((item) => item.id)}
                strategy={verticalListSortingStrategy}
              >
                {filteredItems.map((item, index) => {
                  const category = categories.find(
                    (candidate) => candidate.id === item.categoryId,
                  );
                  const categoryName = category
                    ? category.name[locale] ||
                      Object.values(category.name)[0] ||
                      "Untitled"
                    : "Missing category";
                  return (
                    <ItemRow
                      key={item.id}
                      item={item}
                      locale={locale}
                      categoryName={categoryName}
                      priceLabel={displayPrice(
                        item.price,
                        draft.business.currency,
                      )}
                      index={index}
                      total={filteredItems.length}
                      onEdit={() => openItemEditor(item)}
                      onDuplicate={() => duplicateItem(item)}
                      onDelete={() => setDeleteTarget(item)}
                      onMove={(direction) => {
                        const target = filteredItems[index + direction];
                        if (target) reorder(item.id, target.id);
                      }}
                      onAvailabilityChange={(isAvailable) =>
                        updateDraft((current) => ({
                          ...current,
                          updatedAt: new Date().toISOString(),
                          items: current.items.map((candidate) =>
                            candidate.id === item.id
                              ? { ...candidate, isAvailable }
                              : candidate,
                          ),
                        }))
                      }
                      onVisibilityChange={(isVisible) =>
                        updateDraft((current) => ({
                          ...current,
                          updatedAt: new Date().toISOString(),
                          items: current.items.map((candidate) =>
                            candidate.id === item.id
                              ? { ...candidate, isVisible }
                              : candidate,
                          ),
                        }))
                      }
                    />
                  );
                })}
              </SortableContext>
            </DndContext>
            <div className="admin-pagination">
              <span>
                Showing {filteredItems.length} of {draft.items.length} items
              </span>
              <span>Drag or use arrow buttons to reorder</span>
            </div>
          </>
        )}
      </Panel>

      <Dialog
        open={modalOpen}
        title={editing ? "Edit menu item" : "Add menu item"}
        description="Customer-facing details use your current default language."
        size="large"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void saveItem()}
              disabled={comparePriceInvalid}
            >
              {editing ? "Save changes" : "Add item"}
            </Button>
          </>
        }
      >
        <form onSubmit={saveItem} className="admin-section-stack" noValidate>
          <div className="admin-form-grid">
            <Field
              label="Item name"
              error={errors.name?.message}
              className="admin-field--full"
            >
              <input
                className="admin-input"
                placeholder="e.g. Pistachio Latte"
                autoFocus
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
            </Field>
            <Field label="Category" error={errors.categoryId?.message}>
              <select
                className="admin-select"
                aria-invalid={Boolean(errors.categoryId)}
                {...register("categoryId")}
              >
                <option value="">Choose a category…</option>
                {categories.map((category) => (
                  <option value={category.id} key={category.id}>
                    {category.name[locale] || Object.values(category.name)[0]}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Price"
              hint={draft.business.currency.code}
              error={errors.price?.message}
            >
              <div className="admin-input-with-icon">
                <CircleDollarSign size={16} />
                <input
                  className="admin-input"
                  inputMode="decimal"
                  placeholder={decimalDigits ? "0.00" : "0"}
                  aria-invalid={Boolean(errors.price)}
                  {...register("price")}
                />
              </div>
            </Field>
            <Field
              label="Compare-at price"
              hint="Optional"
              error={
                errors.compareAtPrice?.message ||
                (comparePriceInvalid
                  ? "Compare-at price must be higher than the current price."
                  : undefined)
              }
            >
              <input
                className="admin-input"
                inputMode="decimal"
                placeholder={decimalDigits ? "0.00" : "0"}
                aria-invalid={comparePriceInvalid}
                {...register("compareAtPrice")}
              />
            </Field>
            <div />
            <Field
              label="Short description"
              hint="Shown on item cards"
              error={errors.shortDescription?.message}
              className="admin-field--full"
            >
              <textarea
                className="admin-textarea"
                placeholder="A concise, appetizing description…"
                {...register("shortDescription")}
              />
            </Field>
            <Field
              label="Full description"
              hint="Shown in item details"
              error={errors.fullDescription?.message}
              className="admin-field--full"
            >
              <textarea
                className="admin-textarea"
                placeholder="Ingredients, origin, preparation, or serving notes…"
                {...register("fullDescription")}
              />
            </Field>
          </div>

          <hr className="admin-divider" />

          <ImageUploader
            label="Item photo"
            description="Landscape or square image, ideally at least 1000 px wide."
            value={image.url}
            fileId={image.fileId}
            kind="item"
            onChange={setImage}
          />

          <hr className="admin-divider" />

          <div className="admin-form-grid">
            <Field
              label="Tags"
              hint="Comma-separated"
              error={errors.tags?.message}
            >
              <input
                className="admin-input"
                placeholder="Popular, New, Barista's Choice"
                {...register("tags")}
              />
            </Field>
            <Field
              label="Dietary labels"
              hint="Comma-separated"
              error={errors.dietaryLabels?.message}
            >
              <input
                className="admin-input"
                placeholder="Halal, Vegan, Gluten-Free"
                {...register("dietaryLabels")}
              />
            </Field>
            <Field
              label="Allergens"
              hint="Comma-separated"
              error={errors.allergens?.message}
              className="admin-field--full"
            >
              <input
                className="admin-input"
                placeholder="Milk, Nuts, Gluten"
                {...register("allergens")}
              />
            </Field>
          </div>

          <div className="admin-form-grid">
            <PriceOptionsEditor
              label="Variations"
              description="Size or serving options"
              values={variations}
              decimalDigits={decimalDigits}
              onChange={setVariations}
            />
            <PriceOptionsEditor
              label="Add-ons"
              description="Optional extras for display"
              values={addOns}
              decimalDigits={decimalDigits}
              onChange={setAddOns}
            />
          </div>

          <hr className="admin-divider" />

          <div className="admin-item-settings">
            <Toggle
              checked={watchedAvailable}
              onChange={(checked) =>
                setValue("isAvailable", checked, { shouldDirty: true })
              }
              label="Available"
              description="Turn off to show a Sold Out label to customers."
            />
            <Toggle
              checked={watchedVisible}
              onChange={(checked) =>
                setValue("isVisible", checked, { shouldDirty: true })
              }
              label="Visible on menu"
              description="Hidden items remain editable but are never published."
            />
            <Toggle
              checked={watchedFeatured}
              onChange={(checked) =>
                setValue("isFeatured", checked, { shouldDirty: true })
              }
              label="Featured"
              description="Surface this item in the featured section."
            />
          </div>

          <Field
            label="Internal notes"
            hint="Never published"
            error={errors.internalNotes?.message}
          >
            <textarea
              className="admin-textarea"
              placeholder="Private preparation or staff note…"
              {...register("internalNotes")}
            />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title="Delete menu item?"
        description="The item will be removed from your draft. It stays on the live menu until you publish."
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!deleteTarget) return;
                updateDraft((current) => ({
                  ...current,
                  updatedAt: new Date().toISOString(),
                  items: current.items
                    .filter((item) => item.id !== deleteTarget.id)
                    .map((item, index) => ({ ...item, sortOrder: index })),
                }));
                setDeleteTarget(null);
              }}
            >
              <Trash2 size={15} />
              Delete item
            </Button>
          </>
        }
      >
        <Callout tone="warning" title="This cannot be undone">
          {deleteTarget
            ? `${
                deleteTarget.name[locale] ||
                Object.values(deleteTarget.name)[0] ||
                "This item"
              } and its variations will be deleted from the draft.`
            : ""}
        </Callout>
      </Dialog>
    </>
  );
}
