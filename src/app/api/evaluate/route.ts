import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import {
  CYA_EVALUATION_SCHEMA,
  SCORECARD_DEFINITIONS,
  buildEvidenceHints,
  type CallMetadata,
  type TranscriptSegment,
} from "@/lib/cya";

const MAX_TRANSCRIPT_CHARS = 120_000;

const instructions = `
You are a senior sales call QA analyst for a moving company. Your job is evidence, not optimism.

Evaluate whether the transcript proves each CYA sales-call topic was covered. A topic is covered only when the transcript contains direct support. If evidence is weak, mark unclear. If the topic is not expected for this call type, mark not_applicable.

Critical rules:
- Never invent quotes, timestamps, speaker labels, promises, or customer acknowledgments.
- Every covered item must include at least one exact quote from the transcript.
- If there is no exact transcript evidence, evidence must be an empty array.
- Distinguish a customer asking for a guarantee from the rep making a guarantee.
- Distinguish "this is an estimate" from "this is guaranteed."
- Treat guarantee language as high risk unless the rep clearly corrected it.
- Do not include full card numbers or sensitive payment details in evidence quotes.
- Focus on what can be proven if the customer complains later.

Return one scorecard item for each of these definitions in this order:
${SCORECARD_DEFINITIONS.map((item, index) => `${index + 1}. ${item.id}: ${item.label} - ${item.whyItMatters}`).join("\n")}
`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
    const metadata = (body.metadata ?? {}) as CallMetadata;
    const segments = Array.isArray(body.segments) ? (body.segments as TranscriptSegment[]) : [];

    if (!transcript) {
      return NextResponse.json({ error: "No transcript provided" }, { status: 400 });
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
    const model = process.env.OPENAI_EVALUATION_MODEL ?? "gpt-5.5";
    const response = await openai.responses.create({
      model,
      instructions,
      input: [
        {
          role: "user",
          content: JSON.stringify({
            metadata,
            segments,
            evidenceHints: buildEvidenceHints(transcript),
            transcript,
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "cya_call_evaluation",
          schema: CYA_EVALUATION_SCHEMA,
          strict: true,
        },
      },
      store: false,
      max_output_tokens: 6000,
    });

    return NextResponse.json({
      evaluation: JSON.parse(response.output_text),
      model,
      source: "openai_structured_output",
    });
  } catch (err: unknown) {
    console.error("Evaluation error:", err);
    const message = err instanceof Error ? err.message : "Failed to evaluate call";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
