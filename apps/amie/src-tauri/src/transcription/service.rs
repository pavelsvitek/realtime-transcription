use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::audio_device::DeviceSelection;
use crate::config::AppConfig;
use crate::error::AppError;
use crate::ipc::transcript::*;
use crate::llm::service::meeting_skips_auto_summary;
use crate::llm::{emitter_from_app, SummaryService};
use crate::meetings::{now_ms, MeetingStore};
use crate::speakers::{
    speaker_for_segment, start_speaker_watch, AppMute, MeetBridge, SpeakerSink, SpeakerTimeline,
    SpeakerWatch,
};
use crate::state::TranscriptionHandle;
use crate::telemetry::TelemetryService;
use crate::transcription::asr::LoadedEngine;
use crate::transcription::audio_source::AudioSource;
use crate::transcription::backend::AsrBackend;
use crate::transcription::capture;
use crate::transcription::cpal_capture::{CaptureCounters, CaptureOptions};
use crate::transcription::debug_dump::{DebugSession, StreamCaptureStats};
use crate::transcription::flac_convert::convert_wav_to_flac_background;
use crate::transcription::mic_mute::MicMuteGate;
use crate::transcription::session_limit::{
    spawn_session_limit_watchdog, SessionLimitGuard, MAX_MEETING_DURATION,
};
use crate::transcription::transcript_store::TranscriptStore;
use crate::transcription::worker;

// Keep capture callbacks independent from CoreML inference bursts.
const AUDIO_CHANNEL_BOUND: usize = 8_192;

/// One capture + worker pair for a single audio stream.
struct StreamPair {
    worker_handle: JoinHandle<()>,
    _capture: capture::OpenedCapture,
    /// Kept so a replacement capture can feed the same worker (device hot-swap).
    audio_tx: mpsc::SyncSender<Vec<f32>>,
    stream: String,
    counters: CaptureCounters,
    sample_rate: u32,
}

struct RunningState {
    session_id: u64,
    stop_flag: Arc<AtomicBool>,
    source: AudioSource,
    /// Present when `source` is `Mic` or `Both`.
    mic: Option<StreamPair>,
    /// Present when `source` is `SystemAudio` or `Both`.
    system: Option<StreamPair>,
    debug: Option<Arc<DebugSession>>,
    meeting_id: Option<String>,
    speaker_watch: Option<SpeakerWatch>,
    /// Cancels the 2-hour duration cap watchdog when this session ends.
    _limit_guard: Option<SessionLimitGuard>,
}

pub struct TranscriptionService {
    running: Mutex<Option<RunningState>>,
    models: Mutex<Option<LoadedEngine>>,
    session_counter: AtomicU64,
    segment_counter: Arc<AtomicU64>,
    transcript: TranscriptStore,
    last_export: Mutex<Option<TranscriptExport>>,
    meetings: Option<MeetingStore>,
    summaries: Option<SummaryService>,
    meet_bridge: MeetBridge,
    /// Devices the user picked. Applied at start and on hot-swap.
    devices: Mutex<DeviceSelection>,
    max_meeting_duration: Duration,
}

impl TranscriptionService {
    pub fn new() -> Self {
        Self {
            running: Mutex::new(None),
            models: Mutex::new(None),
            session_counter: AtomicU64::new(0),
            segment_counter: Arc::new(AtomicU64::new(0)),
            transcript: TranscriptStore::new(),
            last_export: Mutex::new(None),
            meetings: None,
            summaries: None,
            meet_bridge: MeetBridge::new(),
            devices: Mutex::new(DeviceSelection::default()),
            max_meeting_duration: MAX_MEETING_DURATION,
        }
    }

    pub fn with_store(store: MeetingStore) -> Self {
        Self {
            meetings: Some(store),
            ..Self::new()
        }
    }

    pub fn with_summaries(mut self, summaries: SummaryService) -> Self {
        self.summaries = Some(summaries);
        self
    }

    pub fn with_meet_bridge(mut self, meet_bridge: MeetBridge) -> Self {
        self.meet_bridge = meet_bridge;
        self
    }

