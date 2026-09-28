import { NextRequest, NextResponse } from "next/server";
import { sweepAbandonedUploads } from "@/lib/blobSweep";

// Daily Vercel cron (vercel.json). Deletes any call audio left in storage for
// over an hour, even if nobody uploads or transcribes anything that day.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const removed = await sweepAbandonedUploads();
  return NextResponse.json({ removed });
}
