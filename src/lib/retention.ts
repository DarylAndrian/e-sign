import { removeDocumentsCreatedBefore } from "@/lib/db";
import { deleteFile } from "@/lib/storage";

/**
 * Documents (and their PDFs, signature images, links and audit logs) are kept
 * for a fixed number of days after upload, then removed automatically.
 * Configure with RETENTION_DAYS (default 7).
 */
const DEFAULT_RETENTION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
// Purges are triggered lazily by normal traffic; don't repeat more often than this.
const PURGE_INTERVAL_MS = 10 * 60 * 1000;

let lastPurgeAt = 0;
let purgeInFlight: Promise<void> | null = null;

export function retentionDays() {
  const parsed = Number(process.env.RETENTION_DAYS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RETENTION_DAYS;
}

export function documentExpiresAt(createdAt: string) {
  return new Date(new Date(createdAt).getTime() + retentionDays() * DAY_MS).toISOString();
}

export function isDocumentExpired(createdAt: string, now = new Date()) {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  return created + retentionDays() * DAY_MS <= now.getTime();
}

export async function purgeExpiredDocuments(now = new Date()) {
  const { documentIds, fileKeys } = await removeDocumentsCreatedBefore(new Date(now.getTime() - retentionDays() * DAY_MS));
  // Records are already gone, so a failed file delete only leaves an orphaned blob.
  await Promise.all(fileKeys.map(key => deleteFile(key).catch(error => console.error(`Unable to delete expired file ${key}`, error))));
  if (documentIds.length) console.info(`Retention: removed ${documentIds.length} expired document(s).`);
  return documentIds;
}

/** Run a purge if one hasn't run recently. Never throws. */
export async function purgeExpiredDocumentsIfDue() {
  const now = Date.now();
  if (purgeInFlight) return purgeInFlight;
  if (now - lastPurgeAt < PURGE_INTERVAL_MS) return;
  lastPurgeAt = now;
  purgeInFlight = purgeExpiredDocuments(new Date(now))
    .then(() => undefined)
    .catch(error => { console.error("Retention purge failed", error); })
    .finally(() => { purgeInFlight = null; });
  return purgeInFlight;
}