    pub fn with_max_meeting_duration(mut self, max_meeting_duration: Duration) -> Self {
        self.max_meeting_duration = max_meeting_duration;
        self
    }

    fn skips_automatic_summary(&self, id: &str) -> bool {
        let Some(store) = &self.meetings else {
            return false;
        };
        match store.get_record(id) {
            Ok(record) => record.meeting.finished_at.is_some_and(|finished_at| {
                meeting_skips_auto_summary(record.meeting.started_at, finished_at)
            }),
            Err(e) => {
                tracing::error!(
                    error = %e,
                    meeting_id = id,
                    "Failed to read meeting duration; starting summary"
                );
                false
            }
        }
    }

    pub fn snapshot(&self) -> TranscriptionSnapshot {
        let running = self.running.lock().unwrap();
        let models = self.models.lock().unwrap();
        match running.as_ref() {
            Some(state) => TranscriptionSnapshot {
                active: true,
                loading: None,
                model: models.as_ref().map(|engine| engine.model_name.clone()),
                error: None,
                source: Some(state.source.as_str().to_string()),
                backend: models
                    .as_ref()
                    .map(|engine| engine.backend.as_str().to_string()),
                meeting_id: state.meeting_id.clone(),
            },
            None => TranscriptionSnapshot {
                active: false,
                loading: None,
                model: None,
                error: None,
                source: None,
                backend: None,
                meeting_id: None,
            },
        }
    }

    pub fn start(
        &self,
        app_handle: AppHandle,
        source: AudioSource,
        backend: AsrBackend,
        context: Option<&str>,
    ) -> Result<(), AppError> {
        self.start_internal(Some(app_handle), source, backend, context)
    }

    /// Start without a Tauri app handle (golden tests / headless runs).
    /// Backend comes from `ASR_BACKEND` (`local` default, or `xai`).
    pub fn start_headless(&self, source: AudioSource) -> Result<(), AppError> {
        self.start_internal(None, source, AsrBackend::from_env(), None)
    }

