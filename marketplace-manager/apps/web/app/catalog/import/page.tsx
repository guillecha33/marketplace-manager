"use client";

import { useState } from "react";
import Link from "next/link";
import { useDropzone } from "react-dropzone";
import { ArrowLeft, FileText, CheckCircle, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";

interface ImportResult {
  created: number;
  updated: number;
  errors: string[];
}

export default function ImportPage() {
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] },
    maxFiles: 1,
    onDrop: (files) => {
      setFile(files[0]);
      setResult(null);
    },
  });

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) throw new Error("Error en la importación");
      const data = await res.json();
      setResult(data);
      toast({
        title: "Importación completa",
        description: `${data.created} creados, ${data.updated} actualizados`,
      });
    } catch {
      toast({ title: "Error", description: "No se pudo importar el archivo", variant: "destructive" });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto">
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

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Formato del CSV</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-gray-600 mb-2">
            El archivo debe tener las siguientes columnas:
          </p>
          <code className="text-xs bg-gray-100 p-2 rounded block">
            sku, title, description, price, salePrice, category, status, stock
          </code>
          <p className="text-xs text-gray-400 mt-2">
            * Las columnas sku, title y price son obligatorias
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <div
            {...getRootProps()}
            className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors mb-4 ${
              isDragActive
                ? "border-blue-500 bg-blue-50"
                : file
                ? "border-green-500 bg-green-50"
                : "border-gray-300 hover:border-gray-400"
            }`}
          >
            <input {...getInputProps()} />
            {file ? (
              <div className="flex items-center justify-center gap-2 text-green-700">
                <FileText className="h-5 w-5" />
                <span className="font-medium">{file.name}</span>
              </div>
            ) : isDragActive ? (
              <p className="text-blue-600">Suelta el archivo CSV aquí</p>
            ) : (
              <div>
                <p className="text-gray-500">Arrastra un archivo CSV o haz clic para seleccionar</p>
                <p className="text-xs text-gray-400 mt-1">Solo archivos .csv</p>
              </div>
            )}
          </div>

          {file && (
            <Button
              onClick={handleImport}
              disabled={importing}
              className="w-full"
            >
              {importing ? "Importando..." : "Importar productos"}
            </Button>
          )}

          {result && (
            <div className="mt-4 p-4 bg-gray-50 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <span className="text-sm font-medium text-green-700">
                  {result.created} productos creados, {result.updated} actualizados
                </span>
              </div>
              {result.errors.length > 0 && (
                <div className="mt-2">
                  <div className="flex items-center gap-2 mb-1">
                    <AlertCircle className="h-4 w-4 text-red-500" />
                    <span className="text-sm font-medium text-red-600">
                      {result.errors.length} errores
                    </span>
                  </div>
                  <ul className="text-xs text-red-500 space-y-1">
                    {result.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
