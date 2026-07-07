export type CallSourceType = "recording" | "audio_import" | "transcript_paste" | "transcript_import";
export type CallStatus = "captured" | "transcribing" | "analyzing" | "protected" | "needs_follow_up" | "high_risk" | "failed";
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

export interface ChatCitation extends EvidenceItem {}

export interface ChatAnswer {
  answer: string;
  citations: ChatCitation[];
  notFound: boolean;
  recommendedAction: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations?: ChatCitation[];
}

export interface CallRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  sourceType: CallSourceType;
  status: CallStatus;
  metadata: CallMetadata;
  audioUri?: string;
  audioName?: string;
  transcript?: string;
  segments: TranscriptSegment[];
  evaluation?: CyaEvaluation;
  error?: string;
}
