import { createHash } from "crypto";
import { db } from "@/lib/db";
import { IP_WINDOW_MS, MAX_IP_ATTEMPTS } from "@/lib/mobile-auth";

const fallbackLimits = new Map<string, { attempts: number; resetAt: number }>();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanupAt = 0;
let lastFallbackCleanupAt = 0;
let warnedAboutDatabaseFallback = false;

function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex");
}

function checkInMemory(ip: string, now: number): boolean {
  if (now - lastFallbackCleanupAt >= CLEANUP_INTERVAL_MS) {
    for (const [key, entry] of fallbackLimits) {
      if (now >= entry.resetAt) fallbackLimits.delete(key);
    }
    lastFallbackCleanupAt = now;
  }

  const entry = fallbackLimits.get(ip);
  if (!entry || now >= entry.resetAt) {
    fallbackLimits.set(ip, { attempts: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }
  if (entry.attempts >= MAX_IP_ATTEMPTS) return false;
  entry.attempts += 1;
  return true;
}

/** Uses an atomic database window across app instances, with an in-memory fallback. */
export async function checkPairingIpRateLimit(ip: string, now = new Date()): Promise<boolean> {
  try {
    if (now.getTime() - lastCleanupAt >= CLEANUP_INTERVAL_MS) {
      await db.$executeRaw`
        DELETE FROM "mobile_pair_ip_rate_limits" WHERE "resetAt" <= ${now}
      `;
      lastCleanupAt = now.getTime();
    }

    const resetAt = new Date(now.getTime() + IP_WINDOW_MS);
    const rows = await db.$queryRaw<Array<{ attempts: number }>>`
      INSERT INTO "mobile_pair_ip_rate_limits" ("ipHash", "attempts", "resetAt", "updatedAt")
      VALUES (${hashIp(ip)}, 1, ${resetAt}, ${now})
      ON CONFLICT ("ipHash") DO UPDATE SET
        "attempts" = CASE
          WHEN "mobile_pair_ip_rate_limits"."resetAt" <= ${now} THEN 1
          ELSE "mobile_pair_ip_rate_limits"."attempts" + 1
        END,
        "resetAt" = CASE
          WHEN "mobile_pair_ip_rate_limits"."resetAt" <= ${now} THEN ${resetAt}
          ELSE "mobile_pair_ip_rate_limits"."resetAt"
        END,
        "updatedAt" = ${now}
      RETURNING "attempts"
    `;

    return (rows[0]?.attempts ?? MAX_IP_ATTEMPTS + 1) <= MAX_IP_ATTEMPTS;
  } catch (error) {
    if (!warnedAboutDatabaseFallback) {
      console.warn(
        "[mobile/pair] Persistent IP rate limit unavailable; using in-memory fallback:",
        error instanceof Error ? error.message : String(error)
      );
      warnedAboutDatabaseFallback = true;
    }
    return checkInMemory(ip, now.getTime());
  }
}
