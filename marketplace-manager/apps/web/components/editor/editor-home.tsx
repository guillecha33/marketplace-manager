"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface DraftProduct {
  id: string;
  title: string;
  description: string;
  status: string;
  createdAt: string;
  images: { id: string; url: string; order: number }[];
}

interface EditorHomeProps {
  userId: string;
}

export function EditorHome({ userId }: EditorHomeProps) {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<DraftProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void loadDrafts();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function loadDrafts() {
    setLoading(true);
    try {
      const res = await fetch("/api/editor/products");
      if (res.ok) {
        const data = await res.json() as { products: DraftProduct[] };
        setDrafts(data.products);
      }
    } catch {
      // Silencioso — la UI muestra estado vacío
    } finally {
      setLoading(false);
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    // Serializar los archivos en sessionStorage no es posible directamente.
    // Usamos un array en memoria con un id temporal guardado en sessionStorage.
    const fileArray = Array.from(files);
    // Guardar en un Map global temporal (evita serializar binarios)
    (window as unknown as Record<string, unknown>).__editorPendingFiles = fileArray;
    sessionStorage.setItem("editor-pending-files-count", String(fileArray.length));
    router.push("/editor/producto/nuevo");
  }

  return (
    <div className="space-y-6">
      {/* Acciones principales */}
      <section>
        <h2 className="text-base font-semibold text-gray-700 mb-3">Agregar producto</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Tomar foto */}
          <button
            onClick={() => cameraInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 h-28
                       bg-white rounded-xl border-2 border-dashed border-purple-200
                       hover:border-purple-400 hover:bg-purple-50 transition-colors
                       text-gray-700"
          >
            <span className="text-3xl">📷</span>
            <span className="text-sm font-medium">Tomar foto</span>
          </button>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          {/* Elegir galería */}
          <button
            onClick={() => galleryInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 h-28
                       bg-white rounded-xl border-2 border-dashed border-purple-200
                       hover:border-purple-400 hover:bg-purple-50 transition-colors
                       text-gray-700"
          >
            <span className="text-3xl">🖼️</span>
            <span className="text-sm font-medium">Elegir galería</span>
          </button>
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>

        <button
          onClick={() => router.push("/editor/producto/nuevo")}
          className="mt-3 w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                     text-white font-medium text-sm transition-colors"
        >
          Nuevo producto
        </button>
      </section>

      {/* Borradores */}
      <section>
        <h2 className="text-base font-semibold text-gray-700 mb-3">Mis borradores</h2>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl p-4 flex gap-3 animate-pulse">
                <div className="w-16 h-16 bg-gray-200 rounded-lg flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 rounded w-3/4" />
                  <div className="h-3 bg-gray-200 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : drafts.length === 0 ? (
          <div className="bg-white rounded-xl p-6 text-center text-gray-400 text-sm">
            No tienes borradores todavía.
            <br />
            Toma una foto para empezar.
          </div>
        ) : (
          <div className="space-y-3">
            {drafts.map((draft) => (
              <button
                key={draft.id}
                onClick={() => router.push(`/editor/producto/${draft.id}`)}
                className="w-full bg-white rounded-xl p-4 flex gap-3 items-start
                           hover:bg-gray-50 transition-colors text-left"
              >
                {/* Miniatura portada */}
                {draft.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={draft.images[0].url}
                    alt={draft.title}
                    className="w-16 h-16 object-cover rounded-lg flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 bg-gray-100 rounded-lg flex-shrink-0
                                  flex items-center justify-center text-2xl">
                    📦
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 text-sm truncate">
                    {draft.title || "Sin nombre"}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {new Date(draft.createdAt).toLocaleDateString("es-MX", {
                      day: "numeric",
                      month: "short",
                    })}
                  </p>
                  <span className="inline-block mt-1 text-xs bg-yellow-100 text-yellow-700
                                   px-2 py-0.5 rounded-full">
                    Borrador
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
