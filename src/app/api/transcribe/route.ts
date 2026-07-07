import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import type { TranscriptSegment } from "@/lib/cya";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("audio") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }

    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Audio file is too large. OpenAI transcription uploads are limited to 25 MB." },
        { status: 413 }
      );
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey === "your_openai_api_key_here") {
      return NextResponse.json(
        { error: "OpenAI API key not configured. Add it to .env.local" },
        { status: 500 }
      );
    }

    const openai = new OpenAI({ apiKey });

    const preferredModel = process.env.OPENAI_TRANSCRIBE_MODEL ?? "gpt-4o-transcribe-diarize";
    let model = preferredModel;
    let transcription: unknown;

    try {
      transcription = await openai.audio.transcriptions.create({
        file,
        model: preferredModel,
        response_format: "diarized_json",
        chunking_strategy: "auto",
      } as never);
    } catch (error) {
      console.warn("Diarized transcription failed, falling back to non-diarized transcription", error);
      model = "gpt-4o-transcribe";
      transcription = await openai.audio.transcriptions.create({
        file,
        model,
        response_format: "json",
      });
    }

    const { transcript, segments } = normalizeTranscription(transcription);
    return NextResponse.json({ transcript, segments, model });
  } catch (err: unknown) {
    console.error("Transcription error:", err);
    const message = err instanceof Error ? err.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function normalizeTranscription(transcription: unknown): {
  transcript: string;
  segments: TranscriptSegment[];
} {
  if (typeof transcription === "string") {
    return { transcript: transcription, segments: [] };
  }

  const value = transcription as {
    text?: string;
    segments?: Array<{
      speaker?: string;
      start?: number;
      end?: number;
      text?: string;
    }>;
  };

  const segments =
    value.segments?.map((segment, index) => ({
      speaker: segment.speaker ?? `Speaker ${index + 1}`,
      start: segment.start ?? null,
      end: segment.end ?? null,
      text: segment.text ?? "",
    })) ?? [];

  const transcript =
    value.text ??
    segments
      .map((segment) => `${segment.speaker}: ${segment.text}`)
      .join("\n")
      .trim();

  return { transcript, segments };
}

