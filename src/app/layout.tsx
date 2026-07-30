import type { Metadata } from "next";
import { Toaster } from "sonner";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ),
  title: {
    default: "Serein Café — Digital Menu",
    template: "%s · Serein Café",
  },
  description:
    "Explore Serein Café’s seasonal coffee, cold drinks, bakery, and dessert menu.",
  applicationName: "Café Digital Menu",
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {children}
        <Toaster
          closeButton
          position="top-right"
          richColors
          toastOptions={{ className: "app-toast" }}
        />
      </body>
    </html>
  );
}
