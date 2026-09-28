import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { ALLOWED_AUDIO_TYPES, MAX_AUDIO_BYTES, UPLOAD_PREFIX } from "@/lib/audioUpload";

// Issues a short-lived token so the browser can upload call audio straight to
// Vercel Blob. The audio never passes through this function, which is what gets
// around Vercel's 4.5 MB request body limit.
export async function POST(req: NextRequest) {
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Bad upload request." }, { status: 400 });
  }

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(UPLOAD_PREFIX) || pathname.includes("..")) {
          throw new Error("Invalid upload path.");
        }
        return {
          allowedContentTypes: ALLOWED_AUDIO_TYPES,
          maximumSizeInBytes: MAX_AUDIO_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + 15 * 60 * 1000,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    console.error("Blob token error:", err);
    const message = err instanceof Error ? err.message : "Upload could not start.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
