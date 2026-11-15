import { useEffect, useState } from "react";
import type { Product, Draft, Group, PublishResult } from "../types";
import { fetchProducts, fetchGroups, checkServerAvailable } from "../api";
import { TabCatalog } from "./TabCatalog";
import { TabPrepare } from "./TabPrepare";
import { TabGroups } from "./TabGroups";
import { TabHistory } from "./TabHistory";
import { IconBox, IconClipboard, IconUsers, IconClock, IconAlertCircle } from "./Icons";

type Tab = "catalog" | "prepare" | "groups" | "history";

const TABS: { id: Tab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: "catalog", label: "Catálogo", Icon: IconBox },
  { id: "prepare", label: "Preparar", Icon: IconClipboard },
  { id: "groups", label: "Grupos", Icon: IconUsers },
  { id: "history", label: "Historial", Icon: IconClock },
];

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>("catalog");
  const [serverAvailable, setServerAvailable] = useState<boolean | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [historyTrigger, setHistoryTrigger] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void bootstrap();
  }, []);

  async function bootstrap() {
    setLoading(true);
    setLoadError(null);
    try {
      const available = await checkServerAvailable();
      setServerAvailable(available);
      if (!available) {
        setLoading(false);
        return;
      }
      const [prods, grps] = await Promise.all([fetchProducts(), fetchGroups()]);
      setProducts(prods);
      setGroups(grps);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Error desconocido");
      setServerAvailable(false);
    } finally {
      setLoading(false);
    }
  }

  function handleResultSaved(result: PublishResult) {
    void result;
    setHistoryTrigger((n) => n + 1);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-400">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm">Conectando...</p>
        </div>
      </div>
    );
  }

  if (serverAvailable === false) {
    return (
      <div className="flex flex-col items-center justify-center h-screen p-6 gap-4 text-center">
        <IconAlertCircle className="w-12 h-12 text-orange-400" />
        <div>
          <p className="font-semibold text-gray-800">Marketplace Manager no disponible</p>
          <p className="text-sm text-gray-500 mt-1">
            {loadError ?? "Inicia Marketplace Manager primero en localhost:3000"}
          </p>
        </div>
        <button
          onClick={() => void bootstrap()}
          className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-white text-gray-900 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 bg-blue-600 text-white flex-shrink-0">
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
        </svg>
        <span className="font-semibold text-sm">Marketplace Manager</span>
        <button
          onClick={() => void bootstrap()}
          className="ml-auto text-xs text-blue-200 hover:text-white"
          title="Recargar datos"
        >
          ↺
        </button>
      </div>

      {/* Contenido de pestañas */}
      <div className="flex-1 overflow-hidden">
        {activeTab === "catalog" && (
          <TabCatalog
            products={products}
            selectedProduct={selectedProduct}
            onSelectProduct={setSelectedProduct}
            onDraftsLoaded={setDrafts}
            onNavigatePrepare={() => setActiveTab("prepare")}
          />
        )}
        {activeTab === "prepare" && (
          <TabPrepare
            product={selectedProduct}
            drafts={drafts}
            groups={groups}
            onResultSaved={handleResultSaved}
          />
        )}
        {activeTab === "groups" && <TabGroups groups={groups} />}
        {activeTab === "history" && <TabHistory refreshTrigger={historyTrigger} />}
      </div>

      {/* Barra de pestañas inferior */}
      <nav className="flex border-t border-gray-200 bg-white flex-shrink-0">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex-1 flex flex-col items-center py-2 gap-0.5 text-xs transition-colors ${
              activeTab === id
                ? "text-blue-600 border-t-2 border-t-blue-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <Icon className="w-5 h-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
