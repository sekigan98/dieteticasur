import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.dieteticasur.com.ar"),
  title: "Dietética Sur | Productos naturales en Mar del Plata",
  description:
    "Dietética en Talcahuano 1046, Mar del Plata. Frutos secos, cereales, legumbres, semillas, especias y más. Consultanos por WhatsApp.",
  alternates: {
    canonical: "/",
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
    siteName: "Dietética Sur",
    url: "/",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Dietética Sur, Talcahuano 1046, Mar del Plata",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Dietética Sur",
    description: "Natural, rico y en Mar del Plata. Encontranos en Talcahuano 1046.",
    images: ["/og.png"],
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
