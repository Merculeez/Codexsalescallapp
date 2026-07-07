import { NextRequest, NextResponse } from "next/server";
import { buildDisputePacketText, type CallMetadata, type CyaEvaluation } from "@/lib/cya";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const evaluation = body.evaluation as CyaEvaluation | undefined;
    const metadata = (body.metadata ?? {}) as CallMetadata;

    if (!evaluation) {
      return NextResponse.json({ error: "Evaluation is required" }, { status: 400 });
    }

    const text = buildDisputePacketText(evaluation, metadata);
    const html = `<pre style="font-family: system-ui, -apple-system, Segoe UI, sans-serif; white-space: pre-wrap;">${escapeHtml(text)}</pre>`;

    return NextResponse.json({ text, html });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to build dispute packet";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
