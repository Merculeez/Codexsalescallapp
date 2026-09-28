import { NextRequest, NextResponse } from "next/server";
import OpenAI, { toFile } from "openai";
import { del, get } from "@vercel/blob";
import { sweepAbandonedUploads } from "@/lib/blobSweep";
import {
  MAX_AUDIO_BYTES,
  NOT_AUDIO_MESSAGE,
  TOO_LARGE_MESSAGE,
  UPLOAD_PREFIX,
  fileExtension,
  isAudioType,
} from "@/lib/audioUpload";

// Whisper takes about 12 seconds per minute of audio, so a long call needs the
// full 300 seconds the plan allows (fluid compute is on for this project).
// Calls over roughly 25 minutes can still run out of time.
export const maxDuration = 300;

// Two ways in:
// 1. JSON { blobUrl } - the browser already uploaded the audio to Vercel Blob.
//    This is the normal path and has no size problem.
// 2. multipart form with an "audio" file - the original path. Only works for
//    files under about 4 MB, because Vercel refuses bodies over 4.5 MB.
export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === "your_openai_api_key_here") {
    return NextResponse.json(
      { error: "OpenAI API key not configured. Add it to .env.local" },
      { status: 500 }
    );
  }

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return transcribeFromBlob(req, apiKey);
  }

  try {
    const formData = await req.formData();
    const file = formData.get("audio") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }

    const transcript = await transcribe(apiKey, file);
    return NextResponse.json({ transcript });
  } catch (err: unknown) {
    console.error("Transcription error:", err);
    const message = err instanceof Error ? err.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

type AudioInput = File | Awaited<ReturnType<typeof toFile>>;

async function transcribe(apiKey: string, file: AudioInput): Promise<string> {
  const openai = new OpenAI({ apiKey });
  const transcription = await openai.audio.transcriptions.create({
    file,
    model: "whisper-1",
    response_format: "text",
  });
  return transcription as unknown as string;
}

// Only accept URLs in this project's own Blob store, under calls/.
function ownBlobUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  const token = process.env.BLOB_READ_WRITE_TOKEN || "";
  const storeId = token.split("_")[3];
  if (!storeId) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const expectedHost = `${storeId}.private.blob.vercel-storage.com`.toLowerCase();
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== expectedHost) return null;
  if (!url.pathname.startsWith(`/${UPLOAD_PREFIX}`) || url.pathname.includes("..")) return null;
  return url;
}

async function transcribeFromBlob(req: NextRequest, apiKey: string) {
  let body: { blobUrl?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }

  const url = ownBlobUrl(body.blobUrl);
  if (!url) {
    return NextResponse.json({ error: "Upload not found. Please try again." }, { status: 400 });
  }
  const blobUrl = url.toString();

  try {
    const result = await get(blobUrl, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json(
        { error: "The uploaded file could not be found. Please upload it again." },
        { status: 404 }
      );
    }

    const type = result.blob.contentType;
    if (!isAudioType(type)) {
      return NextResponse.json({ error: NOT_AUDIO_MESSAGE }, { status: 415 });
    }
    if ((result.blob.size ?? 0) > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: TOO_LARGE_MESSAGE }, { status: 413 });
    }

    const bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
    if (bytes.length > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: TOO_LARGE_MESSAGE }, { status: 413 });
    }

    // The transcription API reads the format from the file name, so keep the extension.
    const ext = fileExtension(url.pathname) || "mp3";
    const file = await toFile(bytes, `call.${ext}`, { type: type || undefined });
    const transcript = await transcribe(apiKey, file);
    return NextResponse.json({ transcript });
  } catch (err: unknown) {
    console.error("Transcription error:", err);
    const message = err instanceof Error ? err.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    // Call audio holds customer information. Never leave it in storage.
    try {
      await del(blobUrl);
    } catch (err) {
      console.error("Blob delete failed:", err);
    }
    await sweepAbandonedUploads();
  }
}
