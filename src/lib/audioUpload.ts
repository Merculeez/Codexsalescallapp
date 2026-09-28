// Shared rules for call-audio uploads. Used by the browser (UploadForm),
// the Blob token route and the transcribe route, so all three agree.

// OpenAI's transcription endpoint refuses files over 25 MB, so there is no
// point storing anything bigger.
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

// Vercel functions refuse request bodies over 4.5 MB. Anything the browser
// sends straight to /api/transcribe must stay under this.
export const MAX_DIRECT_BYTES = 4 * 1024 * 1024;

// Every uploaded call lands under this folder in the Blob store.
export const UPLOAD_PREFIX = "calls/";

export const ALLOWED_AUDIO_TYPES = [
  "audio/*",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/webm",
  "audio/ogg",
  "audio/flac",
];

// Extensions the transcription API understands, mapped to an audio type.
// Browsers report .mp4 and .webm as video/*, and sometimes give no type at
// all on Windows, so the extension decides when the browser's type is not audio.
const EXTENSION_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  mpga: "audio/mpeg",
  mpeg: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  wav: "audio/wav",
  webm: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
};

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

// Returns the audio content type to upload with, or null if the file is not audio.
export function audioContentType(name: string, browserType: string): string | null {
  if (browserType && browserType.startsWith("audio/")) return browserType;
  return EXTENSION_TYPES[fileExtension(name)] ?? null;
}

export function isAudioType(type: string | null | undefined): boolean {
  return !!type && type.toLowerCase().startsWith("audio/");
}

// Blob pathname for an upload: calls/<safe-name>.<ext>. Blob adds a random suffix.
export function uploadPathname(name: string): string {
  const ext = fileExtension(name) || "mp3";
  const base = name
    .slice(0, name.length - (fileExtension(name) ? ext.length + 1 : 0))
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "call";
  return `${UPLOAD_PREFIX}${base}.${ext}`;
}

export function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const TOO_LARGE_MESSAGE =
  "This file is too large. The transcription service accepts audio up to 25 MB. " +
  "Try a shorter recording, or export it as a lower-bitrate MP3.";

export const NOT_AUDIO_MESSAGE =
  "That file is not an audio file. Upload an MP3, M4A, WAV, MP4, WebM, OGG or FLAC recording.";
