export type CheckStatus = "covered" | "missing" | "unclear" | "not_applicable";
export type RiskLevel = "low" | "medium" | "high";

export interface TranscriptSegment {
  speaker: string;
  start?: number | null;
  end?: number | null;
  text: string;
}

export interface CallMetadata {
  customerName?: string;
  repName?: string;
  callDate?: string;
  phoneOrJobId?: string;
  callType?: string;
  moveDate?: string;
  origin?: string;
  destination?: string;
  expectedCrewSize?: string;
  expectedRatePlan?: string;
  consentNote?: string;
}

export interface EvidenceItem {
  quote: string;
  speaker: string;
  timestampStart: number | null;
  timestampEnd: number | null;
}

export interface ScorecardItem {
  id: string;
  label: string;
  status: CheckStatus;
  risk: RiskLevel;
  confidence: number;
  evidence: EvidenceItem[];
  whyItMatters: string;
  recommendedFollowUp: string;
}

export interface CyaEvaluation {
  overallStatus: "protected" | "needs_follow_up" | "high_risk";
  overallScore: number;
  shortSummary: string;
  pricingSummary: string;
  commitmentsByRep: string[];
  commitmentsByCustomer: string[];
  riskSummary: string;
  disputePacketSummary: string;
  recommendedFollowUpText: string;
  managerCoachingNote: string;
  redFlags: string[];
  scorecard: ScorecardItem[];
}

export const SCORECARD_DEFINITIONS = [
  {
    id: "hourly_rate",
    label: "Hourly rate quoted",
    whyItMatters: "Proves the customer was told the labor rate before the move.",
  },
  {
    id: "exact_amount",
    label: "Exact dollar amount quoted",
    whyItMatters: "Protects against later disputes over what the rate actually was.",
  },
  {
    id: "rate_conditions",
    label: "Rate conditions explained",
    whyItMatters: "Clarifies when rates, fees, or crew assumptions may change.",
  },
  {
    id: "minimum_hours",
    label: "Minimum hours explained",
    whyItMatters: "Protects against complaints about minimum billing.",
  },
  {
    id: "trip_fuel_fees",
    label: "Trip, travel, fuel, or truck fees explained",
    whyItMatters: "Protects against hidden-fee complaints.",
  },
  {
    id: "crew_size",
    label: "Crew size discussed",
    whyItMatters: "Clarifies the labor plan behind the quoted rate.",
  },
  {
    id: "estimate_vs_guarantee",
    label: "Estimate vs guarantee language",
    whyItMatters: "Separates a nonbinding estimate from a guaranteed price.",
  },
  {
    id: "guarantee_detected",
    label: "Guaranteed price or fixed range detected",
    whyItMatters: "Flags promises that may expose the company to pricing disputes.",
  },
  {
    id: "valuation_coverage",
    label: "Valuation, coverage, or insurance explained",
    whyItMatters: "Protects against damage-coverage misunderstandings.",
  },
  {
    id: "coverage_acknowledgment",
    label: "Customer acknowledged coverage",
    whyItMatters: "Shows the customer understood or accepted the coverage explanation.",
  },
  {
    id: "deposit_payment",
    label: "Deposit or payment collected or declined",
    whyItMatters: "Clarifies whether booking payment was completed or still pending.",
  },
  {
    id: "safe_payment_handling",
    label: "Card/payment details handled safely",
    whyItMatters: "Avoids storing sensitive card data in the call record.",
  },
  {
    id: "cancellation_policy",
    label: "Cancellation or reschedule policy",
    whyItMatters: "Protects against disputes when the customer changes the move.",
  },
  {
    id: "move_window",
    label: "Move date and arrival window",
    whyItMatters: "Confirms the schedule and arrival expectation.",
  },
  {
    id: "inventory_large_items",
    label: "Inventory and large items discussed",
    whyItMatters: "Protects against scope changes and unquoted heavy items.",
  },
  {
    id: "access_conditions",
    label: "Stairs, elevator, long carry, parking, or access issues",
    whyItMatters: "Flags job conditions that can affect time and price.",
  },
  {
    id: "packing_materials",
    label: "Packing and materials discussed",
    whyItMatters: "Clarifies whether packing labor or materials are included.",
  },
  {
    id: "extra_stops",
    label: "Extra stops discussed",
    whyItMatters: "Protects against unplanned stop charges or timing issues.",
  },
  {
    id: "customer_objections",
    label: "Customer objections captured",
    whyItMatters: "Shows concerns raised and how the rep responded.",
  },
  {
    id: "next_action",
    label: "Next action or follow-up",
    whyItMatters: "Clarifies what happens after the call.",
  },
] as const;

const statusEnum = ["covered", "missing", "unclear", "not_applicable"];
const riskEnum = ["low", "medium", "high"];