    fn start_internal(
        &self,
        app_handle: Option<AppHandle>,
        source: AudioSource,
        backend: AsrBackend,
        context: Option<&str>,
    ) -> Result<(), AppError> {
        let mut running = self.running.lock().unwrap();
        if running.is_some() {
            return Err(AppError::AlreadyRunning);
        }

        tracing::info!(?source, ?backend, "Starting transcription");
        self.transcript.clear();
        self.segment_counter.store(0, Ordering::Relaxed);
        *self.last_export.lock().unwrap() = None;

        let config = AppConfig::load();

        if let Some(app) = &app_handle {
            let _ = app.emit(
                event_names::STATUS,
                TranscriptionStatus {
                    active: false,
                    loading: Some(true),
                    ..Default::default()
                },
            );
        }

        self.ensure_engine_loaded(backend, &config, app_handle.as_ref())?;

        if let Some(store) = &self.meetings {
            if let Err(e) = store.finish_open_meetings(now_ms()) {
                tracing::warn!(error = %e, "Failed to close leftover live meetings");
            }
        }

        let meeting_id = if let Some(store) = &self.meetings {
            let id = uuid::Uuid::new_v4().to_string();
            store.insert_live_meeting_with_context(&id, now_ms(), "Untitled meeting", context)?;
            Some(id)
        } else {
            None
        };

        let debug_session = DebugSession::try_open(source, &config).map(Arc::new);

        let models_guard = self.models.lock().unwrap();
        let models = models_guard.as_ref().unwrap();
        let model_name = models.model_name.clone();

        let selection = self.devices.lock().unwrap().clone();
        let stop_flag = Arc::new(AtomicBool::new(false));
        let counter = self.segment_counter.clone();
        let transcript = self.transcript.clone();
        let speakers = match source {
            AudioSource::Mic => None,
            AudioSource::SystemAudio | AudioSource::Both => {
                Some(Arc::new(Mutex::new(SpeakerTimeline::new())))
            }
        };
        let speaker_cut = Arc::new(AtomicU64::new(0));
        // Muted in Google Meet (extension) or in Teams (Accessibility).
        let app_mute = AppMute::default();
        let mic_mute = {
            let meet_bridge = self.meet_bridge.clone();
            let app_mute = app_mute.clone();
            MicMuteGate::new(move || meet_bridge.self_muted() || app_mute.is_muted())
        };

        let (mic, system) = match source {
            AudioSource::Both => {
                let mic = spawn_stream_worker(
                    AudioSource::Mic,
                    &selection,
                    models,
                    stop_flag.clone(),
                    counter.clone(),
                    transcript.clone(),
                    app_handle.clone(),
                    debug_session.clone(),
                    self.meetings.clone(),
                    meeting_id.clone(),
                    None,
                    None,
                    Some(mic_mute.clone()),
                )?;
                let system = spawn_stream_worker(
                    AudioSource::SystemAudio,
                    &selection,
                    models,
                    stop_flag.clone(),
                    counter,
                    transcript,
                    app_handle.clone(),
                    debug_session.clone(),
                    self.meetings.clone(),
                    meeting_id.clone(),
                    speakers.clone(),
                    Some(speaker_cut.clone()),
                    None,
                )?;
                (Some(mic), Some(system))
            }
            AudioSource::Mic => {
                let pair = spawn_stream_worker(
                    AudioSource::Mic,
                    &selection,
                    models,
                    stop_flag.clone(),
                    counter,
                    transcript,
                    app_handle.clone(),
                    debug_session.clone(),
                    self.meetings.clone(),
                    meeting_id.clone(),
                    None,
                    None,
                    Some(mic_mute.clone()),
                )?;
                (Some(pair), None)
            }
            AudioSource::SystemAudio => {
                let pair = spawn_stream_worker(
                    AudioSource::SystemAudio,
                    &selection,
                    models,
                    stop_flag.clone(),
                    counter,
                    transcript,
                    app_handle.clone(),
                    debug_session.clone(),
                    self.meetings.clone(),
                    meeting_id.clone(),
                    speakers.clone(),
                    Some(speaker_cut.clone()),
                    None,
                )?;
                (None, Some(pair))
            }
        };

        let speaker_watch = system.as_ref().and_then(|pair| {
            speakers.map(|timeline| {
                let sink = SpeakerSink::new(
                    timeline,
                    pair.counters.captured_counter(),
                    pair.sample_rate,
                    Arc::clone(&speaker_cut),
                );
                self.meet_bridge.attach_session(sink.clone());
                start_speaker_watch(
                    sink,
                    stop_flag.clone(),
                    self.meet_bridge.clone(),
                    app_mute,
                )
            })
        });

        let session_id = self.session_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let max_duration = self.max_meeting_duration;
        let limit_guard = app_handle.as_ref().map(|app| {
            let app = app.clone();
            spawn_session_limit_watchdog(max_duration, move || {
                tracing::info!(
                    session_id,
                    max_duration_secs = max_duration.as_secs(),
                    "Meeting reached hard duration cap; finishing transcription automatically"
                );
                finish_auto_stopped_session(
                    &app,
                    Some(session_id),
                    AutoStopReason::MaxDurationReached,
                );
            })
        });

        *running = Some(RunningState {
            session_id,
            stop_flag,
            source,
            mic,
            system,
            debug: debug_session,
            meeting_id,
            speaker_watch,
            _limit_guard: limit_guard,
        });

        drop(models_guard);

        if let Some(app) = &app_handle {
            let _ = app.emit(
                event_names::STATUS,
                TranscriptionStatus {
                    active: true,
                    model: Some(model_name),
                    ..Default::default()
                },
            );
            crate::audio_device::emit_device_update(app);
        }

        tracing::info!("Transcription started");
        Ok(())
    }

