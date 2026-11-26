import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/toaster";
import { PwaRegister } from "@/components/pwa-register";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Publicador de Ventas — Disfraces Mary",
  description: "Gestión de catálogo y publicaciones de Disfraces Mary",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Publicador",
  },
};

export const viewport: Viewport = {
  themeColor: "#7c3aed",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={inter.variable}>
      <head>
        <link rel="apple-touch-icon" sizes="192x192" href="/icon192.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Publicador" />
      </head>
      <body>
        <PwaRegister />
        <PwaInstallPrompt />
        <AppShell>{children}</AppShell>
        <Toaster />
      </body>
    </html>
  );
}
