import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { askTranscriptQuestion, evaluateTranscript, transcribeAudio } from "../src/api";
import { formatTimestamp, shareDisputePdf, shareDisputeText } from "../src/disputePacket";
import { deleteCall, listCalls, saveCall } from "../src/storage";
import type {
  CallMetadata,
  CallRecord,
  CallSourceType,
  ChatMessage,
  CyaEvaluation,
} from "../src/types";

const quickQuestions = [
  "Did I quote the hourly rate?",
  "Did I promise a guaranteed price?",
  "Where did we talk about coverage?",
  "What exactly did I say about the minimum?",
  "What could the customer complain about later?",
];

const emptyMetadata: CallMetadata = {
  callDate: new Date().toISOString().slice(0, 10),
  callType: "sales_call",
};

export default function HomeScreen() {
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    directory: "document",
    isMeteringEnabled: true,
  });
  const recorderState = useAudioRecorderState(recorder, 500);

  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<CallMetadata>(emptyMetadata);
  const [pastedTranscript, setPastedTranscript] = useState("");
  const [working, setWorking] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const selectedCall = calls.find((call) => call.id === selectedCallId) ?? null;
  const statusCounts = useMemo(() => {
    return {
      highRisk: calls.filter((call) => call.status === "high_risk").length,
      followUp: calls.filter((call) => call.status === "needs_follow_up").length,
      protected: calls.filter((call) => call.status === "protected").length,
    };
  }, [calls]);

  const refreshCalls = useCallback(async () => {
    const nextCalls = await listCalls();
    setCalls(nextCalls);
    if (!selectedCallId && nextCalls.length > 0) {
      setSelectedCallId(nextCalls[0].id);
    }
  }, [selectedCallId]);

  useEffect(() => {
    refreshCalls().catch((error) => Alert.alert("Storage error", error.message));
  }, [refreshCalls]);

  async function startRecording() {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Microphone required", "Enable microphone access to record a call.");
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: "doNotMix",
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      Alert.alert("Recording error", getErrorMessage(error));
    }
  }

  async function stopRecording() {
    try {
      setWorking(true);
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const audioUri = recorder.uri ?? recorderState.url;
      if (!audioUri) {
        throw new Error("Recording stopped, but no audio file was returned.");
      }

      await createCallFromAudio({
        uri: audioUri,
        name: `sales-call-${Date.now()}.m4a`,
        mimeType: "audio/m4a",
        sourceType: "recording",
      });
    } catch (error) {
      Alert.alert("Recording error", getErrorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  async function importFile() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/*", "text/*", "application/json"],
        copyToCacheDirectory: true,
        base64: false,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? guessMimeType(asset.name);
      const isTranscript = mimeType.startsWith("text/") || !!asset.name.match(/\.(txt|md|json)$/i);

      setWorking(true);
      if (isTranscript) {
        const transcript = await fetch(asset.uri).then((response) => response.text());
        await createCallFromTranscript(transcript, "transcript_import");
      } else {
        await createCallFromAudio({
          uri: asset.uri,
          name: asset.name,
          mimeType,
          sourceType: "audio_import",
        });
      }
    } catch (error) {
      Alert.alert("Import error", getErrorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  async function submitPastedTranscript() {
    if (!pastedTranscript.trim()) {
      Alert.alert("Transcript required", "Paste a transcript before analyzing.");
      return;
    }

    try {
      setWorking(true);
      await createCallFromTranscript(pastedTranscript.trim(), "transcript_paste");
      setPastedTranscript("");
    } catch (error) {
      Alert.alert("Analysis error", getErrorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  async function createCallFromAudio(params: {
    uri: string;
    name: string;
    mimeType: string;
    sourceType: CallSourceType;
  }) {
    let call = buildCall({
      sourceType: params.sourceType,
      status: "transcribing",
      audioUri: params.uri,
      audioName: params.name,
      metadata,
    });
    await persistAndSelect(call);

    try {
      const transcription = await transcribeAudio(params);
      call = {
        ...call,
        updatedAt: new Date().toISOString(),
        status: "analyzing",
        transcript: transcription.transcript,
        segments: transcription.segments,
      };
      await persistAndSelect(call);
      await evaluateAndSave(call);
    } catch (error) {
      await persistAndSelect({
        ...call,
        updatedAt: new Date().toISOString(),
        status: "failed",
        error: getErrorMessage(error),
      });
    }
  }

  async function createCallFromTranscript(transcript: string, sourceType: CallSourceType) {
    const call = buildCall({
      sourceType,
      status: "analyzing",
      transcript,
      metadata,
    });
    await persistAndSelect(call);
    await evaluateAndSave(call);
  }

  async function evaluateAndSave(call: CallRecord) {
    try {
      const evaluation = await evaluateTranscript({
        transcript: call.transcript ?? "",
        metadata: call.metadata,
        segments: call.segments,
      });
      await persistAndSelect({
        ...call,
        updatedAt: new Date().toISOString(),
        status: evaluation.overallStatus,
        evaluation,
      });
    } catch (error) {
      await persistAndSelect({
        ...call,
        updatedAt: new Date().toISOString(),
        status: "failed",
        error: getErrorMessage(error),
      });
    }
  }

  async function persistAndSelect(call: CallRecord) {
    await saveCall(call);
    setSelectedCallId(call.id);
    setChatMessages([]);
    await refreshCalls();
  }

  async function removeSelectedCall() {
    if (!selectedCall) return;
    await deleteCall(selectedCall.id);
    setSelectedCallId(null);
    setChatMessages([]);
    await refreshCalls();
  }

  async function askQuestion(question = chatInput.trim()) {
    if (!selectedCall?.transcript || !question) return;
    const userMessage: ChatMessage = {
      id: makeId(),
      role: "user",
      text: question,
    };
    setChatMessages((current) => [...current, userMessage]);
    setChatInput("");

    try {
      const answer = await askTranscriptQuestion({
        transcript: selectedCall.transcript,
        question,
        evaluation: selectedCall.evaluation,
        segments: selectedCall.segments,
      });
      setChatMessages((current) => [
        ...current,
        {
          id: makeId(),
          role: "assistant",
          text: `${answer.answer}\n\nRecommended action: ${answer.recommendedAction}`,
          citations: answer.citations,
        },
      ]);
    } catch (error) {
      setChatMessages((current) => [
        ...current,
        {
          id: makeId(),
          role: "assistant",
          text: `I could not answer that yet: ${getErrorMessage(error)}`,
        },
      ]);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>Mobile CYA evidence</Text>
            <Text style={styles.title}>Sales Call Shield</Text>
          </View>
          {working || recorderState.isRecording ? (
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{recorderState.isRecording ? "Recording" : "Working"}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.metricsRow}>
          <Metric label="Protected" value={statusCounts.protected} tone="good" />
          <Metric label="Follow-up" value={statusCounts.followUp} tone="warn" />
          <Metric label="High risk" value={statusCounts.highRisk} tone="bad" />
        </View>

        <MetadataForm metadata={metadata} onChange={setMetadata} />

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Create call review</Text>
          <Text style={styles.panelCopy}>
            Record only conversations you are allowed to capture. For native iPhone calls, import the Notes
            recording or transcript after the call.
          </Text>
          <View style={styles.actionGrid}>
            {!recorderState.isRecording ? (
              <ActionButton label="Record Call" onPress={startRecording} disabled={working} primary />
            ) : (
              <>
                <ActionButton label="Pause" onPress={() => recorder.pause()} disabled={working} />
                <ActionButton label="Stop and Analyze" onPress={stopRecording} disabled={working} primary />
              </>
            )}
            <ActionButton label="Import Audio/Text" onPress={importFile} disabled={working} />
          </View>
          {recorderState.isRecording ? (
            <Text style={styles.recorderTimer}>
              Recording {Math.round(recorderState.durationMillis / 1000)}s
            </Text>
          ) : null}
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Paste transcript</Text>
          <TextInput
            value={pastedTranscript}
            onChangeText={setPastedTranscript}
            placeholder="Paste a transcript here..."
            placeholderTextColor="#64748b"
            multiline
            style={[styles.input, styles.transcriptInput]}
          />
          <ActionButton label="Analyze Pasted Transcript" onPress={submitPastedTranscript} disabled={working} primary />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent calls</Text>
          <Text style={styles.sectionMeta}>{calls.length} saved</Text>
        </View>
        {calls.length === 0 ? (
          <Text style={styles.emptyText}>No calls yet. Record, import, or paste a transcript to start.</Text>
        ) : (
          calls.map((call) => (
            <Pressable
              key={call.id}
              style={[styles.callRow, selectedCall?.id === call.id && styles.callRowActive]}
              onPress={() => {
                setSelectedCallId(call.id);
                setChatMessages([]);
              }}
            >
              <View style={styles.callRowTop}>
                <Text style={styles.callTitle}>
                  {call.metadata.customerName || call.metadata.phoneOrJobId || "Untitled call"}
                </Text>
                <StatusPill status={call.status} />
              </View>
              <Text style={styles.callMeta}>
                {new Date(call.createdAt).toLocaleString()} - {call.sourceType.replace(/_/g, " ")}
              </Text>
              {call.error ? <Text style={styles.errorText}>{call.error}</Text> : null}
            </Pressable>
          ))
        )}

        {selectedCall ? (
          <CallDetail
            call={selectedCall}
            chatInput={chatInput}
            chatMessages={chatMessages}
            onChatInput={setChatInput}
            onAskQuestion={askQuestion}
            onDelete={removeSelectedCall}
          />
        ) : null}

        {working ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator color="#38bdf8" />
            <Text style={styles.loadingText}>Processing call...</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function CallDetail(props: {
  call: CallRecord;
  chatInput: string;
  chatMessages: ChatMessage[];
  onChatInput: (value: string) => void;
  onAskQuestion: (question?: string) => void;
  onDelete: () => void;
}) {
  const { call } = props;
  const highRiskItems = call.evaluation?.scorecard.filter(
    (item) => item.risk === "high" || item.status === "missing" || item.status === "unclear"
  );

  return (
    <View style={styles.detail}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Call evidence</Text>
        <StatusPill status={call.status} />
      </View>

      {call.audioUri ? <AudioPlayback uri={call.audioUri} /> : null}

      {call.evaluation ? (
        <>
          <View style={styles.scorePanel}>
            <Text style={styles.scoreValue}>{call.evaluation.overallScore}</Text>
            <View style={styles.scoreTextBlock}>
              <Text style={styles.scoreLabel}>{call.evaluation.overallStatus.replace(/_/g, " ")}</Text>
              <Text style={styles.panelCopy}>{call.evaluation.shortSummary}</Text>
            </View>
          </View>

          <SummaryBlock title="Pricing summary" text={call.evaluation.pricingSummary} />
          <SummaryBlock title="Risk summary" text={call.evaluation.riskSummary} />
          <SummaryBlock title="Manager coaching" text={call.evaluation.managerCoachingNote} />
          <SummaryBlock title="Follow-up text" text={call.evaluation.recommendedFollowUpText} />

          {highRiskItems && highRiskItems.length > 0 ? (
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Weak or risky evidence</Text>
              {highRiskItems.map((item) => (
                <ScorecardCard key={item.id} item={item} />
              ))}
            </View>
          ) : null}

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Full scorecard</Text>
            {call.evaluation.scorecard.map((item) => (
              <ScorecardCard key={item.id} item={item} />
            ))}
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Dispute packet</Text>
            <View style={styles.actionGrid}>
              <ActionButton label="Share PDF" onPress={() => shareDisputePdf(call)} primary />
              <ActionButton label="Share Text" onPress={() => shareDisputeText(call)} />
            </View>
          </View>
        </>
      ) : (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Analysis pending</Text>
          <Text style={styles.panelCopy}>
            {call.status === "failed" ? call.error : "This call has been captured but has not finished analysis."}
          </Text>
        </View>
      )}

      {call.transcript ? (
        <>
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Chat with transcript</Text>
            <View style={styles.chips}>
              {quickQuestions.map((question) => (
                <Pressable key={question} style={styles.chip} onPress={() => props.onAskQuestion(question)}>
                  <Text style={styles.chipText}>{question}</Text>
                </Pressable>
              ))}
            </View>
            {props.chatMessages.map((message) => (
              <View
                key={message.id}
                style={[styles.chatBubble, message.role === "user" ? styles.userBubble : styles.assistantBubble]}
              >
                <Text style={styles.chatRole}>{message.role === "user" ? "You" : "AI"}</Text>
                <Text style={styles.chatText}>{message.text}</Text>
                {message.citations?.map((citation, index) => (
                  <Text key={`${citation.quote}-${index}`} style={styles.citation}>
                    {formatTimestamp(citation.timestampStart)} {citation.speaker}: "{citation.quote}"
                  </Text>
                ))}
              </View>
            ))}
            <TextInput
              value={props.chatInput}
              onChangeText={props.onChatInput}
              placeholder="Ask what the transcript proves..."
              placeholderTextColor="#64748b"
              style={styles.input}
            />
            <ActionButton label="Ask Transcript" onPress={() => props.onAskQuestion()} primary />
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Transcript</Text>
            <Text style={styles.transcriptText}>{call.transcript}</Text>
          </View>
        </>
      ) : null}

      <ActionButton label="Delete Call" onPress={props.onDelete} danger />
    </View>
  );
}

function MetadataForm(props: {
  metadata: CallMetadata;
  onChange: (metadata: CallMetadata) => void;
}) {
  const update = (key: keyof CallMetadata, value: string) => {
    props.onChange({ ...props.metadata, [key]: value });
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Call details</Text>
      <View style={styles.twoColumn}>
        <Field label="Customer" value={props.metadata.customerName ?? ""} onChangeText={(value) => update("customerName", value)} />
        <Field label="Rep" value={props.metadata.repName ?? ""} onChangeText={(value) => update("repName", value)} />
        <Field label="Phone/job ID" value={props.metadata.phoneOrJobId ?? ""} onChangeText={(value) => update("phoneOrJobId", value)} />
        <Field label="Call date" value={props.metadata.callDate ?? ""} onChangeText={(value) => update("callDate", value)} />
        <Field label="Move date" value={props.metadata.moveDate ?? ""} onChangeText={(value) => update("moveDate", value)} />
        <Field label="Rate plan" value={props.metadata.expectedRatePlan ?? ""} onChangeText={(value) => update("expectedRatePlan", value)} />
      </View>
      <Field
        label="Consent note"
        value={props.metadata.consentNote ?? ""}
        onChangeText={(value) => update("consentNote", value)}
        placeholder="Example: Customer was notified this call may be recorded."
      />
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#64748b"
        style={styles.input}
      />
    </View>
  );
}

function ScorecardCard({ item }: { item: CyaEvaluation["scorecard"][number] }) {
  return (
    <View style={styles.scorecardCard}>
      <View style={styles.callRowTop}>
        <Text style={styles.scorecardTitle}>{item.label}</Text>
        <Text style={[styles.riskText, item.risk === "high" && styles.riskHigh]}>
          {item.status} / {item.risk}
        </Text>
      </View>
      <Text style={styles.panelCopy}>{item.whyItMatters}</Text>
      {item.evidence.length > 0 ? (
        item.evidence.map((evidence, index) => (
          <Text key={`${item.id}-${index}`} style={styles.evidenceText}>
            {formatTimestamp(evidence.timestampStart)} {evidence.speaker}: "{evidence.quote}"
          </Text>
        ))
      ) : (
        <Text style={styles.missingText}>{item.recommendedFollowUp || "Evidence not found."}</Text>
      )}
    </View>
  );
}

function AudioPlayback({ uri }: { uri: string }) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Audio</Text>
      <View style={styles.actionGrid}>
        <ActionButton label={status.playing ? "Pause" : "Play"} onPress={() => (status.playing ? player.pause() : player.play())} />
        <ActionButton label="Restart" onPress={() => player.seekTo(0).then(() => player.play())} />
      </View>
      <Text style={styles.panelCopy}>
        {Math.round(status.currentTime)}s / {Math.round(status.duration || 0)}s
      </Text>
    </View>
  );
}

function SummaryBlock({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      <Text style={styles.panelCopy}>{text}</Text>
    </View>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: "good" | "warn" | "bad" }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, tone === "good" && styles.good, tone === "warn" && styles.warn, tone === "bad" && styles.bad]}>
        {value}
      </Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function StatusPill({ status }: { status: CallRecord["status"] }) {
  const style =
    status === "protected"
      ? styles.pillGood
      : status === "high_risk" || status === "failed"
        ? styles.pillBad
        : styles.pillWarn;
  return (
    <View style={[styles.statusPill, style]}>
      <Text style={styles.statusText}>{status.replace(/_/g, " ")}</Text>
    </View>
  );
}

function ActionButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={[
        styles.button,
        props.primary && styles.primaryButton,
        props.danger && styles.dangerButton,
        props.disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.buttonText, props.primary && styles.primaryButtonText]}>{props.label}</Text>
    </Pressable>
  );
}

function buildCall(params: {
  sourceType: CallSourceType;
  status: CallRecord["status"];
  metadata: CallMetadata;
  audioUri?: string;
  audioName?: string;
  transcript?: string;
}): CallRecord {
  const now = new Date().toISOString();
  return {
    id: makeId(),
    createdAt: now,
    updatedAt: now,
    sourceType: params.sourceType,
    status: params.status,
    metadata: params.metadata,
    audioUri: params.audioUri,
    audioName: params.audioName,
    transcript: params.transcript,
    segments: [],
  };
}

function guessMimeType(fileName: string) {
  if (fileName.match(/\.m4a$/i)) return "audio/m4a";
  if (fileName.match(/\.mp3$/i)) return "audio/mpeg";
  if (fileName.match(/\.wav$/i)) return "audio/wav";
  if (fileName.match(/\.webm$/i)) return "audio/webm";
  if (fileName.match(/\.(txt|md)$/i)) return "text/plain";
  if (fileName.match(/\.json$/i)) return "application/json";
  return "application/octet-stream";
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#020617",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  eyebrow: {
    color: "#38bdf8",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "700",
  },
  title: {
    color: "#f8fafc",
    fontSize: 31,
    fontWeight: "800",
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    backgroundColor: "#172554",
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ef4444",
  },
  liveText: {
    color: "#bfdbfe",
    fontWeight: "700",
    fontSize: 12,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 10,
  },
  metric: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: "#0f172a",
    borderColor: "#1e293b",
    borderWidth: 1,
    padding: 12,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: "800",
  },
  metricLabel: {
    color: "#94a3b8",
    fontSize: 12,
    marginTop: 2,
  },
  good: {
    color: "#22c55e",
  },
  warn: {
    color: "#f59e0b",
  },
  bad: {
    color: "#ef4444",
  },
  panel: {
    borderRadius: 8,
    backgroundColor: "#0f172a",
    borderColor: "#1e293b",
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  panelTitle: {
    color: "#e2e8f0",
    fontSize: 16,
    fontWeight: "800",
  },
  panelCopy: {
    color: "#94a3b8",
    fontSize: 13,
    lineHeight: 19,
  },
  field: {
    gap: 6,
  },
  twoColumn: {
    gap: 10,
  },
  fieldLabel: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  input: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
    backgroundColor: "#020617",
    color: "#f8fafc",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  transcriptInput: {
    minHeight: 130,
    textAlignVertical: "top",
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  button: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
    backgroundColor: "#111827",
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryButton: {
    backgroundColor: "#38bdf8",
    borderColor: "#38bdf8",
  },
  dangerButton: {
    borderColor: "#7f1d1d",
    backgroundColor: "#1f1010",
  },
  disabledButton: {
    opacity: 0.55,
  },
  buttonText: {
    color: "#e2e8f0",
    fontWeight: "800",
    fontSize: 13,
  },
  primaryButtonText: {
    color: "#082f49",
  },
  recorderTimer: {
    color: "#fca5a5",
    fontWeight: "700",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  sectionTitle: {
    color: "#f8fafc",
    fontSize: 20,
    fontWeight: "800",
  },
  sectionMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  emptyText: {
    color: "#64748b",
    textAlign: "center",
    paddingVertical: 20,
  },
  callRow: {
    borderRadius: 8,
    backgroundColor: "#0f172a",
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 12,
    gap: 6,
  },
  callRowActive: {
    borderColor: "#38bdf8",
  },
  callRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  callTitle: {
    color: "#f8fafc",
    fontSize: 15,
    fontWeight: "800",
    flex: 1,
  },
  callMeta: {
    color: "#64748b",
    fontSize: 12,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  pillGood: {
    backgroundColor: "#064e3b",
  },
  pillWarn: {
    backgroundColor: "#78350f",
  },
  pillBad: {
    backgroundColor: "#7f1d1d",
  },
  statusText: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  detail: {
    gap: 14,
    marginTop: 8,
  },
  scorePanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 8,
    backgroundColor: "#082f49",
    padding: 16,
  },
  scoreValue: {
    color: "#7dd3fc",
    fontSize: 42,
    fontWeight: "900",
  },
  scoreTextBlock: {
    flex: 1,
  },
  scoreLabel: {
    color: "#f8fafc",
    fontSize: 16,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  scorecardCard: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#1e293b",
    backgroundColor: "#020617",
    padding: 12,
    gap: 8,
  },
  scorecardTitle: {
    color: "#e2e8f0",
    fontSize: 14,
    fontWeight: "800",
    flex: 1,
  },
  riskText: {
    color: "#fbbf24",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  riskHigh: {
    color: "#f87171",
  },
  evidenceText: {
    color: "#bfdbfe",
    fontSize: 12,
    lineHeight: 18,
  },
  missingText: {
    color: "#fca5a5",
    fontSize: 12,
    lineHeight: 18,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    backgroundColor: "#172554",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipText: {
    color: "#bfdbfe",
    fontSize: 12,
    fontWeight: "700",
  },
  chatBubble: {
    borderRadius: 8,
    padding: 12,
    gap: 6,
  },
  userBubble: {
    backgroundColor: "#164e63",
  },
  assistantBubble: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
  },
  chatRole: {
    color: "#93c5fd",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  chatText: {
    color: "#e5e7eb",
    fontSize: 13,
    lineHeight: 19,
  },
  citation: {
    color: "#a7f3d0",
    fontSize: 12,
    lineHeight: 18,
  },
  transcriptText: {
    color: "#cbd5e1",
    fontSize: 13,
    lineHeight: 20,
  },
  errorText: {
    color: "#fca5a5",
    fontSize: 12,
  },
  loadingOverlay: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#164e63",
    backgroundColor: "#082f49",
    padding: 14,
    alignItems: "center",
    gap: 8,
  },
  loadingText: {
    color: "#bae6fd",
    fontWeight: "700",
  },
});
