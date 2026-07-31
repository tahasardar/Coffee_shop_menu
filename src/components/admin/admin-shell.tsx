"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  Eye,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  RefreshCw,
  Send,
  Settings,
  Shapes,
  ShoppingBag,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { signOutOfAdmin } from "@/app/admin/settings/actions";
import { intlLocale, useLocale, type Translate } from "@/lib/i18n/context";
import { localeList, locales, type Locale } from "@/lib/i18n/locales";
import { useAdminEditor } from "./editor-context";
import { IconButton } from "./ui";

type NavKey =
  | "overview"
  | "business"
  | "categories"
  | "items"
  | "appearance"
  | "preview"
  | "publish";

const navigation = [
  { href: "/admin", key: "overview", icon: LayoutDashboard },
  { href: "/admin/business", key: "business", icon: Building2 },
  { href: "/admin/categories", key: "categories", icon: Shapes },
  { href: "/admin/items", key: "items", icon: ShoppingBag },
  { href: "/admin/appearance", key: "appearance", icon: Palette },
] satisfies Array<{ href: string; key: NavKey; icon: typeof LayoutDashboard }>;

const workflowNavigation = [
  { href: "/admin/preview", key: "preview", icon: Eye },
  { href: "/admin/publish", key: "publish", icon: Send },
] satisfies Array<{ href: string; key: NavKey; icon: typeof LayoutDashboard }>;

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  onClick,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      className={`admin-nav-link ${active ? "is-active" : ""}`}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <Icon size={18} strokeWidth={active ? 2.25 : 1.8} aria-hidden="true" />
      <span>{label}</span>
      {active ? (
        <motion.span
          layoutId="admin-active-nav"
          className="admin-nav-link__active"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
        />
      ) : null}
    </Link>
  );
}

function LanguageSwitcher({
  locale,
  setLocale,
  label,
}: {
  locale: Locale;
  setLocale: (next: Locale) => void;
  label: string;
}) {
  return (
    /*
      The native <select> is stretched invisibly across the whole row so the
      control keeps platform behaviour — the iOS wheel picker, keyboard support,
      screen-reader semantics — while the visible layout matches the rows above
      and below it.
    */
    <label className="admin-sidebar-row admin-language">
      <span className="admin-sidebar-row__icon" aria-hidden="true">
        <Languages size={17} />
      </span>
      <span className="admin-sidebar-row__text">
        <strong>{label}</strong>
        <small>{locales[locale].nativeName}</small>
      </span>
      <ChevronDown
        size={15}
        className="admin-sidebar-row__chevron"
        aria-hidden="true"
      />
      <select
        className="admin-language__select"
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
        aria-label={label}
      >
        {localeList.map((entry) => (
          <option key={entry.code} value={entry.code}>
            {entry.nativeName}
          </option>
        ))}
      </select>
    </label>
  );
}

function AccountBlock({
  accountEmail,
  accountName,
  t,
}: {
  accountEmail: string | null;
  accountName: string | null;
  t: Translate;
}) {
  const display = accountName?.trim() || accountEmail || t("account", "owner");
  const initials =
    display
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?";

  return (
    <div className="admin-sidebar-row admin-profile">
      <span className="admin-profile__avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="admin-sidebar-row__text">
        <strong title={display}>{display}</strong>
        <small>{t("account", "owner")}</small>
      </span>
      <form action={signOutOfAdmin}>
        <IconButton
          label={t("account", "signOut")}
          type="submit"
          className="admin-signout"
        >
          <LogOut size={16} />
        </IconButton>
      </form>
    </div>
  );
}

