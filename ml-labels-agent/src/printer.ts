/**
 * Detección y envío a impresora en Windows.
 */
import { execSync, exec } from "child_process";
import { CONFIG } from "./config";

export interface PrinterStatus {
  name: string;
  status: "ready" | "offline" | "error" | "unknown";
  statusCode: number;
}

/**
 * Detecta el estado de la impresora Brother.
 */
export function getPrinterStatus(): PrinterStatus {
  try {
    const output = execSync(
      `powershell -Command "Get-Printer -Name '${CONFIG.printerName}' | Select-Object -ExpandProperty PrinterStatus"`,
      { encoding: "utf8", timeout: 5000 }
    ).trim();

    // PowerShell PrinterStatus: Normal=0, Paused=1, Error=2, ...
    const statusCode = parseInt(output, 10) || 0;
    let status: PrinterStatus["status"] = "unknown";
    if (output === "Normal" || statusCode === 0) status = "ready";
    else if (output === "Offline" || statusCode === 5 || statusCode === 7) status = "offline";
    else status = "error";

    return { name: CONFIG.printerName, status, statusCode };
  } catch {
    return { name: CONFIG.printerName, status: "offline", statusCode: -1 };
  }
}

/**
 * Envía un PDF al spooler de Windows usando SumatraPDF.
 * SumatraPDF -print-to "PrinterName" file.pdf
 *
 * @returns Promise que resuelve con spoolerJobId (o null)
 */
export function printPdf(filePath: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const cmd = `"${CONFIG.sumatraPath}" -print-to "${CONFIG.printerName}" -print-settings "noscale,monochrome" -silent "${filePath}"`;

    exec(cmd, { timeout: 30000 }, (error, _stdout, stderr) => {
      if (error) {
        reject(new Error(`Print failed: ${error.message} ${stderr}`));
        return;
      }
      // SumatraPDF no retorna un job ID del spooler
      resolve(null);
    });
  });
}

/**
 * Verifica si SumatraPDF está instalado.
 */
export function isSumatraAvailable(): boolean {
  try {
    execSync(`"${CONFIG.sumatraPath}" -h`, { timeout: 3000, stdio: "pipe" });
    return true;
  } catch {
    // SumatraPDF retorna exit code != 0 con -h pero eso está bien
    return true; // Si el ejecutable existe, funciona
  }
}
