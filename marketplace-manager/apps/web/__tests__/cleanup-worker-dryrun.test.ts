/**
 * Tests para scripts/cleanup-worker.mjs — modo DRY_RUN.
 *
 * Objetivo: demostrar que cuando dryRun=true el worker no ejecuta
 * ninguna operación de escritura en PostgreSQL ni elimina archivos,
 * ni en almacenamiento local ni en DigitalOcean Spaces (S3).
 *
 * Operaciones prohibidas en DRY_RUN:
 *   - pendingStorageCleanup.updateMany    (reclamar tarea en BD)
 *   - pendingStorageCleanup.update        (resolver / fallar tarea en BD)
 *   - node:fs/promises unlink             (eliminar archivo local)
 *   - @aws-sdk/client-s3 S3Client.send   (eliminar objeto en Spaces)
 *
 * Operaciones permitidas en DRY_RUN (solo lectura):
 *   - pendingStorageCleanup.findMany      (listar tareas)
 *   - pendingStorageCleanup.count         (tareas agotadas al final del loop)
 *
 * Notas de implementación:
 *   - vi.hoisted() garantiza que los mocks estén disponibles en las
 *     factories de vi.mock(), que se elevan (hoist) antes de los imports.
 *   - runCleanup acepta { dryRun } como segundo argumento, desacoplando
 *     el comportamiento del process.env (que se evaluaría al cargar el
 *     módulo en ESM, antes de que el test pueda cambiarlo).
 *   - La guardia fileURLToPath(...) === process.argv[1] evita que el
 *     punto de entrada CLI se ejecute al importar el módulo en Vitest.
 *   - El modo real (dryRun=false) está cubierto por storage-cleanup.test.ts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Mocks (vi.hoisted: visibles en factories y en el cuerpo de los tests) ─────

const {
  mockFindMany,
  mockUpdateMany,
  mockUpdate,
  mockCount,
  mockUnlink,
  mockS3Send,
} = vi.hoisted(() => ({
  mockFindMany: vi.fn(),
  mockUpdateMany: vi.fn(),
  mockUpdate: vi.fn(),
  mockCount: vi.fn().mockResolvedValue(0),
  mockUnlink: vi.fn(),
  mockS3Send: vi.fn().mockResolvedValue({}),
}));

vi.mock("@prisma/client", () => ({
  PrismaClient: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  unlink: mockUnlink,
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn().mockImplementation(() => ({ send: mockS3Send })),
  DeleteObjectCommand: vi.fn().mockImplementation((input) => input),
}));

// ── Import del worker ─────────────────────────────────────────────────────────
// La guardia fileURLToPath() === process.argv[1] evita la ejecución del
// punto de entrada CLI. El import solo exporta runCleanup sin efectos laterales.

import { runCleanup } from "../scripts/cleanup-worker.mjs";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeTask(overrides: Partial<{
  id: string; key: string; provider: string; attempts: number;
  claimedAt: Date | null; nextRetryAt: Date | null; resolvedAt: Date | null;
}> = {}) {
  return {
    id: "task-1",
    key: "products/foto.jpg",
    provider: "local",
    reason: "delete_pending",
    attempts: 0,
    claimedAt: null,
    nextRetryAt: null,
    resolvedAt: null,
    lastError: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function makeDb() {
  return {
    pendingStorageCleanup: {
      findMany: mockFindMany,
      updateMany: mockUpdateMany,
      update: mockUpdate,
      count: mockCount,
    },
  } as unknown as import("@prisma/client").PrismaClient;
}

// ── Prueba de import seguro ───────────────────────────────────────────────────

describe("cleanup-worker.mjs — import como módulo no inicia el worker", () => {
  it("runCleanup es una función exportada (el módulo cargó sin efectos laterales)", () => {
    // Si el punto de entrada CLI se hubiera ejecutado al importar el módulo,
    // process.exit(1) habría abortado el proceso de test (DATABASE_URL ausente),
    // o PrismaClient habría intentado conectar a PostgreSQL.
    // El hecho de que este test se ejecute — y que runCleanup sea una función —
    // demuestra que la guardia fileURLToPath() === process.argv[1] funciona.
    expect(typeof runCleanup).toBe("function");
  });
});

// ── DRY_RUN: proveedor local ──────────────────────────────────────────────────

describe("cleanup-worker.mjs — DRY_RUN=true: proveedor local", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCount.mockResolvedValue(0);
    process.env.UPLOAD_DIR = "/tmp/test-uploads";
  });

  it("con tareas locales: findMany se llama pero updateMany y update NO se llaman", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(),
      makeTask({ id: "task-2", key: "products/b.jpg" }),
    ]);

    const db = makeDb();
    const result = await runCleanup(db, { dryRun: true });

    expect(db.pendingStorageCleanup.findMany).toHaveBeenCalledOnce();
    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.update).not.toHaveBeenCalled();
    expect(mockUnlink).not.toHaveBeenCalled();
    expect(result.processed).toBe(2);
    expect(result.resolved).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.skippedConcurrent).toBe(0);
  });

  it("con tabla vacía: ninguna operación de escritura ni de eliminación", async () => {
    mockFindMany.mockResolvedValue([]);

    const db = makeDb();
    const result = await runCleanup(db, { dryRun: true });

    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.update).not.toHaveBeenCalled();
    expect(mockUnlink).not.toHaveBeenCalled();
    expect(result).toEqual({ processed: 0, resolved: 0, failed: 0, skippedConcurrent: 0 });
  });

  it("con múltiples tareas: updateMany no recibe ninguna llamada", async () => {
    mockFindMany.mockResolvedValue([
      makeTask({ id: "t1" }),
      makeTask({ id: "t2", key: "products/c.jpg" }),
      makeTask({ id: "t3", key: "products/d.jpg" }),
    ]);

    const db = makeDb();
    await runCleanup(db, { dryRun: true });

    expect(db.pendingStorageCleanup.updateMany).toHaveBeenCalledTimes(0);
  });
});

// ── DRY_RUN: proveedor Spaces (S3) ───────────────────────────────────────────

describe("cleanup-worker.mjs — DRY_RUN=true: proveedor Spaces (S3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCount.mockResolvedValue(0);
    process.env.DO_SPACES_KEY = "test-key";
    process.env.DO_SPACES_SECRET = "test-secret";
    process.env.DO_SPACES_REGION = "nyc3";
    process.env.DO_SPACES_BUCKET = "test-bucket";
  });

  it("con tareas Spaces: S3Client.send no se llama (DeleteObject no se envía)", async () => {
    mockFindMany.mockResolvedValue([
      makeTask({ id: "s1", key: "products/foto.jpg", provider: "spaces" }),
      makeTask({ id: "s2", key: "products/otro.jpg", provider: "spaces" }),
    ]);

    const db = makeDb();
    const result = await runCleanup(db, { dryRun: true });

    // Sin operaciones de escritura en BD
    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.update).not.toHaveBeenCalled();
    // Sin eliminación en Spaces
    expect(mockS3Send).not.toHaveBeenCalled();
    // Sin eliminación local
    expect(mockUnlink).not.toHaveBeenCalled();
    expect(result.processed).toBe(2);
    expect(result.resolved).toBe(0);
  });

  it("mezcla de proveedores (local + spaces): ninguna eliminación se ejecuta", async () => {
    mockFindMany.mockResolvedValue([
      makeTask({ id: "l1", key: "products/local.jpg", provider: "local" }),
      makeTask({ id: "s1", key: "products/spaces.jpg", provider: "spaces" }),
    ]);

    const db = makeDb();
    await runCleanup(db, { dryRun: true });

    expect(mockUnlink).not.toHaveBeenCalled();
    expect(mockS3Send).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
  });
});

// ── Guardia isMainModule con symlink ──────────────────────────────────────────
//
// Estos tests lanzan procesos Node independientes (sin mocks de Vitest) para
// verificar que la guardia isMainModule() funciona correctamente en dos casos:
//
//   1. Invocación mediante symlink (como hace el cron):
//      node /symlink/cleanup-worker.mjs  → debe intentar ejecutar el worker
//      (lo comprobamos por el mensaje de error DATABASE_URL, no por conexión real)
//
//   2. Import como módulo (como hacen los tests de Vitest):
//      import("../scripts/cleanup-worker.mjs")  → no debe ejecutar nada
//
// Usamos un proceso hijo sin DATABASE_URL para impedir cualquier conexión a
// PostgreSQL. El worker aborta con "DATABASE_URL no está configurada" — eso
// es exactamente la evidencia de que la guardia reconoció la invocación directa.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve as pathResolve } from "node:path";
import { fileURLToPath } from "node:url";

const WORKER_PATH = pathResolve(
  fileURLToPath(import.meta.url),
  "../../scripts/cleanup-worker.mjs"
);

// En Windows, crear symlinks requiere privilegios de administrador o modo Developer.
// Estos tests se omiten en Windows y se ejecutan en CI (Linux/macOS).
const describeSymlink = process.platform === "win32" ? describe.skip : describe;

describeSymlink("cleanup-worker.mjs — guardia isMainModule con symlink", () => {
  let tmpDir: string;
  let symlinkPath: string;

  beforeEach(() => {
    // Crear directorio temporal y symlink hacia el worker
    tmpDir = join(tmpdir(), `cleanup-symlink-test-${Date.now()}`);
    mkdirSync(tmpDir, { recursive: true });
    symlinkPath = join(tmpDir, "cleanup-worker-link.mjs");
    symlinkSync(WORKER_PATH, symlinkPath);
  });

  afterEach(() => {
    if (existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("invocación mediante symlink activa la guardia y requiere DATABASE_URL", () => {
    // Ejecutar el worker SIN DATABASE_URL a través del symlink.
    // La guardia isMainModule() debe reconocer la invocación (paths físicos
    // coinciden) y el worker debe abortar con el mensaje de error esperado.
    // Partimos de process.env completo y eliminamos DATABASE_URL para no conectar
    // a PostgreSQL, manteniendo el resto de variables necesarias para Node.
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.DATABASE_URL;

    const result = spawnSync(process.execPath, [symlinkPath], {
      env,
      encoding: "utf8",
      timeout: 10_000,
    });

    // El proceso debe haber salido con código 1 (DATABASE_URL ausente)
    expect(result.status).toBe(1);
    // El stderr debe contener el mensaje de error del worker
    expect(result.stderr).toContain("DATABASE_URL no está configurada");
  });

  it("import como módulo no activa la guardia (runCleanup sigue siendo función)", () => {
    // Verificar mediante un proceso hijo que importar el módulo no ejecuta el
    // punto de entrada. Si lo ejecutara, process.exit(1) terminaría con código 1.
    const script = `
      import("file://${WORKER_PATH}").then(mod => {
        if (typeof mod.runCleanup !== "function") process.exit(2);
        process.exit(0);
      }).catch(() => process.exit(3));
    `;
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.DATABASE_URL;

    const result = spawnSync(process.execPath, ["--input-type=module"], {
      input: script,
      env,
      encoding: "utf8",
      timeout: 10_000,
    });

    // Debe salir con código 0: el módulo cargó sin efectos laterales
    expect(result.status).toBe(0);
  });
});
