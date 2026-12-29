/**
 * ML Labels Local Agent — Entry point.
 *
 * Polling loop:
 * 1. Heartbeat
 * 2. Fetch pending jobs
 * 3. Para cada job: claim → download → print → report
 * 4. Sleep pollingInterval
 */
import { CONFIG, validateConfig } from "./config";
import { fetchPendingJobs, claimJob, downloadDocument, updateJobStatus, sendHeartbeat } from "./api-client";
import { getPrinterStatus, printPdf } from "./printer";
import { layoutForPrint } from "./pdf-layout";
import { writeFileSync, mkdirSync, existsSync, unlinkSync } from "fs";
import { join } from "path";

const AGENT_ID = `agent-${Date.now()}`;
let running = true;

async function main() {
  console.log("=== ML Labels Local Agent v1.0.0 ===");

  const errors = validateConfig();
  if (errors.length > 0) {
    console.error("Errores de configuración:");
    errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }

  // Crear directorio temporal
  if (!existsSync(CONFIG.tempDir)) {
    mkdirSync(CONFIG.tempDir, { recursive: true });
  }

  console.log(`Manager: ${CONFIG.managerUrl}`);
  console.log(`Impresora: ${CONFIG.printerName}`);
  console.log(`Polling: ${CONFIG.pollingIntervalMs}ms`);
  console.log("");

  // Graceful shutdown
  process.on("SIGINT", () => {
    console.log("\nDeteniendo agente...");
    running = false;
  });
  process.on("SIGTERM", () => {
    running = false;
  });

  while (running) {
    try {
      await tick();
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        console.error("Token inválido o revocado. Deteniendo agente.");
        process.exit(2);
      }
      console.error("Error en ciclo:", err instanceof Error ? err.message : err);
    }

    // Sleep
    await new Promise((r) => setTimeout(r, CONFIG.pollingIntervalMs));
  }

  console.log("Agente detenido.");
}

async function tick() {
  // Heartbeat
  const printerStatus = getPrinterStatus();
  try {
    const newInterval = await sendHeartbeat("online", printerStatus.name, printerStatus.status);
    if (newInterval !== CONFIG.pollingIntervalMs) {
      console.log(`Polling interval actualizado: ${newInterval}ms`);
    }
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") throw err;
    // Heartbeat falla — continuar con polling
  }

  // Verificar impresora
  if (printerStatus.status === "offline") {
    console.log(`[${timestamp()}] Impresora offline — esperando`);
    return;
  }

  // Fetch pending jobs
  const jobs = await fetchPendingJobs();
  if (jobs.length === 0) return;

  console.log(`[${timestamp()}] ${jobs.length} job(s) pendiente(s)`);

  for (const job of jobs) {
    if (!running) break;
    await processJob(job.id);
  }
}

async function processJob(jobId: string) {
  // Claim
  const claimed = await claimJob(jobId, AGENT_ID);
  if (!claimed) {
    console.log(`  Job ${jobId}: ya reclamado por otro agente`);
    return;
  }

  console.log(`  Job ${jobId}: reclamado`);

  try {
    // Download
    await updateJobStatus(jobId, "downloading");
    const pdfBuffer = await downloadDocument(jobId);
    console.log(`  Job ${jobId}: PDF descargado (${pdfBuffer.length} bytes)`);

    // Pre-process: 2 per page at 130% on Letter
    await updateJobStatus(jobId, "processing");
    const printReady = await layoutForPrint(pdfBuffer);
    console.log(`  Job ${jobId}: PDF preparado (${printReady.length} bytes, 2-por-hoja 130%)`);

    // Save to temp
    const tempPath = join(CONFIG.tempDir, `job-${jobId}.pdf`);
    writeFileSync(tempPath, printReady);

    // Print
    const printerStatus = getPrinterStatus();
    if (printerStatus.status !== "ready") {
      throw new Error(`PRINTER_${printerStatus.status.toUpperCase()}`);
    }

    await printPdf(tempPath);
    console.log(`  Job ${jobId}: enviado al spooler`);

    await updateJobStatus(jobId, "printed", { printerName: CONFIG.printerName });
    console.log(`  Job ${jobId}: marcado como impreso`);

    // Cleanup
    try { unlinkSync(tempPath); } catch { /* ignore */ }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const code = msg.startsWith("PRINTER_") ? msg : "UNKNOWN_ERROR";
    console.error(`  Job ${jobId}: ERROR — ${msg}`);
    await updateJobStatus(jobId, "error", { errorMessage: msg, errorCode: code });
  }
}

function timestamp(): string {
  return new Date().toLocaleTimeString("es-MX");
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
