import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";
import type { CallRecord, CyaEvaluation } from "./types";

export function formatTimestamp(seconds: number | null) {
  if (seconds === null || Number.isNaN(seconds)) return "time unavailable";
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function buildDisputePacketText(call: CallRecord) {
  const evaluation = call.evaluation;
  if (!evaluation) {
    return "No completed evaluation is available for this call.";
  }

  const lines = [
    "CYA Sales Call Dispute Packet",
    "",
    call.metadata.customerName ? `Customer: ${call.metadata.customerName}` : "",
    call.metadata.repName ? `Rep: ${call.metadata.repName}` : "",
    call.metadata.callDate ? `Call date: ${call.metadata.callDate}` : "",
    call.metadata.phoneOrJobId ? `Phone/job ID: ${call.metadata.phoneOrJobId}` : "",
    call.metadata.moveDate ? `Move date: ${call.metadata.moveDate}` : "",
    "",
    `Overall status: ${evaluation.overallStatus}`,
    `Overall score: ${evaluation.overallScore}`,
    "",
    "Summary:",
    evaluation.disputePacketSummary,
    "",
    "Pricing:",
    evaluation.pricingSummary,
    "",
    "Risk summary:",
    evaluation.riskSummary,
    "",
    "Commitments by rep:",
    ...asLines(evaluation.commitmentsByRep),
    "",
    "Commitments by customer:",
    ...asLines(evaluation.commitmentsByCustomer),
    "",
    "Evidence:",
    ...evaluation.scorecard.flatMap((item) => {
      const evidence =
        item.evidence.length === 0
          ? ["  Evidence: not found"]
          : item.evidence.map(
              (evidenceItem) =>
                `  ${formatTimestamp(evidenceItem.timestampStart)} ${evidenceItem.speaker}: "${evidenceItem.quote}"`
            );
      return [`- ${item.label}: ${item.status} (${item.risk})`, ...evidence];
    }),
    "",
    "Recommended follow-up:",
    evaluation.recommendedFollowUpText,
  ];

  return lines.filter((line) => line !== "").join("\n");
}

export async function shareDisputeText(call: CallRecord) {
  await Share.share({
    title: "CYA Sales Call Dispute Packet",
    message: buildDisputePacketText(call),
  });
}

export async function shareDisputePdf(call: CallRecord) {
  const html = buildPacketHtml(call.evaluation, buildDisputePacketText(call));
  const file = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/pdf",
    dialogTitle: "Share dispute packet",
  });
}

function asLines(items: string[]) {
  return items.length > 0 ? items.map((item) => `- ${item}`) : ["- none found"];
}

function buildPacketHtml(evaluation: CyaEvaluation | undefined, text: string) {
  const title = evaluation?.overallStatus?.replace(/_/g, " ") ?? "call packet";
  return `
    <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif; padding: 28px; color: #111827;">
        <h1 style="margin-bottom: 4px;">CYA Sales Call Dispute Packet</h1>
        <p style="margin-top: 0; color: #4b5563;">Status: ${escapeHtml(title)}</p>
        <pre style="white-space: pre-wrap; font-family: inherit; line-height: 1.45;">${escapeHtml(text)}</pre>
      </body>
    </html>
  `;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
