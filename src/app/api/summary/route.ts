import { NextResponse } from "next/server";
import OpenAI from "openai";

export async function POST(req: Request) {
  try {
    const { transcript } = await req.json();
    if (!transcript) {
      return NextResponse.json({ error: "No transcript provided" }, { status: 400 });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || apiKey === "your_openai_api_key_here") {
      return NextResponse.json({ error: "API key not configured" }, { status: 500 });
    }

    const openai = new OpenAI({ apiKey });

    const response = await openai.responses.create({
      model: process.env.OPENAI_SUMMARY_MODEL ?? "gpt-5.5",
      instructions:
        "You are a professional sales call analyst for a moving company. Write a 2-3 sentence factual summary. Cover customer need, pricing/services/coverage discussed, and outcome or next steps. No bullet points.",
      input: `Summarize this sales call:\n\n${transcript.slice(0, 8000)}`,
      store: false,
      max_output_tokens: 220,
    });

    const summary = response.output_text || "Summary unavailable.";
    return NextResponse.json({ summary });
  } catch (err) {
    console.error("Summary error:", err);
    return NextResponse.json({ error: "Failed to generate summary" }, { status: 500 });
  }
}