    fn ensure_engine_loaded(
        &self,
        backend: AsrBackend,
        config: &AppConfig,
        app_handle: Option<&AppHandle>,
    ) -> Result<(), AppError> {
        let mut models_guard = self.models.lock().unwrap();
        if let Some(existing) = models_guard.as_ref() {
            if existing.backend == backend {
                return Ok(());
            }
            *models_guard = None;
        }

        if backend == AsrBackend::Local {
            config.validate().map_err(AppError::ModelLoad)?;
        }

        match LoadedEngine::load(config, backend) {
            Ok(loaded) => {
                *models_guard = Some(loaded);
            }
            Err(e) => {
                let msg = format!("{e:#}");
                tracing::error!(error = %msg, "ASR engine loading failed");
                if let Some(app) = app_handle {
                    let _ = app.emit(
                        event_names::STATUS,
                        TranscriptionStatus {
                            active: false,
                            error: Some(msg.clone()),
                            ..Default::default()
                        },
                    );
                }
                return Err(AppError::ModelLoad(msg));
            }
        }

        Ok(())
    }

    /// Records the user's device choice. While a session runs, streams whose
    /// device changed are reopened on the new device without stopping the
    /// session. `None` for a side means "follow the system default".
    pub fn set_devices(
        &self,
        app_handle: Option<&AppHandle>,
        selection: DeviceSelection,
    ) -> Result<(), AppError> {
        *self.devices.lock().unwrap() = selection;
        self.reapply_devices(app_handle)
    }

    /// Reopens running streams whose resolved device differs from the current
    /// selection or system default. Cheap no-op when nothing changed, so it is
    /// also called on every Core Audio default/device-list change.
    pub fn reapply_devices(&self, app_handle: Option<&AppHandle>) -> Result<(), AppError> {
        let selection = self.devices.lock().unwrap().clone();
        let mut running = self.running.lock().unwrap();
        let Some(state) = running.as_mut() else {
            return Ok(());
        };

        let mut first_error = None;
        for (source, pair) in [
            (AudioSource::Mic, state.mic.as_mut()),
            (AudioSource::SystemAudio, state.system.as_mut()),
        ] {
            let Some(pair) = pair else { continue };
            let wanted = match source {
                AudioSource::Mic => crate::audio_device::resolve_input(&selection.input),
                _ => crate::audio_device::resolve_output(&selection.output),
            }
            .and_then(|device| crate::audio_device::device_key(&device));
            if wanted.is_none() || wanted == pair._capture.device_key {
                continue;
            }

            let options = CaptureOptions {
                counters: Some(pair.counters.clone()),
                target_rate: Some(pair.sample_rate),
            };
            match capture::open_capture(source, pair.audio_tx.clone(), &selection, options) {
                Ok(opened) => {
                    tracing::info!(
                        stream = %pair.stream,
                        from = %pair._capture.device_name,
                        to = %opened.device_name,
                        "Switched audio device"
                    );
                    // Replacing drops the old capture, which closes its stream.
                    pair._capture = opened;
                }
                Err(e) => {
                    tracing::error!(stream = %pair.stream, error = %format!("{e:#}"), "Failed to switch audio device");
                    first_error.get_or_insert(AppError::Capture(format!("{e:#}")));
                }
            }
        }
        drop(running);

        if let Some(app) = app_handle {
            crate::audio_device::emit_device_update(app);
        }
        match first_error {
            Some(e) => Err(e),
            None => Ok(()),
        }
    }

    pub fn stop(&self, app_handle: Option<&AppHandle>) -> Result<TranscriptExport, AppError> {
        match self.stop_internal(app_handle, None, None)? {
            Some(export) => Ok(export),
            None => Ok(self.last_export.lock().unwrap().clone().unwrap_or_else(|| {
                self.build_export(AudioSource::Mic, self.transcript.text(), None)
            })),
        }
    }

    /// Stops the currently active session, if any, tagged with an automatic
    /// stop reason. Returns `Ok(None)` when already idle.
    pub fn stop_active(
        &self,
        app_handle: Option<&AppHandle>,
        reason: AutoStopReason,
    ) -> Result<Option<TranscriptExport>, AppError> {
        self.stop_internal(app_handle, None, Some(reason))
    }

