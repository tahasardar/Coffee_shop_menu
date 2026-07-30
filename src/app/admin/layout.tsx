import type { Metadata } from "next";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminEditorProvider } from "@/components/admin/editor-context";
import { LocaleProvider } from "@/lib/i18n/context";
import { getRequestLocale } from "@/lib/i18n/server";
import "@/styles/admin.css";

export const metadata: Metadata = {
  title: {
    default: "Daily Dose Cafe Admin",
    template: "%s · Daily Dose Cafe Admin",
  },
  description: "Private Daily Dose Cafe menu management dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [session, locale] = await Promise.all([auth(), getRequestLocale()]);

  return (
    <LocaleProvider initialLocale={locale}>
      <AdminEditorProvider
        publishedFileId={
          process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim() || null
        }
        publishedFolderLink={process.env.DATA_DRIVE_LINK?.trim() || null}
      >
        <AdminShell
          accountEmail={session?.user?.email ?? null}
          accountName={session?.user?.name ?? null}
        >
          {children}
        </AdminShell>
      </AdminEditorProvider>
    </LocaleProvider>
  );
}
