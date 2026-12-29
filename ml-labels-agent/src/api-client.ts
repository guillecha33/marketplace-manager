/**
 * Cliente HTTP para comunicarse con Manager.
 */
import { CONFIG } from "./config";

function headers(): Record<string, string> {
  return {
    Authorization: `Bearer ${CONFIG.agentToken}`,
    "Content-Type": "application/json",
  };
}

export interface PendingJob {
  id: string;
  labelId: string;
  priority: number;
  printProfileId: string | null;
  label: {
    id: string;
    mlShipmentId: string;
    hasOriginal: boolean;
    hasPrint: boolean;
  } | null;
}

export async function fetchPendingJobs(): Promise<PendingJob[]> {
  const res = await fetch(`${CONFIG.managerUrl}/api/ml-labels/print-jobs/pending`, {
    headers: headers(),
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 204) return [];
  if (res.status === 401) throw new Error("UNAUTHORIZED");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = await res.json() as { jobs?: PendingJob[] };
  return data.jobs || [];
}

export async function claimJob(jobId: string, agentId: string): Promise<boolean> {
  const res = await fetch(`${CONFIG.managerUrl}/api/ml-labels/print-jobs/${jobId}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ status: "claimed", agentId }),
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 409) return false; // Ya reclamado
  if (!res.ok) throw new Error(`Claim failed: ${res.status}`);
  return true;
}

export async function downloadDocument(jobId: string): Promise<Buffer> {
  const res = await fetch(`${CONFIG.managerUrl}/api/ml-labels/print-jobs/${jobId}/document`, {
    headers: { Authorization: `Bearer ${CONFIG.agentToken}` },
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function updateJobStatus(
  jobId: string,
  status: string,
  details?: { errorMessage?: string; errorCode?: string; spoolerJobId?: string; printerName?: string }
): Promise<void> {
  const res = await fetch(`${CONFIG.managerUrl}/api/ml-labels/print-jobs/${jobId}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ status, ...details }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    console.error(`Failed to update job ${jobId} to ${status}: ${res.status}`);
  }
}

export async function sendHeartbeat(agentStatus: string, printerName: string, printerStatus: string): Promise<number> {
  const res = await fetch(`${CONFIG.managerUrl}/api/ml-labels/agents/heartbeat`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      status: agentStatus,
      printerName,
      printerStatus,
      version: "1.0.0",
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 401) throw new Error("UNAUTHORIZED");
  if (!res.ok) throw new Error(`Heartbeat failed: ${res.status}`);

  const data = await res.json() as { pollingIntervalMs?: number };
  return data.pollingIntervalMs || CONFIG.pollingIntervalMs;
}
