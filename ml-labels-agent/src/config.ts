import { config } from "dotenv";
import { resolve } from "path";

config({ path: resolve(__dirname, "../.env") });

export const CONFIG = {
  managerUrl: process.env.MANAGER_URL || "https://manager.disfracesmary.com",
  agentToken: process.env.AGENT_TOKEN || "",
  printerName: process.env.PRINTER_NAME || "Brother DCP-T730DW",
  pollingIntervalMs: parseInt(process.env.POLLING_INTERVAL_MS || "30000", 10),
  sumatraPath: process.env.SUMATRA_PATH || "SumatraPDF.exe",
  tempDir: resolve(process.env.TEMP_DIR || "./temp"),
};

export function validateConfig(): string[] {
  const errors: string[] = [];
  if (!CONFIG.agentToken) errors.push("AGENT_TOKEN no configurado");
  if (!CONFIG.managerUrl) errors.push("MANAGER_URL no configurado");
  return errors;
}