    /// Stops the active session only if its `session_id` matches. Prevents a
    /// stale duration watchdog from stopping a newly started meeting.
    pub fn stop_session_if_active(
        &self,
        session_id: u64,
        app_handle: Option<&AppHandle>,
        reason: AutoStopReason,
    ) -> Result<Option<TranscriptExport>, AppError> {
        self.stop_internal(app_handle, Some(session_id), Some(reason))
    }

    fn stop_internal(
        &self,
        app_handle: Option<&AppHandle>,
        expected_session_id: Option<u64>,
        auto_stop_reason: Option<AutoStopReason>,
    ) -> Result<Option<TranscriptExport>, AppError> {
        let mut running = self.running.lock().unwrap();
        if let Some(expected) = expected_session_id {
            if running.as_ref().map(|s| s.session_id) != Some(expected) {
                return Ok(None);
            }
        }
        let Some(state) = running.take() else {
            return Ok(None);
        };

        tracing::info!(?auto_stop_reason, "Stopping transcription");

        // Drop the watchdog guard immediately so a manual or lid-close stop
        // cancels the 2-hour timer without waiting for worker join.
        drop(state._limit_guard);

        state.stop_flag.store(true, Ordering::Relaxed);
        self.meet_bridge.detach_session();
        if let Some(watch) = state.speaker_watch {
            watch.stop();
        }

        // Drop captures first to close audio channels, then join workers.
        // Both captures must be closed before either join so workers can drain and exit.
        let pairs: Vec<StreamPair> = [state.mic, state.system].into_iter().flatten().collect();
        let capture_info: Vec<(String, CaptureCounters)> = pairs
            .iter()
            .map(|pair| (pair.stream.clone(), pair.counters.clone()))
            .collect();
        let handles: Vec<JoinHandle<()>> = pairs
            .into_iter()
            .map(
                |StreamPair {
                     worker_handle,
                     _capture,
                     ..
                 }| {
                    drop(_capture);
                    worker_handle
                },
            )
            .collect();

        for handle in handles {
            if let Err(e) = handle.join() {
                tracing::error!("Worker thread panicked: {e:?}");
            }
        }

        if let (Some(store), Some(id)) = (&self.meetings, state.meeting_id.as_deref()) {
            let committed = self.transcript.text();
            match store.segment_count(id) {
                Ok(0) if !committed.is_empty() => {
                    tracing::warn!(
                        meeting_id = id,
                        chars = committed.len(),
                        "No segments persisted during capture; saving in-memory transcript"
                    );
                    if let Err(e) = store.insert_segment(
                        &format!("{id}:fallback"),
                        id,
                        0,
                        0,
                        &committed,
                        "",
                        "",
                    ) {
                        tracing::error!(
                            error = %e,
                            meeting_id = id,
                            "Failed to persist fallback transcript segment"
                        );
                    }
                }
                Ok(_) => {}
                Err(e) => tracing::error!(
                    error = %e,
                    meeting_id = id,
                    "Failed to count transcript segments"
                ),
            }
            if let Err(e) = store.finish_meeting(id, now_ms()) {
                tracing::error!(error = %e, meeting_id = id, "Failed to mark meeting finished");
            }
        }

        // Summary HTTP lives in a spawned task — do not await it on this stop path.
        // Meetings under 5 minutes wait until the user generates a summary.
        if let (Some(summaries), Some(id)) = (self.summaries.as_ref(), state.meeting_id.clone()) {
            if self.skips_automatic_summary(&id) {
                tracing::info!(
                    meeting_id = %id,
                    "Skipping automatic summary: meeting shorter than 5 minutes"
                );
            } else {
                let emit = match app_handle {
                    Some(app) => emitter_from_app(app.clone()),
                    None => std::sync::Arc::new(|_| {}),
                };
                summaries.start(id, emit);
            }
        }

        if let Some(session) = state.debug.as_ref() {
            for (stream, counters) in capture_info {
                let (captured_samples, dropped_samples, dropped_frames) = counters.stats();
                session.record_capture_stats(
                    &stream,
                    StreamCaptureStats {
                        captured_samples,
                        dropped_samples,
                        dropped_frames,
                    },
                );
            }
        }

        let wav_paths = state
            .debug
            .as_ref()
            .map(|session| session.finalize())
            .unwrap_or_default();

        if !wav_paths.is_empty() {
            convert_wav_to_flac_background(wav_paths);
        }

        let export = self.build_export(
            state.source,
            self.transcript.text(),
            state.meeting_id.clone(),
        );
        *self.last_export.lock().unwrap() = Some(export.clone());

        if let Some(app) = app_handle {
            let _ = app.emit(
                event_names::STATUS,
                TranscriptionStatus {
                    active: false,
                    meeting_id: auto_stop_reason.and_then(|_| export.meeting_id.clone()),
                    auto_stop_reason,
                    ..Default::default()
                },
            );
        }

        tracing::info!(
            words = export.word_count,
            ?auto_stop_reason,
            "Transcription stopped"
        );
        Ok(Some(export))
    }

