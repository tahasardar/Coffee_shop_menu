"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  ChevronRight,
  CircleHelp,
  Eye,
  LayoutDashboard,
  Menu,
  Palette,
  PanelLeftClose,
  RefreshCw,
  Send,
  Settings,
  Shapes,
  ShoppingBag,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAdminEditor } from "./editor-context";
import { IconButton } from "./ui";

const navigation = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/business", label: "Business", icon: Building2 },
  { href: "/admin/categories", label: "Categories", icon: Shapes },
  { href: "/admin/items", label: "Menu items", icon: ShoppingBag },
  { href: "/admin/appearance", label: "Appearance", icon: Palette },
];

const workflowNavigation = [
  { href: "/admin/preview", label: "Preview", icon: Eye },
  { href: "/admin/publish", label: "Publish", icon: Send },
];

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

function SidebarContent({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const { driveStatus, driveConfigured } = useAdminEditor();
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
          <small>Menu workspace</small>
        </span>
      </Link>

      <nav className="admin-navigation" aria-label="Dashboard">
        <p className="admin-nav-label">Manage</p>
        {navigation.map((item) => (
          <NavLink
            key={item.href}
            {...item}
            active={isActive(item.href)}
            onClick={onNavigate}
          />
        ))}
        <p className="admin-nav-label admin-nav-label--spaced">Workflow</p>
        {workflowNavigation.map((item) => (
          <NavLink
            key={item.href}
            {...item}
            active={isActive(item.href)}
            onClick={onNavigate}
          />
        ))}
      </nav>

      <div className="admin-sidebar__footer">
        <Link
          href="/admin/settings"
          className={`admin-drive-card ${isActive("/admin/settings") ? "is-active" : ""}`}
          onClick={onNavigate}
        >
          <span className="admin-drive-card__icon">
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
          <span>
            <strong>Google Drive</strong>
            <small>
              {driveStatus === "connected"
                ? driveConfigured
                  ? "Connected"
                  : "Setup needed"
                : driveStatus === "checking"
                  ? "Checking connection"
                  : "Needs attention"}
            </small>
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
        <button className="admin-profile" type="button">
          <span className="admin-profile__avatar" aria-hidden="true">
            AM
          </span>
          <span>
            <strong>Admin Manager</strong>
            <small>Owner</small>
          </span>
          <CircleHelp size={17} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

const routeTitles: Record<string, string> = {
  "/admin": "Overview",
  "/admin/business": "Business profile",
  "/admin/categories": "Categories",
  "/admin/items": "Menu items",
  "/admin/appearance": "Appearance",
  "/admin/preview": "Preview",
  "/admin/publish": "Publish",
  "/admin/settings": "Settings",
};

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const { saveState, lastSavedAt, retrySave } = useAdminEditor();
  const title = routeTitles[pathname] ?? "Dashboard";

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
      ? "Saving changes…"
      : saveState === "unsaved"
        ? "Unsaved changes"
        : saveState === "error"
          ? "Save failed"
          : lastSavedAt
            ? `Saved ${new Intl.DateTimeFormat("en", {
                hour: "numeric",
                minute: "2-digit",
              }).format(lastSavedAt)}`
            : "All changes saved";

  return (
    <div className="admin-app">
      <aside className="admin-sidebar" aria-label="Dashboard sidebar">
        <SidebarContent pathname={pathname} />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <>
            <motion.button
              type="button"
              aria-label="Close navigation"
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
              aria-label="Dashboard navigation"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 370, damping: 38 }}
            >
              <IconButton
                label="Close navigation"
                className="admin-mobile-drawer__close"
                onClick={() => setMobileOpen(false)}
              >
                <X size={20} />
              </IconButton>
              <SidebarContent
                pathname={pathname}
                onNavigate={() => setMobileOpen(false)}
              />
            </motion.aside>
          </>
        ) : null}
      </AnimatePresence>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <IconButton
              label="Open navigation"
              className="admin-mobile-menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={21} />
            </IconButton>
            <PanelLeftClose
              size={18}
              className="admin-topbar__sidebar-icon"
              aria-hidden="true"
            />
            <span className="admin-topbar__crumb">Menu Studio</span>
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
              title="Open live menu in a new tab"
            >
              <Eye size={16} />
              <span>View live menu</span>
            </Link>
          </div>
        </header>

        <main className="admin-content">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 7 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>

        <nav className="admin-bottom-nav" aria-label="Mobile dashboard">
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
                <span>{item.label === "Menu items" ? "Items" : item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