function SidebarContent({
  pathname,
  onNavigate,
  accountEmail,
  accountName,
}: {
  pathname: string;
  onNavigate?: () => void;
  accountEmail: string | null;
  accountName: string | null;
}) {
  const { driveStatus, driveConfigured } = useAdminEditor();
  const { t, locale, setLocale } = useLocale();
  const isActive = (href: string) =>
    href === "/admin" ? pathname === href : pathname.startsWith(href);

  return (
    <>
      <Link href="/admin" className="admin-brand" onClick={onNavigate}>
        <span className="admin-brand__mark" aria-hidden="true">
          <Image
            src="/images/daily-dose-logo.png"
            alt=""
            width={40}
            height={40}
            loading="eager"
          />
        </span>
        <span>
          <strong>Daily Dose Cafe</strong>
          <small>{t("brand", "workspace")}</small>
        </span>
      </Link>

      <nav className="admin-navigation" aria-label={t("nav", "dashboard")}>
        <p className="admin-nav-label">{t("nav", "manage")}</p>
        {navigation.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            icon={item.icon}
            label={t("nav", item.key)}
            active={isActive(item.href)}
            onClick={onNavigate}
          />
        ))}
        <p className="admin-nav-label admin-nav-label--spaced">
          {t("nav", "workflow")}
        </p>
        {workflowNavigation.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            icon={item.icon}
            label={t("nav", item.key)}
            active={isActive(item.href)}
            onClick={onNavigate}
          />
        ))}
      </nav>

      <div className="admin-sidebar__footer">
        <Link
          href="/admin/settings"
          className={`admin-sidebar-row admin-drive-card ${isActive("/admin/settings") ? "is-active" : ""}`}
          onClick={onNavigate}
        >
          <span className="admin-sidebar-row__icon admin-drive-card__icon">
            <span
              className={`admin-status-dot admin-status-dot--${
                driveStatus === "connected" && !driveConfigured
                  ? "checking"
                  : driveStatus
              }`}
              aria-hidden="true"
            />
            <Settings size={18} />
          </span>
          <span className="admin-sidebar-row__text">
            <strong>{t("drive", "title")}</strong>
            <small>
              {driveStatus === "connected"
                ? driveConfigured
                  ? t("drive", "connected")
                  : t("drive", "setupNeeded")
                : driveStatus === "checking"
                  ? t("drive", "checking")
                  : t("drive", "needsAttention")}
            </small>
          </span>
          <ChevronRight
            size={15}
            className="admin-sidebar-row__chevron"
            aria-hidden="true"
          />
        </Link>
        <LanguageSwitcher
          locale={locale}
          setLocale={setLocale}
          label={t("locale", "label")}
        />
        <AccountBlock
          accountEmail={accountEmail}
          accountName={accountName}
          t={t}
        />
      </div>
    </>
  );
}

const routeTitleKeys = {
  "/admin": "overview",
  "/admin/business": "businessProfile",
  "/admin/categories": "categories",
  "/admin/items": "items",
  "/admin/appearance": "appearance",
  "/admin/preview": "preview",
  "/admin/publish": "publish",
  "/admin/settings": "settings",
} as const;

/**
 * Shown when the saved menu could not be read and the editor is displaying the
 * bundled sample instead. Without it the sample is indistinguishable from a
 * real menu that lost its content, which is how a demo menu ends up published
 * over a live one.
 */
function DraftUnavailableBanner() {
  const { draftUnavailable, draftUnavailableReason, draftRecovered } =
    useAdminEditor();
  const { t } = useLocale();

  if (draftUnavailable) {
    return (
      <div className="admin-draft-warning" role="alert">
        <AlertTriangle size={17} />
        <div>
          <strong>{t("draftState", "unavailableTitle")}</strong>
          <p>{t("draftState", "unavailableBody")}</p>
          {draftUnavailableReason ? (
            // Deliberately untranslated: this is the raw error for diagnosis.
            // LTR regardless of interface language, or the punctuation of an
            // English error lands on the wrong side.
            <code className="admin-draft-warning__reason" dir="ltr">
              {draftUnavailableReason}
            </code>
          ) : null}
        </div>
      </div>
    );
  }

  if (draftRecovered) {
    return (
      <div
        className="admin-draft-warning admin-draft-warning--recovered"
        role="status"
      >
        <RefreshCw size={17} />
        <div>
          <strong>{t("draftState", "recoveredTitle")}</strong>
          <p>{t("draftState", "recoveredBody")}</p>
        </div>
      </div>
    );
  }

  return null;
}

