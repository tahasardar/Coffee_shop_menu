"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Coffee } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, useMemo, useState } from "react";

import {
  animationProps,
  ItemCard,
  ItemDialog,
  LABELS,
  LanguageMenu,
  SiteFooter,
} from "./menu-experience";
import {
  MENU_LOCALES,
  normalizeLocale,
  normalizePublicMenu,
  resolveText,
  type MenuItemView,
  type MenuLocale,
} from "./menu-model";

type PublicCategoryExperienceProps = {
  initialMenu: unknown;
  categoryId: string;
  /** Carried in the query string so the page opens in the language the visitor was already reading. */
  initialLocale?: string;
};

export function PublicCategoryExperience({
  initialMenu,
  categoryId,
  initialLocale,
}: PublicCategoryExperienceProps) {
  const menu = useMemo(() => normalizePublicMenu(initialMenu), [initialMenu]);
  const [locale, setLocale] = useState<MenuLocale>(
    () =>
      normalizeLocale(initialLocale) ??
      normalizeLocale(menu.business.defaultLanguage) ??
      "kmr",
  );
  const [selectedItem, setSelectedItem] = useState<MenuItemView | null>(null);
  const reduceMotion = useReducedMotion();

  const labels = LABELS[locale];
  const direction = locale === "en" ? "ltr" : "rtl";
  const fallbackLocale = menu.business.defaultLanguage || "en";
  const name = resolveText(menu.business.name, locale, fallbackLocale);

  const categoryIndex = menu.categories.findIndex(
    (entry) => entry.id === categoryId,
  );
  const category = menu.categories[categoryIndex];
  const items = useMemo(
    () => menu.items.filter((item) => item.categoryId === categoryId),
    [menu.items, categoryId],
  );

  const languages = Array.from(
    new Set(
      [
        menu.business.defaultLanguage,
        ...menu.business.languages,
        ...MENU_LOCALES,
      ]
        .map((language) => normalizeLocale(language))
        .filter((language): language is MenuLocale => Boolean(language)),
    ),
  );

  const themeStyle = {
    "--pm-primary": menu.business.primaryColor,
    "--pm-accent": menu.business.accentColor,
  } as CSSProperties;

  // The language stays in the URL so switching it here and going back does not
  // silently drop the visitor into the menu's default language.
  const homeHref = `/?lang=${locale}`;
  const categoryName = category
    ? resolveText(category.name, locale, fallbackLocale)
    : "";
  const categoryDescription = category
    ? resolveText(category.description, locale, fallbackLocale)
    : "";

  return (
    <div
      className="public-menu pm-category-page"
      dir={direction}
      lang={locale === "kmr" ? "kmr-Arab" : locale}
      style={themeStyle}
    >
      <header className="pm-header is-compact">
        <Link className="pm-brand" href={homeHref}>
          {menu.business.logoUrl ? (
            <span className="pm-brand-logo pm-brand-logo-image">
              <Image
                src={menu.business.logoUrl}
                alt=""
                fill
                sizes="42px"
                unoptimized={/^https?:\/\//i.test(menu.business.logoUrl)}
              />
            </span>
          ) : (
            <span className="pm-brand-logo" aria-hidden="true">
              <Coffee size={20} strokeWidth={1.6} />
            </span>
          )}
          <span className="pm-brand-name">{name}</span>
        </Link>
        <nav className="pm-header-links" aria-label={labels.primaryNav}>
          <Link href={homeHref}>{labels.menu}</Link>
          <Link href={`${homeHref}#visit`}>{labels.visit}</Link>
        </nav>
        <LanguageMenu
          locale={locale}
          languages={languages}
          label={labels.language}
          reduceMotion={reduceMotion}
          onSelect={setLocale}
        />
      </header>

      <main className="pm-category-main">
        <Link className="pm-back-link" href={homeHref}>
          {/* Mirrored with the page direction so it always points "back". */}
          <ArrowLeft size={15} aria-hidden="true" className="pm-back-icon" />
          {labels.backToMenu}
        </Link>

        {category ? (
          <>
            <motion.div
              className="pm-category-page-head"
              {...animationProps(reduceMotion)}
            >
              <span className="pm-category-count" aria-hidden="true">
                {String(categoryIndex + 1).padStart(2, "0")}
              </span>
              <h1>{categoryName}</h1>
              {categoryDescription ? <p>{categoryDescription}</p> : null}
              <span className="pm-category-page-total">
                {items.length}
                <i>{labels.allItems}</i>
              </span>
            </motion.div>

            {items.length > 0 ? (
              <div className="pm-item-grid">
                {items.map((item, index) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    index={index}
                    locale={locale}
                    fallbackLocale={fallbackLocale}
                    currency={menu.business.currency}
                    labels={labels}
                    onOpen={setSelectedItem}
                  />
                ))}
              </div>
            ) : (
              <div className="pm-empty-state" role="status">
                <h2>{labels.emptyTitle}</h2>
                <p>{labels.emptyCopy}</p>
              </div>
            )}
          </>
        ) : (
          <div className="pm-empty-state" role="status">
            <h2>{labels.noResults}</h2>
            <p>{labels.noResultsCopy}</p>
          </div>
        )}
      </main>

      <SiteFooter
        name={name}
        labels={labels}
        publishedAt={menu.publishedAt}
        logoUrl={menu.business.logoUrl}
        brandHref={homeHref}
        menuHref={homeHref}
        visitHref={`${homeHref}#visit`}
      />

      <ItemDialog
        item={selectedItem}
        locale={locale}
        fallbackLocale={fallbackLocale}
        currency={menu.business.currency}
        labels={labels}
        onDismiss={() => setSelectedItem(null)}
      />
    </div>
  );
}
