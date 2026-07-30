import type { Metadata } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";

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
      lang="en"
      suppressHydrationWarning
    >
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