    pub fn export_to_file(&self, path: &Path) -> Result<TranscriptExport, AppError> {
        let export = self
            .last_export
            .lock()
            .unwrap()
            .clone()
            .filter(|e| !e.text.is_empty())
            .unwrap_or_else(|| self.build_export(AudioSource::Mic, self.transcript.text(), None));

        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| AppError::Capture(format!("Failed to create export dir: {e}")))?;
        }
        fs::write(path, &export.text)
            .map_err(|e| AppError::Capture(format!("Failed to write transcript: {e}")))?;

        tracing::info!(path = %path.display(), words = export.word_count, "Transcript exported");
        Ok(export)
    }

    fn build_export(
        &self,
        source: AudioSource,
        text: String,
        meeting_id: Option<String>,
    ) -> TranscriptExport {
        let (speaker, stream) = match source {
            AudioSource::Both => ("Both".to_string(), "both".to_string()),
            s => {
                let labels = s.labels();
                (labels.speaker.to_string(), labels.stream.to_string())
            }
        };
        let word_count = text.split_whitespace().count();
        TranscriptExport {
            text,
            word_count,
            speaker,
            stream,
            source: source.as_str().to_string(),
            meeting_id,
        }
    }
}

/// Opens a single audio capture, creates an ASR pipeline, and spawns a worker thread.
///
/// `source` must be `Mic` or `SystemAudio` — never `Both`.
fn spawn_stream_worker(
    source: AudioSource,
    selection: &DeviceSelection,
    models: &LoadedEngine,
    stop_flag: Arc<AtomicBool>,
    segment_counter: Arc<AtomicU64>,
    transcript: TranscriptStore,
    app_handle: Option<AppHandle>,
    debug_session: Option<Arc<DebugSession>>,
    meetings: Option<MeetingStore>,
    meeting_id: Option<String>,
    speakers: Option<Arc<Mutex<SpeakerTimeline>>>,
    speaker_cut: Option<Arc<AtomicU64>>,
    mic_mute: Option<MicMuteGate>,
) -> Result<StreamPair, AppError> {
    super::cpal_capture::reset_capture_stats();
    let (audio_tx, audio_rx) = mpsc::sync_channel::<Vec<f32>>(AUDIO_CHANNEL_BOUND);
    let opened =
        capture::open_capture(source, audio_tx.clone(), selection, CaptureOptions::default())
            .map_err(|e| AppError::Capture(format!("{e:#}")))?;
    let stream_name = source.as_str().to_string();
    let counters = opened.counters.clone();
    let sample_rate = opened.sample_rate;
    let observer = debug_session.as_ref().and_then(|session| {
        session.open_stream_observer(
            source.as_str(),
            opened.device_name.clone(),
            opened.sample_rate,
        )
    });
    let pipeline = models
        .create_pipeline(opened.sample_rate, source.as_str())
        .map_err(|e| AppError::Asr(format!("{e:#}")))?;
    let labels = source.labels();

    let worker_handle = std::thread::Builder::new()
        .name(format!("transcription-worker-{}", source.as_str()))
        .spawn(move || {
            let emit = move |mut event: TranscriptEvent| {
                if let Some(timeline) = &speakers {
                    if let Ok(timeline) = timeline.lock() {
                        label_event(&mut event, &timeline);
                    }
                }
                if let TranscriptEvent::Commit(c) = &event {
                    transcript.append_commit(&c.text);
                    if let (Some(store), Some(meeting_id)) = (&meetings, &meeting_id) {
                        // ASR recycles `seg-0` every session; PK is global so scope by meeting.
                        let row_id = format!("{meeting_id}:{}", c.segment_id);
                        if let Err(e) = store.insert_segment(
                            &row_id,
                            meeting_id,
                            c.start_ms as i64,
                            c.end_ms as i64,
                            &c.text,
                            &c.speaker,
                            &c.stream,
                        ) {
                            tracing::error!(
                                error = %e,
                                segment_id = %c.segment_id,
                                "Failed to persist transcript segment"
                            );
                        }
                    }
                }
                if let Some(app) = &app_handle {
                    emit_to_app(app, event);
                }
            };
            worker::run_worker(
                audio_rx,
                pipeline,
                labels,
                emit,
                stop_flag,
                segment_counter,
                observer,
                speaker_cut.map(|flag| worker::SpeakerCuts::new(flag, sample_rate)),
                mic_mute,
            );
        })
        .map_err(|e| AppError::Capture(format!("Failed to spawn worker: {e}")))?;

    Ok(StreamPair {
        worker_handle,
        _capture: opened,
        audio_tx,
        stream: stream_name,
        counters,
        sample_rate,
    })
}

