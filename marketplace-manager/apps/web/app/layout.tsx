import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/toaster";
import { PwaRegister } from "@/components/pwa-register";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { auth } from "@/lib/auth";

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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const userName = session?.user?.name ?? "";
  const userEmail = session?.user?.email ?? "";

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
        <AppShell role={role} userName={userName} userEmail={userEmail}>{children}</AppShell>
        <Toaster />
      </body>
    </html>
  );
}
