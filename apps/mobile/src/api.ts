import type { CallMetadata, ChatAnswer, CyaEvaluation, TranscriptSegment } from "./types";

const DEFAULT_API_BASE_URL = "https://codexsalescallapp-3rk3.vercel.app";
const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? DEFAULT_API_BASE_URL;

export interface AudioUpload {
  uri: string;
  name: string;
  mimeType: string;
}

export interface TranscriptionResult {
  transcript: string;
  segments: TranscriptSegment[];
  model: string;
}

export async function transcribeAudio(audio: AudioUpload): Promise<TranscriptionResult> {
  const formData = new FormData();
  formData.append("audio", {
    uri: audio.uri,
    name: audio.name,
    type: audio.mimeType,
  } as unknown as Blob);

  const response = await fetch(`${API_BASE_URL}/api/transcribe`, {
    method: "POST",
    body: formData,
  });

  return parseResponse<TranscriptionResult>(response);
}

export async function evaluateTranscript(params: {
  transcript: string;
  metadata: CallMetadata;
  segments: TranscriptSegment[];
}): Promise<CyaEvaluation> {
  const response = await fetch(`${API_BASE_URL}/api/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = await parseResponse<{ evaluation: CyaEvaluation }>(response);
  return data.evaluation;
}

export async function askTranscriptQuestion(params: {
  transcript: string;
  question: string;
  evaluation?: CyaEvaluation;
  segments: TranscriptSegment[];
}): Promise<ChatAnswer> {
  const response = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = await parseResponse<{ answer: ChatAnswer }>(response);
  return data.answer;
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new Error(data.error ?? `Request failed with status ${response.status}`);
  }

  return data as T;
}
