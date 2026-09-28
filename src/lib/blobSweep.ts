import { del, list } from "@vercel/blob";
import { UPLOAD_PREFIX } from "@/lib/audioUpload";

// Server only. Call audio holds customer information, so anything left in
// storage (a closed tab, or a transcription Vercel killed for running too long,
// which skips the finally block) is deleted once it is over an hour old.
// Runs on every new upload, every transcription, and once a day from the cron.
export async function sweepAbandonedUploads(): Promise<number> {
  try {
    const cutoff = Date.now() - 60 * 60 * 1000;
    let removed = 0;
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: UPLOAD_PREFIX, limit: 1000, cursor });
      const stale = page.blobs
        .filter((b) => new Date(b.uploadedAt).getTime() < cutoff)
        .map((b) => b.url);
      if (stale.length) {
        await del(stale);
        removed += stale.length;
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return removed;
  } catch (err) {
    console.error("Blob sweep failed:", err);
    return 0;
  }
}
