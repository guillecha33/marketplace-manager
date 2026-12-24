import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    prefer_related_applications: false,
    name: "Disfraces Mary",
    short_name: "Disfraces Mary",
    description: "Catálogo y publicaciones de Disfraces Mary",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#FAF9F6",
    theme_color: "#B88A44",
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
        purpose: "any",
      },
      {
        src: "/icon512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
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
      {
        name: "Subir foto",
        short_name: "Foto",
        description: "Subir foto de un producto nuevo",
        url: "/editor?source=shortcut",
      },
    ],
  };
}
