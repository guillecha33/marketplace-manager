import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // @ts-expect-error — prefer_related_applications es válido en el estándar PWA
    prefer_related_applications: false,
    name: "Marketplace Manager — Disfraces Mary",
    short_name: "Marketplace DM",
    description: "Panel de gestión de publicaciones y catálogo de Disfraces Mary",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#7c3aed",
    orientation: "portrait-primary",
    categories: ["productivity", "shopping"],
    icons: [
      {
        src: "/icon48.png",
        sizes: "48x48",
        type: "image/png",
      },
      {
        src: "/icon128.png",
        sizes: "128x128",
        type: "image/png",
      },
      {
        src: "/icon192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon512.png",
        sizes: "512x512",
        type: "image/png",
        // @ts-expect-error — 'purpose' es válido en el estándar aunque el tipo lo omita
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Agregar producto",
        short_name: "Agregar",
        description: "Registrar un nuevo producto en el catálogo",
        url: "/catalog?action=add&source=shortcut",
      },
      {
        name: "Inventario",
        short_name: "Inventario",
        description: "Ver y gestionar el inventario",
        url: "/inventory?source=shortcut",
      },
    ],
  };
}
