/** Tauri 2 event names — slashes allowed, dots are not. */
export const EVENT_TRANSCRIPT_PARTIAL = "transcript/partial";
export const EVENT_TRANSCRIPT_COMMIT = "transcript/commit";
export const EVENT_TRANSCRIPTION_STATUS = "transcription/status";
export const EVENT_TRANSCRIPTION_MIC_LEVEL = "transcription/mic_level";
export const EVENT_TRANSCRIPTION_SYSTEM_LEVEL = "transcription/system_level";
export const EVENT_TRANSCRIPTION_DEVICE = "transcription/device";
/** The device list or a system default changed. */
export const EVENT_TRANSCRIPTION_DEVICES_CHANGED = "transcription/devices_changed";
export const EVENT_TRANSCRIPTION_CALL_ENDING = "transcription/call_ending";
export const EVENT_TRANSCRIPTION_AUTO_STOPPED = "transcription/auto_stopped";
export const EVENT_SUMMARY_DELTA = "summary/delta";
export const EVENT_SUMMARY_STATUS = "summary/status";
/** Native Amie menu → Check for Updates… */
export const EVENT_CHECK_FOR_UPDATES = "menu/check-for-updates";
export const EVENT_SPEECH_MODEL_DOWNLOAD_PROGRESS = "speech-model/download-progress";
