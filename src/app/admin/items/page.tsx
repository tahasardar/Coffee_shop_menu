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
import { useLocale } from "@/lib/i18n/context";
import { ImageUploader } from "@/components/admin/image-uploader";
import {
  compactLocalizedValue,
  enabledContentLocales,
  LocalizedField,
  localizedValueFrom,
  missingAllTranslations,
  type LocalizedValue,
} from "@/components/admin/localized-field";
import { PosImportPanel } from "@/components/admin/pos-import-panel";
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
  categoryId: z.string().uuid("Choose a category."),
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
  const { t } = useLocale();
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
                placeholder={
                  label === t("items", "variations")
                    ? t("items", "variationPlaceholder")
                    : t("items", "addonPlaceholder")
                }
                aria-label={t("items", "optionName", { label, index: index + 1 })}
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
                aria-label={t("items", "optionPrice", { label, index: index + 1 })}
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
                label={t("items", "removeOption", {
                  name: option.name || t("items", "optionFallback"),
                })}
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
        {t("items", "addOption")}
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
  const { t } = useLocale();
  const name =
    item.name[locale] ||
    Object.values(item.name)[0] ||
    t("items", "untitled");
  const description =
    item.shortDescription[locale] || t("items", "noShortDescription");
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
                aria-label={t("items", "featured")}
              />
            ) : null}
          </strong>
          <small>{description}</small>
          <span className="admin-mobile-list-meta">
            <span className="admin-mobile-item-price">{priceLabel}</span>
            <Badge>{categoryName}</Badge>
            <Badge tone={item.isAvailable ? "success" : "warning"}>
              {item.isAvailable ? t("items", "available") : t("items", "soldOut")}
            </Badge>
            {!item.isVisible ? <Badge>{t("items", "hidden")}</Badge> : null}
          </span>
        </span>
      </div>
      <span className="admin-list-secondary">{categoryName}</span>
      <span className="admin-item-price">{priceLabel}</span>
      <button
        type="button"
        className={`admin-status-button ${item.isAvailable ? "is-available" : "is-sold-out"}`}
        onClick={() => onAvailabilityChange(!item.isAvailable)}
        aria-label={t("items", "markAs", {
          name,
          status: item.isAvailable ? t("items", "soldOut") : t("items", "available"),
        })}
      >
        <span />
        {item.isAvailable ? t("items", "available") : t("items", "soldOut")}
      </button>
      <Toggle
        checked={item.isVisible}
        onChange={onVisibilityChange}
        label={
          item.isVisible
            ? t("items", "hideItem", { name })
            : t("items", "showItem", { name })
        }
      />
      <div className="admin-list-actions admin-item-actions">
        <IconButton
          label={t("items", "moveUp", { name })}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ArrowUp size={14} />
        </IconButton>
        <IconButton
          label={t("items", "moveDown", { name })}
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
  const { t, locale: uiLocale } = useLocale();
  // Content follows the interface language, so the field you see is the
  // translation you are editing.
  const locale = uiLocale;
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
  /*
    Name and descriptions live outside react-hook-form as full localized
    records, one input per language — matching the categories form. Binding a
    single input to the interface language made an item with only an English
    name open as an empty field.
  */
  const [itemName, setItemName] = useState<LocalizedValue>({});
  const [itemShortDescription, setItemShortDescription] =
    useState<LocalizedValue>({});
  const [itemFullDescription, setItemFullDescription] =
    useState<LocalizedValue>({});
  const [nameError, setNameError] = useState<string | undefined>();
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
      categoryId: categories[0]?.id ?? "",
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
    setItemName({});
    setItemShortDescription({});
    setItemFullDescription({});
    setNameError(undefined);
    reset({
      categoryId:
        categoryFilter !== "all" ? categoryFilter : categories[0]?.id ?? "",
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
    // Every language's text is loaded, so an item imported with only an
    // English name no longer opens as a mysteriously empty form.
    setItemName(localizedValueFrom(item.name));
    setItemShortDescription(localizedValueFrom(item.shortDescription));
    setItemFullDescription(localizedValueFrom(item.fullDescription));
    setNameError(undefined);
    reset({
      categoryId: item.categoryId,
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
    // Badini is what every other language falls back to, so an item without it
    // would render blank for anyone whose language is missing.
    if (missingAllTranslations(itemName)) {
      setNameError(t("common", "anyLanguageRequired"));
      return;
    }
    setNameError(undefined);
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
        name: compactLocalizedValue(itemName),
        shortDescription: compactLocalizedValue(itemShortDescription),
        fullDescription: compactLocalizedValue(itemFullDescription),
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
        eyebrow={t("items", "eyebrow")}
        title={t("items", "title")}
        description={t("items", "description")}
        actions={
          <Button onClick={openNewItem} disabled={categories.length === 0}>
            <Plus size={16} />
            {t("items", "add")}
          </Button>
        }
      />

      {categories.length === 0 ? (
        <Callout tone="warning" title={t("items", "needCategoryTitle")}>
          {t("items", "needCategoryBody")}
        </Callout>
      ) : null}

      {/* Bulk import lives with the items it creates rather than in settings,
          which is where someone looks for it. */}
      <div style={{ marginTop: 14 }}>
        <PosImportPanel />
      </div>

      <div className="admin-toolbar" style={{ marginTop: categories.length ? 0 : 14 }}>
        <div className="admin-toolbar__filters">
          <div className="admin-input-with-icon admin-toolbar__search">
            <Search size={16} />
            <input
              className="admin-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("items", "searchPlaceholder")}
              aria-label={t("items", "searchLabel")}
            />
          </div>
          <select
            className="admin-select"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label={t("items", "filterCategory")}
          >
            <option value="all">{t("items", "allCategories")}</option>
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
            aria-label={t("items", "filterStatus")}
          >
            <option value="all">{t("items", "allStatuses")}</option>
            <option value="available">{t("items", "available")}</option>
            <option value="sold-out">{t("items", "soldOut")}</option>
            <option value="hidden">{t("items", "hidden")}</option>
            <option value="featured">{t("items", "featured")}</option>
          </select>
        </div>
        <Badge>
          {t(
            "items",
            filteredItems.length === 1 ? "resultsOne" : "results",
            { count: filteredItems.length },
          )}
        </Badge>
      </div>

      <Panel padding={false} className="admin-list">
        {filteredItems.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag size={22} />}
            title={
              draft.items.length ? t("items", "noMatch") : t("items", "firstItem")
            }
            description={
              draft.items.length
                ? t("items", "noMatchBody")
                : t("items", "firstItemBody")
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
                  {t("items", "clearFilters")}
                </Button>
              ) : (
                <Button onClick={openNewItem} disabled={!categories.length}>
                  <Plus size={15} />
                  {t("items", "add")}
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="admin-list-header admin-item-grid">
              <span>{t("items", "colItem")}</span>
              <span>{t("items", "colCategory")}</span>
              <span>{t("items", "colPrice")}</span>
              <span>{t("items", "colAvailability")}</span>
              <span>{t("items", "colVisibility")}</span>
              <span style={{ textAlign: "end" }}>{t("items", "colActions")}</span>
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
              <span>{t("items", "reorderHint")}</span>
            </div>
          </>
        )}
      </Panel>

      <Dialog
        open={modalOpen}
        title={editing ? t("items", "editTitle") : t("items", "addTitle")}
        description={t("items", "dialogDesc")}
        size="large"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {t("common", "cancel")}
            </Button>
            <Button
              onClick={() => void saveItem()}
              disabled={comparePriceInvalid}
            >
              {editing ? t("items", "saveChanges") : t("items", "add")}
            </Button>
          </>
        }
      >
        <form onSubmit={saveItem} className="admin-section-stack" noValidate>
          <LocalizedField
            label={t("items", "name")}
            placeholder={t("items", "namePlaceholder")}
            locales={enabledContentLocales(draft.business.languages)}
            value={itemName}
            onChange={setItemName}
            error={nameError}
          />
          <div className="admin-form-grid">
            <Field label={t("items", "category")} error={errors.categoryId?.message}>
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
              label={t("items", "price")}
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
              label={t("items", "compareAtPrice")}
              hint={t("common", "optional")}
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
          </div>

          <LocalizedField
            label={t("items", "shortDescription")}
            hint={t("items", "shortDescriptionHint")}
            placeholder={t("items", "shortDescriptionPlaceholder")}
            locales={enabledContentLocales(draft.business.languages)}
            value={itemShortDescription}
            onChange={setItemShortDescription}
            required={false}
            multiline
          />
          <LocalizedField
            label={t("items", "fullDescription")}
            hint={t("items", "fullDescriptionHint")}
            placeholder={t("items", "fullDescriptionPlaceholder")}
            locales={enabledContentLocales(draft.business.languages)}
            value={itemFullDescription}
            onChange={setItemFullDescription}
            required={false}
            multiline
          />

          <hr className="admin-divider" />

          <ImageUploader
            label={t("items", "photo")}
            description={t("items", "photoDesc")}
            value={image.url}
            fileId={image.fileId}
            kind="item"
            onChange={setImage}
          />

          <hr className="admin-divider" />

          <div className="admin-form-grid">
            <Field
              label={t("items", "tags")}
              hint={t("items", "tagsHint")}
              error={errors.tags?.message}
            >
              <input
                className="admin-input"
                placeholder={t("items", "tagsPlaceholder")}
                {...register("tags")}
              />
            </Field>
            <Field
              label={t("items", "dietary")}
              hint={t("items", "tagsHint")}
              error={errors.dietaryLabels?.message}
            >
              <input
                className="admin-input"
                placeholder={t("items", "dietaryPlaceholder")}
                {...register("dietaryLabels")}
              />
            </Field>
            <Field
              label={t("items", "allergens")}
              hint={t("items", "tagsHint")}
              error={errors.allergens?.message}
              className="admin-field--full"
            >
              <input
                className="admin-input"
                placeholder={t("items", "allergensPlaceholder")}
                {...register("allergens")}
              />
            </Field>
          </div>

          <div className="admin-form-grid">
            <PriceOptionsEditor
              label={t("items", "variations")}
              description={t("items", "variationsDesc")}
              values={variations}
              decimalDigits={decimalDigits}
              onChange={setVariations}
            />
            <PriceOptionsEditor
              label={t("items", "addons")}
              description={t("items", "addonsDesc")}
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
              label={t("items", "available")}
              description={t("items", "availableDesc")}
            />
            <Toggle
              checked={watchedVisible}
              onChange={(checked) =>
                setValue("isVisible", checked, { shouldDirty: true })
              }
              label={t("items", "visibleOnMenu")}
              description={t("items", "visibleDesc")}
            />
            <Toggle
              checked={watchedFeatured}
              onChange={(checked) =>
                setValue("isFeatured", checked, { shouldDirty: true })
              }
              label={t("items", "featured")}
              description={t("items", "featuredDesc")}
            />
          </div>

          <Field
            label={t("items", "internalNotes")}
            hint={t("items", "internalNotesHint")}
            error={errors.internalNotes?.message}
          >
            <textarea
              className="admin-textarea"
              placeholder={t("items", "internalNotesPlaceholder")}
              {...register("internalNotes")}
            />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title={t("items", "deleteTitle")}
        description={t("items", "deleteDesc")}
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t("common", "cancel")}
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
              {t("items", "deleteItem")}
            </Button>
          </>
        }
      >
        <Callout tone="warning" title={t("items", "cannotUndo")}>
          {deleteTarget
            ? `${
                deleteTarget.name[locale] ||
                Object.values(deleteTarget.name)[0] ||
                t("items", "thisItem")
              } and its variations will be deleted from the draft.`
            : ""}
        </Callout>
      </Dialog>
    </>
  );
}
