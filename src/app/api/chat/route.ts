import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { CYA_CHAT_SCHEMA, type CyaEvaluation, type TranscriptSegment } from "@/lib/cya";

const MAX_TRANSCRIPT_CHARS = 120_000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const evaluation = body.evaluation as CyaEvaluation | undefined;
    const segments = Array.isArray(body.segments) ? (body.segments as TranscriptSegment[]) : [];

    if (!transcript || !question) {
      return NextResponse.json({ error: "Transcript and question are required" }, { status: 400 });
    }

    if (transcript.length > MAX_TRANSCRIPT_CHARS) {
      return NextResponse.json(
        { error: `Transcript is too long. Limit is ${MAX_TRANSCRIPT_CHARS} characters.` },
        { status: 413 }
      );
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey === "your_openai_api_key_here") {
      return NextResponse.json({ error: "OpenAI API key not configured" }, { status: 500 });
    }

    const openai = new OpenAI({ apiKey });
    const model = process.env.OPENAI_CHAT_MODEL ?? process.env.OPENAI_EVALUATION_MODEL ?? "gpt-5.5";
    const response = await openai.responses.create({
      model,
      instructions: `
Answer as a moving-company sales call evidence assistant. Use only the transcript and supplied evaluation.
If the transcript does not prove the answer, set notFound to true and say what evidence is missing.
Every factual answer must include exact transcript quotes in citations. Do not invent timestamps or speakers.
Keep the answer concise and useful for a manager or sales rep handling a customer complaint.
`,
      input: [
        {
          role: "user",
          content: JSON.stringify({ question, evaluation, segments, transcript }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "cya_transcript_chat_answer",
          schema: CYA_CHAT_SCHEMA,
          strict: true,
        },
      },
      store: false,
      max_output_tokens: 1800,
    });

    return NextResponse.json({
      answer: JSON.parse(response.output_text),
      model,
      source: "openai_structured_output",
    });
  } catch (err: unknown) {
    console.error("Chat error:", err);
    const message = err instanceof Error ? err.message : "Failed to answer transcript question";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