fn label_event(event: &mut TranscriptEvent, timeline: &SpeakerTimeline) {
    match event {
        TranscriptEvent::Commit(commit) => {
            commit.speaker = speaker_for_segment(
                &commit.stream,
                &commit.speaker,
                commit.start_ms,
                commit.end_ms,
                timeline,
            );
        }
        TranscriptEvent::Partial(partial) => {
            partial.speaker = speaker_for_segment(
                &partial.stream,
                &partial.speaker,
                partial.start_ms,
                partial.end_ms,
                timeline,
            );
        }
        TranscriptEvent::Status(_)
        | TranscriptEvent::MicLevel(_)
        | TranscriptEvent::SystemLevel(_)
        | TranscriptEvent::Device(_) => {}
    }
}

fn emit_to_app(app_handle: &AppHandle, event: TranscriptEvent) {
    let result = match &event {
        TranscriptEvent::Partial(payload) => app_handle.emit(event_names::PARTIAL, payload),
        TranscriptEvent::Commit(payload) => app_handle.emit(event_names::COMMIT, payload),
        TranscriptEvent::Status(payload) => app_handle.emit(event_names::STATUS, payload),
        TranscriptEvent::MicLevel(payload) => app_handle.emit(event_names::MIC_LEVEL, payload),
        TranscriptEvent::SystemLevel(payload) => {
            app_handle.emit(event_names::SYSTEM_LEVEL, payload)
        }
        TranscriptEvent::Device(payload) => app_handle.emit(event_names::DEVICE, payload),
    };

    if let Err(e) = result {
        tracing::warn!(error = %e, "Failed to emit event");
    }
}