export function AdminShell({
  children,
  accountEmail = null,
  accountName = null,
}: {
  children: ReactNode;
  accountEmail?: string | null;
  accountName?: string | null;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const { saveState, lastSavedAt, retrySave } = useAdminEditor();
  const { t, locale, dir } = useLocale();
  // The drawer is anchored to the inline-start edge, which is the right side
  // in Arabic and Badini.
  const offscreenX = dir === "rtl" ? "100%" : "-100%";
  const titleKey =
    routeTitleKeys[pathname as keyof typeof routeTitleKeys] ?? "dashboard";
  const title = t("nav", titleKey);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    if (!mobileOpen) return;
    const previousFocus = document.activeElement;
    const drawer = mobileDrawerRef.current;
    const focusable = () =>
      Array.from(
        drawer?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    const animationFrame = window.requestAnimationFrame(() => {
      focusable()[0]?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      const first = elements[0];
      const last = elements.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [mobileOpen]);

  const saveLabel =
    saveState === "saving"
      ? t("saveState", "saving")
      : saveState === "unsaved"
        ? t("saveState", "unsaved")
        : saveState === "error"
          ? t("saveState", "error")
          : lastSavedAt
            ? t("saveState", "savedAt", {
                time: new Intl.DateTimeFormat(intlLocale(locale), {
                  hour: "numeric",
                  minute: "2-digit",
                }).format(lastSavedAt),
              })
            : t("saveState", "allSaved");

  return (
    <div className="admin-app">
      <aside className="admin-sidebar" aria-label={t("nav", "sidebar")}>
        <SidebarContent
          pathname={pathname}
          accountEmail={accountEmail}
          accountName={accountName}
        />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <>
            <motion.button
              type="button"
              aria-label={t("nav", "closeNavigation")}
              className="admin-mobile-backdrop"
              onClick={() => setMobileOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              ref={mobileDrawerRef}
              className="admin-mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={t("nav", "dashboard")}
              initial={{ x: offscreenX }}
              animate={{ x: 0 }}
              exit={{ x: offscreenX }}
              transition={{ type: "spring", stiffness: 370, damping: 38 }}
            >
              <IconButton
                label={t("nav", "closeNavigation")}
                className="admin-mobile-drawer__close"
                onClick={() => setMobileOpen(false)}
              >
                <X size={20} />
              </IconButton>
              <SidebarContent
                pathname={pathname}
                onNavigate={() => setMobileOpen(false)}
                accountEmail={accountEmail}
                accountName={accountName}
              />
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <IconButton
              label={t("nav", "openNavigation")}
              className="admin-mobile-menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={21} />
            </IconButton>
            <span className="admin-topbar__crumb">{t("brand", "studio")}</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{title}</strong>
          </div>
          <div className="admin-topbar__right">
            {saveState === "error" ? (
              <button
                type="button"
                className="admin-save-state admin-save-state--error"
                onClick={retrySave}
              >
                <RefreshCw size={14} />
                {saveLabel}
              </button>
            ) : (
              <span
                className={`admin-save-state admin-save-state--${saveState}`}
                role="status"
                aria-live="polite"
              >
                <span aria-hidden="true" />
                {saveLabel}
              </span>
            )}
            <Link
              href="/"
              target="_blank"
              className="admin-view-menu"
              title={t("topbar", "viewLiveMenuTitle")}
            >
              <Eye size={16} />
              <span>{t("topbar", "viewLiveMenu")}</span>
            </Link>
          </div>
        </header>

        <main className="admin-content">
          <DraftUnavailableBanner />
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 7 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>

        <nav className="admin-bottom-nav" aria-label={t("nav", "mobileNav")}>
          {[
            navigation[0],
            navigation[2],
            navigation[3],
            workflowNavigation[1],
          ].map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/admin"
                ? pathname === item.href
                : pathname.startsWith(item.href);
            return (
              <Link
                href={item.href}
                key={item.href}
                className={active ? "is-active" : ""}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={19} />
                <span>{t("nav", item.key === "items" ? "itemsShort" : item.key)}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
