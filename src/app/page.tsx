import type { Metadata } from "next";
import { cache } from "react";

import { PublicMenuExperience } from "@/components/public/menu-experience";
import { getPublicMenu } from "@/lib/menu/repository";
import type { LocalizedText, PublicMenu } from "@/lib/menu/types";

import "@/styles/public-menu.css";

export const revalidate = 60;
export const dynamic = "force-dynamic";

const loadPublicMenu = cache(() => getPublicMenu());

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

function menuMetadata(menu: PublicMenu): Metadata {
  const locale = menu.business.defaultLanguage;
  const name = resolveMetadataText(menu.business.name, locale);
  const description = resolveMetadataText(
    menu.business.shortDescription,
    locale,
  );

  return {
    title: {
      absolute: `${name || "Café"} — Digital Menu`,
    },
    description: description || "Browse the latest published café menu.",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  try {
    return menuMetadata(await loadPublicMenu());
  } catch {
    return {
      title: {
        absolute: "Menu temporarily unavailable — Digital Menu",
      },
      description: "The latest published menu could not be loaded.",
      robots: { index: false, follow: false },
    };
  }
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Let the route error boundary handle an unavailable public source. The
  // bundled development menu must never masquerade as a saved production menu.
  const menu = await loadPublicMenu();
  const { lang } = await searchParams;
  const requestedLocale = typeof lang === "string" ? lang : undefined;
  return (
    <PublicMenuExperience
      initialMenu={menu}
      initialLocale={requestedLocale}
      // A visitor arriving without a language in the URL has not chosen one
      // yet — a fresh QR scan rather than a return trip from a category page.
      showSplash={!requestedLocale}
    />
  );
}
