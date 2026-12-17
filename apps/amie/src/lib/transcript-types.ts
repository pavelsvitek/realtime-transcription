export type AudioSource = "mic" | "system" | "both";

export type AsrBackend = "local" | "xai";

export type AsrLanguage =
  | "auto"
  | "bg"
  | "cs"
  | "da"
  | "de"
  | "el"
  | "en"
  | "es"
  | "et"
  | "fi"
  | "fr"
  | "hr"
  | "hu"
  | "it"
  | "lt"
  | "lv"
  | "mt"
  | "nl"
  | "pl"
  | "pt"
  | "ro"
  | "ru"
  | "sk"
  | "sl"
  | "sv"
  | "uk";

export type AsrSettings = {
  backendOptions: string[];
  language: AsrLanguage;
  languageFromEnv: boolean;
  xaiApiKeySet: boolean;
  xaiApiKeySaved: boolean;
  xaiApiKeyFromEnv: boolean;
};

export type SummaryProvider = "xai" | "openai" | "gemini";

export type SummarySettings = {
  provider: SummaryProvider;
  providerFromEnv: boolean;
  openaiApiKeySet: boolean;
  openaiApiKeySaved: boolean;
  openaiApiKeyFromEnv: boolean;
  geminiApiKeySet: boolean;
  geminiApiKeySaved: boolean;
  geminiApiKeyFromEnv: boolean;
};

export type TranscriptSegment = {
  id: string;
  speaker: string;
  stream: "mic" | "system";
  text: string;
  isPartial: boolean;
  startMs: number;
  endMs: number;
};

export type TranscriptPayload = {
  speaker: string;
  stream: string;
  text: string;
  startMs: number;
  endMs: number;
  segmentId: string;
};

export type AutoStopReason = "lidClosed" | "maxDurationReached";

export type TranscriptionStatusPayload = {
  active: boolean;
  loading?: boolean;
  model?: string;
  error?: string;
  meetingId?: string;
  autoStopReason?: AutoStopReason;
};

export type TranscriptionSnapshot = TranscriptionStatusPayload & {
  source?: AudioSource;
  backend?: AsrBackend;
  meetingId?: string;
};

export type MicLevelPayload = {
  rms: number;
  /** Muted in the meeting app; Amie is recording silence for the mic. */
  muted: boolean;
};

export type DeviceKind =
  | "builtInMic"
  | "wiredHeadset"
  | "bluetoothEarbuds"
  | "bluetoothHeadphones"
  | "bluetoothGeneric"
  | "usbHeadset"
  | "unknown";

export type AudioDeviceInfo = {
  name: string;
  kind: DeviceKind;
  transport: string;
};

export type AudioDeviceEntry = {
  id: string;
  name: string;
};

export type AudioDeviceList = {
  inputs: AudioDeviceEntry[];
  outputs: AudioDeviceEntry[];
  defaultInputId: string | null;
  defaultOutputId: string | null;
};

/** `null` follows the system default. */
export type AudioDeviceChoice = {
  input: string | null;
  output: string | null;
};

export type AudioDevicePayload = {
  device: AudioDeviceInfo;
};

export type MeetingApp = "zoom" | "teams" | "slack";

/**
 * `identity`: signed with a certificate, so the Accessibility grant survives
 * rebuilds. `adHoc`/`unsigned`: macOS treats every build as a new app.
 */
export type SignatureKind = "identity" | "adHoc" | "unsigned" | "unknown";

/** Google Meet Chrome extension speaker-tracking (`meet_bridge`), not Zoom/Teams. */
export type GoogleMeetExtensionStatus = {
  connected: boolean;
  browsers: string[];
  inCallTabs: number;
  extensionVersion: string | null;
  health: string;
  /** Remote Meet names currently speaking. */
  remoteSpeaking: string[];
  /** Local user speaking (DEV visibility; not stamped as remote transcript labels). */
  selfSpeaking: string[];
  /** Mic muted in Meet; Amie records silence for it. */
  selfMuted: boolean;
};

export type SpeakerTagsStatus = {
  trusted: boolean;
  meetingApp: MeetingApp | null;
  buildLabel: string;
  bundlePath: string | null;
  bundleId: string | null;
  signature: SignatureKind;
  signer: string | null;
  /** Designated requirement for this binary (TCC identity), when known. */
  codeRequirement: string | null;
  googleMeetExtension: GoogleMeetExtensionStatus;
};
