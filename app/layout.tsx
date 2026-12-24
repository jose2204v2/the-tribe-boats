import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "THE TRIBE Boats",
    template: "%s · THE TRIBE Boats",
  },
  description:
    "Plataforma SaaS de reservas de charter en Ibiza: agencias, armadores, proveedores de servicios y tripulación.",
  applicationName: "THE TRIBE",
  keywords: ["charter", "Ibiza", "barcos", "reservas", "náutica", "SaaS"],
  // Branding oficial 2026: icono de THE TRIBE normalizado en public/brand.
  // Variante clara/oscura según el esquema de color del navegador.
  icons: {
    icon: [
      {
        url: "/brand/tribe-icon-black.png",
        type: "image/png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/brand/tribe-icon-white.png",
        type: "image/png",
        media: "(prefers-color-scheme: dark)",
      },
    ],
    apple: [
      { url: "/brand/tribe-icon-black.png", media: "(prefers-color-scheme: light)" },
      { url: "/brand/tribe-icon-white.png", media: "(prefers-color-scheme: dark)" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#F8FAFC",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-lux-mist text-lux-ink antialiased">
        {children}
      </body>
    </html>
  );
}
