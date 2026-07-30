import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PublicCategoryExperience } from "@/components/public/category-experience";
import { getPublicMenu } from "@/lib/menu/repository";
import type { LocalizedText, PublicMenu } from "@/lib/menu/types";

import "@/styles/public-menu.css";

export const revalidate = 60;
export const dynamic = "force-dynamic";

const loadPublicMenu = cache(() => getPublicMenu());

type CategoryPageProps = {
  params: Promise<{ categoryId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function resolveMetadataText(
  value: LocalizedText,
  preferredLocale: string,
): string {
  return (
    value[preferredLocale] ||
    value.en ||
    Object.values(value).find(Boolean) ||
    ""
  );
}

function findCategory(menu: PublicMenu, categoryId: string) {
  return menu.categories.find((category) => category.id === categoryId);
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { categoryId } = await params;
  try {
    const menu = await loadPublicMenu();
    const category = findCategory(menu, categoryId);
    if (!category) {
      return {
        title: { absolute: "Category not found — Digital Menu" },
        robots: { index: false, follow: false },
      };
    }

    const locale = menu.business.defaultLanguage;
    const businessName = resolveMetadataText(menu.business.name, locale);
    const categoryName = resolveMetadataText(category.name, locale);
    const description = resolveMetadataText(category.description, locale);

    return {
      title: {
        absolute: `${categoryName} — ${businessName || "Café"}`,
      },
      description:
        description || `Browse every item in ${categoryName}.`,
    };
  } catch {
    return {
      title: { absolute: "Menu temporarily unavailable — Digital Menu" },
      description: "The latest published menu could not be loaded.",
      robots: { index: false, follow: false },
    };
  }
}

export default async function CategoryPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const { categoryId } = await params;
  const { lang } = await searchParams;

  // As on the home page, an unavailable public source is left to the route
  // error boundary so the bundled development menu can never stand in for a
  // published one.
  const menu = await loadPublicMenu();
  if (!findCategory(menu, categoryId)) {
    notFound();
  }

  return (
    <PublicCategoryExperience
      initialMenu={menu}
      categoryId={categoryId}
      initialLocale={typeof lang === "string" ? lang : undefined}
    />
  );
}
