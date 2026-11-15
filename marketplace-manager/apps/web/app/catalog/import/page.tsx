"use client";

import { useState } from "react";
import Link from "next/link";
import { useDropzone } from "react-dropzone";
import { ArrowLeft, FileText, CheckCircle, AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";

const COLUMN_MAP: Record<string, string[]> = {
  sku: ["sku", "SKU", "codigo", "code", "Código"],
  title: ["title", "titulo", "Título", "nombre", "name", "producto", "descripcion_corta"],
  price: ["price", "precio", "Precio", "costo", "importe"],
  category: ["category", "categoria", "Categoría"],
  description: ["description", "descripcion", "Descripción", "detalle"],
  stock: ["stock", "existencia", "cantidad", "inventory"],
  salePrice: ["sale_price", "precio_oferta", "precio_descuento", "oferta"],
};

const REQUIRED_FIELDS = ["sku", "title", "price"];

function findColumn(headers: string[], candidates: string[]): string | undefined {
  return headers.find((h) => candidates.some((c) => c.toLowerCase() === h.toLowerCase()));
}

interface MappedRow {
  sku?: string;
  title?: string;
  price?: string;
  category?: string;
  description?: string;
  stock?: string;
  salePrice?: string;
}

interface ImportError {
  row: number;
  sku: string | null;
  reason: string;
}

interface ImportResult {
  imported: number;
  updated: number;
  errors: ImportError[];
}

type PageState = "upload" | "preview" | "result";

export default function ImportPage() {
  const [state, setState] = useState<PageState>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  // Preview data
  const [previewRows, setPreviewRows] = useState<MappedRow[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [detectedColumns, setDetectedColumns] = useState<Record<string, string | undefined>>({});
  const [missingRequired, setMissingRequired] = useState<string[]>([]);

  // Result data
  const [result, setResult] = useState<ImportResult | null>(null);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] },
    maxFiles: 1,
    onDrop: async (files) => {
      const dropped = files[0];
      if (!dropped) return;
      setFile(dropped);
      setResult(null);

      // Parse client-side for preview
      const { default: Papa } = await import("papaparse");
      const text = await dropped.text();
      const parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
      });

      const headers = parsed.meta.fields ?? [];
      const columnMapping: Record<string, string | undefined> = {};
      for (const [field, candidates] of Object.entries(COLUMN_MAP)) {
        columnMapping[field] = findColumn(headers, candidates);
      }

      const missing = REQUIRED_FIELDS.filter((f) => !columnMapping[f]);
      setMissingRequired(missing);
      setDetectedColumns(columnMapping);
      setTotalRows(parsed.data.length);

      const preview = parsed.data.slice(0, 5).map((raw) => {
        const row: MappedRow = {};
        for (const [field, col] of Object.entries(columnMapping)) {
          if (col) (row as Record<string, string>)[field] = raw[col] ?? "";
        }
        return row;
      });
      setPreviewRows(preview);
      setState("preview");
    },
  });

  const handleCancel = () => {
    setFile(null);
    setPreviewRows([]);
    setTotalRows(0);
    setDetectedColumns({});
    setMissingRequired([]);
    setState("upload");
  };

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/import", { method: "POST", body: formData });
      if (!res.ok) throw new Error("Error en la importación");
      const data: ImportResult = await res.json();
      setResult(data);
      setState("result");
      toast({
        title: "Importación completa",
        description: `${data.imported} creados, ${data.updated} actualizados`,
      });
    } catch {
      toast({ title: "Error", description: "No se pudo importar el archivo", variant: "destructive" });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/catalog">
          <Button variant="outline" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Importar CSV</h1>
          <p className="text-gray-500 text-sm">Importa productos desde un archivo CSV</p>
        </div>
      </div>

      {/* Estado 1: Upload */}
      {state === "upload" && (
        <>
          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Formato del CSV</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-gray-600 mb-2">
                El importador detecta columnas automáticamente. Nombres soportados:
              </p>
              <div className="text-xs text-gray-500 space-y-1">
                <p><strong>SKU*:</strong> sku, SKU, codigo, code</p>
                <p><strong>Nombre*:</strong> title, titulo, nombre, name, producto</p>
                <p><strong>Precio*:</strong> price, precio, costo, importe</p>
                <p><strong>Stock:</strong> stock, existencia, cantidad, inventory</p>
                <p><strong>Categoría:</strong> category, categoria</p>
                <p><strong>Descripción:</strong> description, descripcion, detalle</p>
                <p><strong>Precio oferta:</strong> sale_price, precio_oferta, oferta</p>
              </div>
              <p className="text-xs text-gray-400 mt-2">* Campos obligatorios</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition-colors ${
                  isDragActive ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400"
                }`}
              >
                <input {...getInputProps()} />
                {isDragActive ? (
                  <p className="text-blue-600">Suelta el archivo CSV aquí</p>
                ) : (
                  <div>
                    <FileText className="h-10 w-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500">Arrastra un archivo CSV o haz clic para seleccionar</p>
                    <p className="text-xs text-gray-400 mt-1">Solo archivos .csv</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Estado 2: Preview */}
      {state === "preview" && file && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Vista previa: {file.name}</span>
                <button onClick={handleCancel} className="text-gray-400 hover:text-gray-600">
                  <X className="h-4 w-4" />
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* Columnas detectadas */}
              <div className="mb-4">
                <p className="text-sm font-medium text-gray-700 mb-2">Columnas detectadas:</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(detectedColumns).map(([field, col]) => (
                    <span
                      key={field}
                      className={`text-xs px-2 py-1 rounded-full font-medium ${
                        col
                          ? "bg-green-100 text-green-700"
                          : REQUIRED_FIELDS.includes(field)
                          ? "bg-red-100 text-red-700"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {field}: {col ?? "no encontrado"}
                    </span>
                  ))}
                </div>
              </div>

              {missingRequired.length > 0 && (
                <div className="flex items-center gap-2 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                  <p className="text-sm text-red-700">
                    Faltan columnas obligatorias: <strong>{missingRequired.join(", ")}</strong>. No se puede importar.
                  </p>
                </div>
              )}

              {/* Tabla preview */}
              <p className="text-sm text-gray-600 mb-2">
                Primeras {previewRows.length} de <strong>{totalRows}</strong> filas:
              </p>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Precio</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Categoría</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs font-mono">{row.sku ?? "—"}</TableCell>
                        <TableCell className="text-xs max-w-40 truncate">{row.title ?? "—"}</TableCell>
                        <TableCell className="text-xs">{row.price ?? "—"}</TableCell>
                        <TableCell className="text-xs">{row.stock ?? "—"}</TableCell>
                        <TableCell className="text-xs">{row.category ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex gap-3 mt-6 justify-end">
                <Button variant="outline" onClick={handleCancel}>
                  Cancelar
                </Button>
                <Button
                  onClick={handleImport}
                  disabled={importing || missingRequired.length > 0}
                >
                  {importing ? "Importando..." : `Importar ${totalRows} productos`}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Estado 3: Resultado */}
      {state === "result" && result && (
        <Card>
          <CardHeader>
            <CardTitle>Resultado de la importación</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-600" />
                <span className="text-sm font-medium text-green-700">
                  {result.imported} productos creados
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-blue-600" />
                <span className="text-sm font-medium text-blue-700">
                  {result.updated} productos actualizados
                </span>
              </div>
              {result.errors.length > 0 && (
                <div className="mt-3">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertCircle className="h-4 w-4 text-red-500" />
                    <span className="text-sm font-medium text-red-600">
                      {result.errors.length} errores
                    </span>
                  </div>
                  <ul className="text-xs text-red-600 space-y-1 bg-red-50 rounded-lg p-3">
                    {result.errors.map((err, i) => (
                      <li key={i}>
                        Fila {err.row}{err.sku ? ` (SKU: ${err.sku})` : ""}: {err.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <Button variant="outline" className="mt-6 w-full" onClick={handleCancel}>
              Importar otro archivo
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
