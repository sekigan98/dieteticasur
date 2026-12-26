import type { Metadata } from "next";
import localFont from "next/font/local";
import ProductAddedNotice from "../components/ProductAddedNotice";
import "./globals.css";
import "./pwa.css";
import "./experience.css";
import "./storefront-polish.css";

const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://dieteticasur.com.ar"),
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Dietética Sur", statusBarStyle: "default" },
  title: "Dietética Sur | Tu pedido, a tu medida",
  description:
    "Elegí productos naturales por gramos o por unidad, calculá tu pedido y coordiná por WhatsApp. Retiro en Talcahuano 1046, la feria o Uber a tu cargo.",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
    apple: "/admin/icon-192.png",
  },
  openGraph: {
    title: "Dietética Sur",
    description: "Natural, rico y en Mar del Plata. Encontranos en Talcahuano 1046.",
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
    title: "Dietética Sur",
    description: "Natural, rico y en Mar del Plata. Encontranos en Talcahuano 1046.",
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
