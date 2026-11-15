import { useState } from "react";
import type { Product, Draft, Group, PublishResult } from "../types";
import { confirmListing } from "../api";
import { IconCopy, IconCheck, IconExternalLink } from "./Icons";

interface Props {
  product: Product | null;
  drafts: Draft[];
  groups: Group[];
  onResultSaved: (result: PublishResult) => void;
}

export function TabPrepare({ product, drafts, groups, onResultSaved }: Props) {
  const [selectedDraft, setSelectedDraft] = useState<Draft | null>(null);
  const [destination, setDestination] = useState<"marketplace" | "group">("marketplace");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [fbUrl, setFbUrl] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmSuccess, setConfirmSuccess] = useState(false);

  if (!product) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2 p-6">
        <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
        </svg>
        <p className="text-sm text-center">Selecciona un producto en la pestaña Catálogo para preparar su publicación.</p>
      </div>
    );
  }

  const cover = product.images.find((i) => i.isCover) ?? product.images[0];
  const displayPrice = product.salePrice ?? product.price;

  async function copyText(text: string, field: string) {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  }

  function openMarketplace() {
    chrome.tabs.create({ url: "https://www.facebook.com/marketplace/create/item" });
  }

  function openGroup(url: string) {
    chrome.tabs.create({ url });
  }

  async function handleConfirm() {
    if (!fbUrl.trim()) {
      setConfirmError("Ingresa la URL del anuncio publicado en Facebook.");
      return;
    }
    setConfirming(true);
    setConfirmError(null);
    try {
      const group = groups.find((g) => g.id === selectedGroupId);
      await confirmListing({
        productId: product.id,
        draftId: selectedDraft?.id,
        fbUrl: fbUrl.trim(),
        groupId: destination === "group" ? selectedGroupId : undefined,
      });

      const result: PublishResult = {
        productId: product.id,
        productTitle: product.title,
        draftTitle: selectedDraft?.title ?? product.title,
        destination,
        groupId: destination === "group" ? selectedGroupId : undefined,
        groupName: destination === "group" ? group?.name : undefined,
        timestamp: new Date().toISOString(),
        status: "confirmed",
        fbUrl: fbUrl.trim(),
      };

      // Guardar en chrome.storage.local
      chrome.storage.local.get("publishResults", (data) => {
        const existing = (data["publishResults"] as PublishResult[] | undefined) ?? [];
        const updated = [result, ...existing].slice(0, 100);
        chrome.storage.local.set({ publishResults: updated });
      });

      onResultSaved(result);
      setConfirmSuccess(true);
      setFbUrl("");
      setTimeout(() => setConfirmSuccess(false), 3000);
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : "Error al confirmar");
    } finally {
      setConfirming(false);
    }
  }

  const draftTitle = selectedDraft?.title ?? product.title;
  const draftDescription =
    selectedDraft?.description ?? product.description;

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Producto seleccionado */}
      <div className="flex items-center gap-3 p-3 border-b border-gray-200 bg-gray-50">
        {cover ? (
          <img src={cover.url} alt={product.title} className="w-10 h-10 object-cover rounded" />
        ) : (
          <div className="w-10 h-10 bg-gray-200 rounded" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{product.title}</p>
          <p className="text-xs text-gray-500">{product.sku} · ${displayPrice}</p>
        </div>
      </div>

      <div className="p-3 space-y-4">
        {/* Selección de borrador */}
        {drafts.length > 0 && (
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Borrador
            </label>
            <select
              className="mt-1 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={selectedDraft?.id ?? ""}
              onChange={(e) => {
                const d = drafts.find((d) => d.id === e.target.value) ?? null;
                setSelectedDraft(d);
              }}
            >
              <option value="">— Usar datos del producto —</option>
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Título */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Título
            </label>
            <button
              onClick={() => copyText(draftTitle, "title").catch(console.error)}
              className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
            >
              {copiedField === "title" ? (
                <><IconCheck className="w-3 h-3 text-green-500" /> Copiado</>
              ) : (
                <><IconCopy className="w-3 h-3" /> Copiar</>
              )}
            </button>
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 text-gray-800">
            {draftTitle}
          </div>
        </div>

        {/* Descripción */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Descripción
            </label>
            <button
              onClick={() => copyText(draftDescription, "desc").catch(console.error)}
              className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
            >
              {copiedField === "desc" ? (
                <><IconCheck className="w-3 h-3 text-green-500" /> Copiado</>
              ) : (
                <><IconCopy className="w-3 h-3" /> Copiar</>
              )}
            </button>
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 text-gray-800 max-h-32 overflow-y-auto whitespace-pre-wrap">
            {draftDescription}
          </div>
        </div>

        {/* Precio */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Precio
            </label>
            <button
              onClick={() => copyText(String(displayPrice), "price").catch(console.error)}
              className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
            >
              {copiedField === "price" ? (
                <><IconCheck className="w-3 h-3 text-green-500" /> Copiado</>
              ) : (
                <><IconCopy className="w-3 h-3" /> Copiar</>
              )}
            </button>
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 font-semibold text-blue-700">
            ${displayPrice}
          </div>
        </div>

        {/* Destino */}
        <div>
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            Destino
          </label>
          <div className="mt-1 flex gap-2">
            <button
              onClick={() => setDestination("marketplace")}
              className={`flex-1 text-sm py-1.5 rounded-md border transition-colors ${
                destination === "marketplace"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              Marketplace
            </button>
            <button
              onClick={() => setDestination("group")}
              className={`flex-1 text-sm py-1.5 rounded-md border transition-colors ${
                destination === "group"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              Grupo
            </button>
          </div>
        </div>

        {/* Selector de grupo */}
        {destination === "group" && groups.length > 0 && (
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
              Grupo
            </label>
            <select
              className="mt-1 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
            >
              <option value="">— Seleccionar grupo —</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.city})
                </option>
              ))}
            </select>
            {selectedGroupId && (
              <button
                onClick={() => {
                  const g = groups.find((g) => g.id === selectedGroupId);
                  if (g) openGroup(g.fbUrl);
                }}
                className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
              >
                <IconExternalLink className="w-3 h-3" /> Abrir grupo en Facebook
              </button>
            )}
          </div>
        )}

        {/* Botón abrir Facebook */}
        {destination === "marketplace" && (
          <button
            onClick={openMarketplace}
            className="w-full flex items-center justify-center gap-2 text-sm bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-md transition-colors"
          >
            <IconExternalLink className="w-4 h-4" />
            Abrir Facebook Marketplace
          </button>
        )}

        {/* Confirmar publicación */}
        <div className="border-t border-gray-200 pt-3">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
            Confirmar publicación
          </label>
          <p className="text-xs text-gray-400 mt-0.5">
            Pega aquí la URL del anuncio que creaste manualmente en Facebook.
          </p>
          <input
            type="url"
            placeholder="https://www.facebook.com/marketplace/item/..."
            value={fbUrl}
            onChange={(e) => setFbUrl(e.target.value)}
            className="mt-2 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {confirmError && (
            <p className="text-xs text-red-600 mt-1">{confirmError}</p>
          )}
          {confirmSuccess && (
            <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
              <IconCheck className="w-3 h-3" /> Publicación confirmada y guardada
            </p>
          )}
          <button
            onClick={() => handleConfirm().catch(console.error)}
            disabled={confirming}
            className="mt-2 w-full text-sm bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white py-2 rounded-md transition-colors"
          >
            {confirming ? "Guardando..." : "Confirmar publicado"}
          </button>
        </div>
      </div>
    </div>
  );
}
