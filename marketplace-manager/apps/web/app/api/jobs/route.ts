/**
 * POST /api/jobs — ejecutar workers de procesamiento
 *
 * Body: { worker: "publish-queue" | "sync" | "all" }
 *
 * Solo ADMIN puede ejecutar manualmente.
 * También puede ser llamado por un cron externo con un header X-Job-Key.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { processPublishQueue } from "@/lib/jobs/publish-queue-worker";
import { processAutoGenerate } from "@/lib/jobs/auto-generate-worker";
import { generateDailyReport } from "@/lib/jobs/daily-report-worker";
import { processSyncQueue } from "@/lib/disfraces-mary-sync";
import { syncAllAccounts } from "@/lib/ml-labels/sync-worker";
import type { Session } from "next-auth";

const JOB_KEY = process.env.JOB_SECRET_KEY;

export async function POST(request: NextRequest) {
  // Auth: sesión ADMIN o cron key
  const cronKey = request.headers.get("x-job-key");
  if (cronKey && JOB_KEY && cronKey === JOB_KEY) {
    // Authorized via cron key
  } else {
    const session = await requireSession();
    if (session instanceof Response) return session;
    const authError = requireRole(session as Session, "ADMIN");
    if (authError) return authError;
  }

  try {
    const body = await request.json().catch(() => ({ worker: "all" }));
    const worker = body.worker || "all";

    const results: Record<string, unknown> = {};

    if (worker === "publish-queue" || worker === "all") {
      results.publishQueue = await processPublishQueue();
    }

    if (worker === "auto-generate" || worker === "all") {
      results.autoGenerate = await processAutoGenerate();
    }

    if (worker === "daily-report" || worker === "all") {
      results.dailyReport = await generateDailyReport();
    }

    if (worker === "sync" || worker === "all") {
      results.sync = await processSyncQueue();
    }

    if (worker === "store-sync" || worker === "store-pull" || worker === "all") {
      const { pullFromStore, pushAllUnsynced } = await import("@/lib/store-sync");
      const { processSyncEvents } = await import("@/lib/sync-events");
      // Procesar eventos pendientes del outbox (antes del push genérico)
      results.syncEvents = await processSyncEvents();
      if (worker === "store-pull" || worker === "all") {
        results.storePull = await pullFromStore();
      }
      if (worker === "store-sync" || worker === "all") {
        results.storeSync = await pushAllUnsynced();
      }
    }

    if (worker === "ml-labels-sync" || worker === "all") {
      results.mlLabelsSync = await syncAllAccounts();
    }

    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error("Error running jobs:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al ejecutar jobs" }, { status: 500 });
  }
}

/** GET /api/jobs — estado de los workers */
export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  return NextResponse.json({
    workers: [
      { name: "publish-queue", description: "Procesa cola de publicaciones" },
      { name: "auto-generate", description: "Genera borradores IA para productos sin contenido" },
      { name: "daily-report", description: "Genera reporte diario de actividad" },
      { name: "sync", description: "Sincronización con tienda DM" },
      { name: "ml-labels-sync", description: "Consulta ventas ML y descarga etiquetas" },
    ],
    note: "POST /api/jobs con { worker: 'publish-queue' | 'sync' | 'all' } para ejecutar",
  });
}
