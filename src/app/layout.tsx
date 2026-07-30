import type { Metadata } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";

import {
  DEFAULT_LOCALE,
  localeBootstrapScript,
  locales,
} from "@/lib/i18n/locales";

import "./globals.css";

const rabar = localFont({
  src: "../../assets/fonts/rabar.ttf",
  display: "swap",
  style: "normal",
  variable: "--font-rabar",
  weight: "400",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ),
  title: {
    default: "Daily Dose Cafe",
    template: "%s · Daily Dose Cafe",
  },
  description: "Browse the latest published café menu.",
  applicationName: "Daily Dose Cafe",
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
    <html
      className={rabar.variable}
      data-scroll-behavior="smooth"
      lang={locales[DEFAULT_LOCALE].htmlLang}
      dir={locales[DEFAULT_LOCALE].dir}
      suppressHydrationWarning
    >
      <head>
        {/*
          Applies the saved locale to <html> before first paint. Without it a
          reader whose language differs from the default would see one frame of
          the wrong text direction on every navigation.
        */}
        <script
          dangerouslySetInnerHTML={{ __html: localeBootstrapScript() }}
        />
      </head>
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