/// Stops an active transcription session on behalf of an automatic trigger
/// (MacBook lid close or 2-hour hard cap) and records matching telemetry.
pub fn finish_auto_stopped_session(
    app_handle: &AppHandle,
    expected_session_id: Option<u64>,
    reason: AutoStopReason,
) {
    let Some(handle) = app_handle.try_state::<TranscriptionHandle>() else {
        return;
    };
    let result = match expected_session_id {
        Some(session_id) => {
            handle
                .service
                .stop_session_if_active(session_id, Some(app_handle), reason)
        }
        None => handle.service.stop_active(Some(app_handle), reason),
    };
    match result {
        Ok(Some(export)) => {
            if let Some(telemetry) = app_handle.try_state::<TelemetryService>() {
                let duration_sec = telemetry.take_meeting_duration_sec();
                telemetry.track(
                    "meeting_ended",
                    Some(json!({
                        "source": export.source,
                        "word_count": export.word_count,
                        "duration_sec": duration_sec,
                        "reason": reason.as_telemetry_str(),
                    })),
                );
                telemetry.spawn_flush();
            }
        }
        Ok(None) => {}
        Err(error) => {
            tracing::error!(
                ?reason,
                error = %error,
                "Failed to automatically finish transcription"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_store(label: &str) -> (MeetingStore, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "amie-service-test-{label}-{}",
            uuid::Uuid::new_v4()
        ));
        let db = dir.join("meetings.db");
        let store = MeetingStore::open(&db).expect("open temp MeetingStore");
        (store, dir)
    }

    fn install_running_session(
        service: &TranscriptionService,
        session_id: u64,
        meeting_id: Option<String>,
        limit_guard: Option<SessionLimitGuard>,
    ) {
        *service.running.lock().unwrap() = Some(RunningState {
            session_id,
            stop_flag: Arc::new(AtomicBool::new(false)),
            source: AudioSource::Mic,
            mic: None,
            system: None,
            debug: None,
            meeting_id,
            speaker_watch: None,
            _limit_guard: limit_guard,
        });
    }

    #[test]
    fn snapshot_is_inactive_when_idle() {
        let service = TranscriptionService::new();
        let snapshot = service.snapshot();
        assert!(!snapshot.active);
        assert!(snapshot.meeting_id.is_none());
        assert!(snapshot.source.is_none());
        assert!(snapshot.backend.is_none());
    }

    #[test]
    fn stop_active_returns_none_when_idle() {
        let service = TranscriptionService::new();
        let result = service
            .stop_active(None, AutoStopReason::LidClosed)
            .expect("stop_active should succeed when idle");
        assert!(result.is_none());
    }

    #[test]
    fn stop_session_if_active_ignores_stale_session_id() {
        let service = TranscriptionService::new();
        install_running_session(&service, 2, Some("m2".into()), None);

        let stale = service
            .stop_session_if_active(1, None, AutoStopReason::MaxDurationReached)
            .expect("stale stop should succeed");
        assert!(stale.is_none());
        assert!(
            service.snapshot().active,
            "stale watchdog must not stop a newer session"
        );
    }

    #[test]
    fn stop_active_finishes_meeting_and_cancels_limit_watchdog() {
        let (store, dir) = temp_store("auto-stop");
        store
            .insert_live_meeting("m-lid", 1_000, "Untitled meeting")
            .unwrap();
        let service = TranscriptionService::with_store(store.clone());
        service.transcript.append_commit("closing the lid now");

        let fired = Arc::new(AtomicBool::new(false));
        let fired_clone = Arc::clone(&fired);
        let guard = spawn_session_limit_watchdog(Duration::from_millis(80), move || {
            fired_clone.store(true, Ordering::SeqCst);
        });
        install_running_session(&service, 1, Some("m-lid".into()), Some(guard));

        let export = service
            .stop_active(None, AutoStopReason::LidClosed)
            .expect("stop_active should succeed")
            .expect("active session should produce export");

        assert!(!service.snapshot().active);
        assert_eq!(export.meeting_id.as_deref(), Some("m-lid"));
        assert_eq!(export.text, "closing the lid now");

        let record = store.get_record("m-lid").unwrap();
        assert_eq!(record.meeting.status, "finished");
        assert!(record.meeting.finished_at.is_some());
        assert_eq!(record.segments.len(), 1);
        assert_eq!(record.segments[0].text, "closing the lid now");

        std::thread::sleep(Duration::from_millis(140));
        assert!(
            !fired.load(Ordering::SeqCst),
            "stopping active session must cancel its duration watchdog"
        );

        let _ = std::fs::remove_dir_all(dir);
    }
}
