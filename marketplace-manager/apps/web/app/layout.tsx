import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/toaster";
import { PwaRegister } from "@/components/pwa-register";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Marketplace Manager — Disfraces Mary",
  description: "Panel de gestión de publicaciones de Facebook Marketplace",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Marketplace DM",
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
        <meta name="apple-mobile-web-app-title" content="Marketplace DM" />
      </head>
      <body>
        <PwaRegister />
        <AppShell>{children}</AppShell>
        <Toaster />
      </body>
    </html>
  );
}