export const CYA_EVALUATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "overallStatus",
    "overallScore",
    "shortSummary",
    "pricingSummary",
    "commitmentsByRep",
    "commitmentsByCustomer",
    "riskSummary",
    "disputePacketSummary",
    "recommendedFollowUpText",
    "managerCoachingNote",
    "redFlags",
    "scorecard",
  ],
  properties: {
    overallStatus: {
      type: "string",
      enum: ["protected", "needs_follow_up", "high_risk"],
    },
    overallScore: { type: "number", minimum: 0, maximum: 100 },
    shortSummary: { type: "string" },
    pricingSummary: { type: "string" },
    commitmentsByRep: { type: "array", items: { type: "string" } },
    commitmentsByCustomer: { type: "array", items: { type: "string" } },
    riskSummary: { type: "string" },
    disputePacketSummary: { type: "string" },
    recommendedFollowUpText: { type: "string" },
    managerCoachingNote: { type: "string" },
    redFlags: { type: "array", items: { type: "string" } },
    scorecard: {
      type: "array",
      minItems: SCORECARD_DEFINITIONS.length,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "label",
          "status",
          "risk",
          "confidence",
          "evidence",
          "whyItMatters",
          "recommendedFollowUp",
        ],
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          status: { type: "string", enum: statusEnum },
          risk: { type: "string", enum: riskEnum },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          evidence: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["quote", "speaker", "timestampStart", "timestampEnd"],
              properties: {
                quote: { type: "string" },
                speaker: { type: "string" },
                timestampStart: { type: ["number", "null"] },
                timestampEnd: { type: ["number", "null"] },
              },
            },
          },
          whyItMatters: { type: "string" },
          recommendedFollowUp: { type: "string" },
        },
      },
    },
  },
} as const;

export const CYA_CHAT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "citations", "notFound", "recommendedAction"],
  properties: {
    answer: { type: "string" },
    notFound: { type: "boolean" },
    recommendedAction: { type: "string" },
    citations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["quote", "speaker", "timestampStart", "timestampEnd"],
        properties: {
          quote: { type: "string" },
          speaker: { type: "string" },
          timestampStart: { type: ["number", "null"] },
          timestampEnd: { type: ["number", "null"] },
        },
      },
    },
  },
} as const;

export function buildEvidenceHints(transcript: string) {
  const patterns: Array<{ id: string; regex: RegExp }> = [
    { id: "hourly_rate", regex: /\b(\$?\d{2,4}(?:\.\d{2})?)\s*(?:an?\s*)?(?:hour|hr|per hour)\b/gi },
    { id: "minimum_hours", regex: /\b(?:minimum|min)\s+(?:is\s+)?(?:\d+|two|three|four|five)\s+hours?\b/gi },
    { id: "valuation_coverage", regex: /\b(coverage|valuation|insurance|liability|sixty cents|60 cents|\.60)\b/gi },
    { id: "deposit_payment", regex: /\b(deposit|card on file|credit card|debit card|charged|payment)\b/gi },
    { id: "estimate_vs_guarantee", regex: /\b(estimate|not a guarantee|not guaranteed|guarantee|guaranteed|range)\b/gi },
    { id: "trip_fuel_fees", regex: /\b(trip fee|travel fee|fuel|truck fee|service fee|surcharge)\b/gi },
    { id: "access_conditions", regex: /\b(stairs?|elevator|long carry|parking|walk up|access)\b/gi },
    { id: "packing_materials", regex: /\b(packing|boxes|materials|wrap|blankets|tape)\b/gi },
    { id: "extra_stops", regex: /\b(extra stop|second stop|pickup stop|drop off stop|additional stop)\b/gi },
  ];

  return patterns.flatMap(({ id, regex }) => {
    const matches: Array<{ id: string; quote: string; start: number; end: number }> = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(transcript)) !== null) {
      const start = Math.max(0, match.index - 120);
      const end = Math.min(transcript.length, match.index + match[0].length + 120);
      matches.push({
        id,
        quote: transcript.slice(start, end).replace(/\s+/g, " ").trim(),
        start,
        end,
      });
    }
    return matches.slice(0, 6);
  });
}

export function buildDisputePacketText(evaluation: CyaEvaluation, metadata: CallMetadata = {}) {
  const lines = [
    "CYA Sales Call Dispute Packet",
    "",
    metadata.customerName ? `Customer: ${metadata.customerName}` : "",
    metadata.repName ? `Rep: ${metadata.repName}` : "",
    metadata.callDate ? `Call date: ${metadata.callDate}` : "",
    metadata.phoneOrJobId ? `Phone/job ID: ${metadata.phoneOrJobId}` : "",
    metadata.moveDate ? `Move date: ${metadata.moveDate}` : "",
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

export function formatTimestamp(seconds: number | null) {
  if (seconds === null || Number.isNaN(seconds)) return "time unavailable";
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}
