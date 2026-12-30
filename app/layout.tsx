import type { Metadata } from "next";
import localFont from "next/font/local";
import ProductAddedNotice from "../components/ProductAddedNotice";
import {homeDescription,homeTitle} from "../lib/local-presence.mjs";
import "./globals.css";
import "./pwa.css";
import "./experience.css";
import "./storefront-polish.css";
import "./local-store.css";

const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://dieteticasur.com.ar"),
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Dietética Sur", statusBarStyle: "default" },
  title: homeTitle,
  description: homeDescription,
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
    apple: "/admin/icon-192.png",
  },
  openGraph: {
    title: homeTitle,
    description: homeDescription,
    type: "website",
    locale: "es_AR",
    siteName: "Dietética Sur",
    url: "/",
    images: [
      {
        url: "/logo-sur-actual.webp",
        width: 2000,
        height: 2000,
        alt: "Dietética Sur, Talcahuano 1046, Mar del Plata",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: homeTitle,
    description: homeDescription,
    images: ["/logo-sur-actual.webp"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={geist.variable}>{children}<ProductAddedNotice/></body>
    </html>
  );
}
