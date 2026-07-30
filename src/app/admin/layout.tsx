import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminEditorProvider } from "@/components/admin/editor-context";
import "@/styles/admin.css";

export const metadata: Metadata = {
  title: {
    default: "Menu Studio",
    template: "%s · Menu Studio",
  },
  description: "Private café menu management dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AdminEditorProvider
      publishedFileId={
        process.env.GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID?.trim() || null
      }
    >
      <AdminShell>{children}</AdminShell>
    </AdminEditorProvider>
  );
}
