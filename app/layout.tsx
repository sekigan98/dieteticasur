import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Dietética Sur | Productos naturales en Mar del Plata",
  description:
    "Dietética en Talcahuano 1046, Mar del Plata. Frutos secos, cereales, legumbres, semillas, especias y más. Consultanos por WhatsApp.",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title: "Dietética Sur",
    description: "Natural, rico y en Mar del Plata. Encontranos en Talcahuano 1046.",
    type: "website",
    locale: "es_AR",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={geist.variable}>{children}</body>
    </html>
  );
}
