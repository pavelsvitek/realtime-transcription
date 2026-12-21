//! Browser extension speaker-tracking & call-lifecycle bridge (`meet_bridge`).
//! Receives remote speaking names, mic mute state, and call-end signals from
//! Amie for meetings (`apps/chrome-meet-extension`) over loopback WebSocket.

mod auto_stop;
mod clock;
mod protocol;
mod registry;
mod server;

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;

use crate::speakers::identity::app_identity;
use crate::speakers::meeting::running_meeting_app;
use crate::speakers::sink::SpeakerSink;

pub use auto_stop::{
    ExtensionSettings, DISCONNECT_GRACE_MS, EXPLICIT_LEAVE_GRACE_MS,
};
use auto_stop::{
    default_settings_path, load_settings, save_settings, AutoStopAction, AutoStopState,
    PendingAutoStop,
};
use clock::wall_now_ms;
pub use protocol::CallLeaveReason;
use protocol::{CallState, ClientMessage};
use registry::Registry;

/// Events emitted by `MeetBridge` to the Tauri host when automatic stop-on-call-end
/// arms, cancels, or fires after the grace period.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AutoStopEvent {
    CallEnding {
        portal: Option<String>,
        reason: CallLeaveReason,
        stop_in_ms: u64,
    },
    CallEndingCancelled,
    StopNow {
        portal: Option<String>,
        reason: CallLeaveReason,
    },
}

pub type AutoStopHandler = Arc<dyn Fn(AutoStopEvent) + Send + Sync>;

/// Status row for Settings and `get_speaker_tags_status`.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GoogleMeetExtensionStatus {
    pub connected: bool,
    pub browsers: Vec<String>,
    pub in_call_tabs: u32,
    /// Active call portals across in-call tabs (e.g. `"google_meet"`, `"cal_com"`, `"daily"`).
    pub portals: Vec<String>,
    pub extension_version: Option<String>,
    pub health: String,
    /// Remote display names currently speaking.
    pub remote_speaking: Vec<String>,
    /// Local user speaking (extension still sends self ids; not used for remote transcript labels).
    pub self_speaking: Vec<String>,
    /// The local user's mic is muted in the browser call; Amie records silence for it.
    pub self_muted: bool,
}

impl Default for GoogleMeetExtensionStatus {
    fn default() -> Self {
        Self {
            connected: false,
            browsers: Vec::new(),
            in_call_tabs: 0,
            portals: Vec::new(),
            extension_version: None,
            health: "unknown".into(),
            remote_speaking: Vec::new(),
            self_speaking: Vec::new(),
            self_muted: false,
        }
    }
}

struct Inner {
    registry: Registry,
    session: Option<SpeakerSink>,
    listen_port: Option<u16>,
    last_names: BTreeSet<String>,
    auto_stop: AutoStopState,
    auto_stop_handler: Option<AutoStopHandler>,
    settings_path: PathBuf,
    last_active_portal: Option<String>,
}

/// Owns the loopback server, the browser tab registry, auto-stop state, and the session sink.
#[derive(Clone)]
pub struct MeetBridge {
    inner: Arc<Mutex<Inner>>,
    started: Arc<AtomicBool>,
}

static INSTALLED: Mutex<Option<MeetBridge>> = Mutex::new(None);

impl MeetBridge {
    pub fn new() -> Self {
        Self::with_settings_path(default_settings_path())
    }

    pub fn with_settings_path(settings_path: PathBuf) -> Self {
        let settings = load_settings(&settings_path);
        Self {
            inner: Arc::new(Mutex::new(Inner {
                registry: Registry::default(),
                session: None,
                listen_port: None,
                last_names: BTreeSet::new(),
                auto_stop: AutoStopState::new(settings.auto_stop_on_call_end),
                auto_stop_handler: None,
                settings_path,
                last_active_portal: None,
            })),
            started: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Remember this instance so speaker-tag status and settings commands can reach it.
    pub fn install_status_source(&self) {
        *INSTALLED.lock().expect("meet_bridge install") = Some(self.clone());
    }

    /// Register the host callback that handles call-ending notices and auto-stop execution.
    pub fn set_auto_stop_handler(&self, handler: AutoStopHandler) {
        self.inner.lock().expect("meet_bridge").auto_stop_handler = Some(handler);
    }

    pub fn extension_settings(&self) -> ExtensionSettings {
        ExtensionSettings {
            auto_stop_on_call_end: self
                .inner
                .lock()
                .expect("meet_bridge")
                .auto_stop
                .is_enabled(),
        }
    }

    pub fn set_auto_stop_enabled(&self, enabled: bool) -> Result<ExtensionSettings, String> {
        let (path, action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            let action = inner.auto_stop.set_enabled(enabled);
            (
                inner.settings_path.clone(),
                action,
                inner.auto_stop_handler.clone(),
            )
        };
        let settings = ExtensionSettings {
            auto_stop_on_call_end: enabled,
        };
        save_settings(&path, &settings)?;
        self.dispatch_auto_stop_action(action, handler);
        Ok(settings)
    }

    /// User clicked "Keep recording" during the call-end countdown.
    pub fn cancel_auto_stop(&self) {
        let (action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            let action = inner.auto_stop.cancel_for_session();
            (action, inner.auto_stop_handler.clone())
        };
        self.dispatch_auto_stop_action(action, handler);
    }

    /// Periodic stale-heartbeat sweep so an abruptly crashed browser tab still triggers
    /// the disconnect grace timer while recording.
    pub fn check_stale_call(&self) {
        let now = unix_ms();
        let (action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            if inner.session.is_none()
                || !inner.auto_stop.saw_browser_call()
                || inner.auto_stop.has_pending()
                || inner.registry.is_live(now)
            {
                return;
            }
            let portal = inner
                .registry
                .any_active_portal()
                .or_else(|| inner.last_active_portal.clone());
            let action = inner.auto_stop.on_browser_calls_empty(
                portal,
                CallLeaveReason::Closed,
                running_meeting_app().is_some(),
                now,
            );
            (action, inner.auto_stop_handler.clone())
        };
        self.dispatch_auto_stop_action(action, handler);
    }

    /// Bind `127.0.0.1:47821–47825` in Amie Dev and production Amie.
    /// Origin stays any `chrome-extension://*` until a Store id is pinned.
    pub fn start_listening(&self) {
        if !listen_enabled(cfg!(debug_assertions), app_identity().bundle_id.as_deref()) {
            tracing::info!(
                "meet_bridge idle (browser extension speaker-tracking listen disabled)"
            );
            return;
        }
        if self.started.swap(true, Ordering::SeqCst) {
            return;
        }
        let meet_bridge = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(error) = server::listen(meet_bridge).await {
                tracing::error!(%error, "meet_bridge failed to listen");
            }
        });
    }

    pub fn is_live(&self) -> bool {
        let now = unix_ms();
        self.inner
            .lock()
            .expect("meet_bridge")
            .registry
            .is_live(now)
    }

    pub fn is_recording(&self) -> bool {
        self.inner.lock().expect("meet_bridge").session.is_some()
    }

    pub fn snapshot(&self) -> GoogleMeetExtensionStatus {
        let now = unix_ms();
        let snapshot = self
            .inner
            .lock()
            .expect("meet_bridge")
            .registry
            .snapshot(now);
        GoogleMeetExtensionStatus {
            connected: snapshot.connected,
            browsers: snapshot.browsers,
            in_call_tabs: snapshot.in_call_tabs,
            portals: snapshot.portals,
            extension_version: snapshot.extension_version,
            health: snapshot.health,
            remote_speaking: snapshot.remote_speaking,
            self_speaking: snapshot.self_speaking,
            self_muted: snapshot.self_muted,
        }
    }

    /// The local user is muted in their browser call. Read by the mic worker for every
    /// chunk, so it only takes the registry lock.
    pub fn self_muted(&self) -> bool {
        let now = unix_ms();
        self.inner
            .lock()
            .expect("meet_bridge")
            .registry
            .self_muted(now)
    }

    pub fn attach_session(&self, sink: SpeakerSink) {
        let now = unix_ms();
        let (action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            inner.session = Some(sink);
            let has_browser_call =
                inner.registry.is_live(now) || inner.registry.joined_tab_count() > 0;
            if has_browser_call {
                inner.last_active_portal = inner.registry.any_active_portal();
            }
            let action = inner.auto_stop.on_session_started(has_browser_call);
            (action, inner.auto_stop_handler.clone())
        };
        self.dispatch_auto_stop_action(action, handler);
    }

    pub fn detach_session(&self) {
        let (action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            inner.session = None;
            inner.last_names.clear();
            let action = inner.auto_stop.on_session_stopped();
            (action, inner.auto_stop_handler.clone())
        };
        self.dispatch_auto_stop_action(action, handler);
    }

    pub(crate) fn set_listen_port(&self, port: u16) {
        self.inner.lock().expect("meet_bridge").listen_port = Some(port);
    }

    pub(crate) fn on_hello(
        &self,
        browser: &str,
        extension_version: &str,
        instance_id: &str,
    ) -> u64 {
        let _ = instance_id;
        self.inner
            .lock()
            .expect("meet_bridge")
            .registry
            .connect(browser, extension_version)
    }

    pub(crate) fn on_disconnect(&self, id: u64) {
        let now = unix_ms();
        let (action, handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            let had_joined = inner.registry.joined_tab_count() > 0;
            let portal = inner
                .registry
                .connection_portal(id)
                .or_else(|| inner.last_active_portal.clone());
            inner.registry.disconnect(id);
            let action = if had_joined && inner.registry.joined_tab_count() == 0 {
                inner.auto_stop.on_browser_calls_empty(
                    portal,
                    CallLeaveReason::Closed,
                    running_meeting_app().is_some(),
                    now,
                )
            } else {
                AutoStopAction::None
            };
            (action, inner.auto_stop_handler.clone())
        };
        self.dispatch_auto_stop_action(action, handler);
    }

    pub(crate) fn on_message(&self, id: u64, message: ClientMessage) {
        let (pending_sink, auto_stop_action, auto_stop_handler) = {
            let mut inner = self.inner.lock().expect("meet_bridge");
            let now = unix_ms();

            let leave_info = match &message {
                ClientMessage::Call {
                    tab,
                    state: CallState::Left,
                    portal,
                    reason,
                    ..
                } => Some((
                    portal
                        .clone()
                        .or_else(|| inner.registry.tab_portal(id, tab))
                        .or_else(|| inner.last_active_portal.clone()),
                    reason.unwrap_or(CallLeaveReason::Left),
                )),
                _ => None,
            };
            let is_active_call_signal = matches!(
                message,
                ClientMessage::Call {
                    state: CallState::Joined,
                    ..
                } | ClientMessage::Roster { .. }
                    | ClientMessage::Speakers { .. }
                    | ClientMessage::Heartbeat { .. }
                    | ClientMessage::Mic { .. }
            );
            let joined_before = inner.registry.joined_tab_count();

            let _changed = inner.registry.apply(id, message, now);
            let joined_after = inner.registry.joined_tab_count();

            let auto_stop_action = if let Some((portal, reason)) = leave_info {
                if joined_before > 0 && joined_after == 0 {
                    inner.auto_stop.on_browser_calls_empty(
                        portal,
                        reason,
                        running_meeting_app().is_some(),
                        now,
                    )
                } else {
                    AutoStopAction::None
                }
            } else if is_active_call_signal && joined_after > 0 {
                if let Some(portal) = inner.registry.any_active_portal() {
                    inner.last_active_portal = Some(portal);
                }
                inner.auto_stop.on_browser_call_active()
            } else {
                AutoStopAction::None
            };
            let auto_stop_handler = inner.auto_stop_handler.clone();

            let pending_sink = if inner.registry.is_live(now) {
                if let Some(sink) = inner.session.clone() {
                    let (names, observed_at) = inner.registry.selected_remote_names(now);
                    if names != inner.last_names {
                        tracing::info!(?names, "meet_bridge speakers (browser extension)");
                        inner.last_names = names.clone();
                    }
                    Some((sink, names, observed_at))
                } else {
                    None
                }
            } else {
                None
            };

            (pending_sink, auto_stop_action, auto_stop_handler)
        };

        self.dispatch_auto_stop_action(auto_stop_action, auto_stop_handler);

        if let Some((sink, names, observed_at)) = pending_sink {
            let observed = if observed_at > 0.0 {
                observed_at
            } else {
                wall_now_ms()
            };
            let at_ms =
                clock::wall_to_sample_ms(sink.sample_clock_now_ms(), wall_now_ms(), observed);
            sink.record(names, at_ms);
        }
    }

    fn dispatch_auto_stop_action(
        &self,
        action: AutoStopAction,
        handler: Option<AutoStopHandler>,
    ) {
        match action {
            AutoStopAction::None => {}
            AutoStopAction::Cancel => {
                if let Some(handler) = handler {
                    handler(AutoStopEvent::CallEndingCancelled);
                }
            }
            AutoStopAction::Arm(pending) => {
                tracing::info!(
                    portal = ?pending.portal,
                    reason = pending.reason.as_str(),
                    stop_in_ms = pending.stop_in_ms,
                    "meet_bridge armed auto-stop after browser call ended"
                );
                if let Some(handler) = handler {
                    handler(AutoStopEvent::CallEnding {
                        portal: pending.portal.clone(),
                        reason: pending.reason,
                        stop_in_ms: pending.stop_in_ms,
                    });
                }
                self.spawn_auto_stop_timer(pending);
            }
        }
    }

    fn spawn_auto_stop_timer(&self, pending: PendingAutoStop) {
        let bridge = self.clone();
        let generation = pending.generation;
        let delay = Duration::from_millis(pending.stop_in_ms);
        let fut = async move {
            tokio::time::sleep(delay).await;
            let (due, handler) = {
                let mut inner = bridge.inner.lock().expect("meet_bridge");
                let due = inner.auto_stop.confirm_due(generation);
                (due, inner.auto_stop_handler.clone())
            };
            if let Some(due) = due {
                tracing::info!(
                    portal = ?due.portal,
                    reason = due.reason.as_str(),
                    "meet_bridge auto-stop grace elapsed; stopping recording"
                );
                if let Some(handler) = handler {
                    handler(AutoStopEvent::StopNow {
                        portal: due.portal,
                        reason: due.reason,
                    });
                }
            }
        };
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            handle.spawn(fut);
        } else {
            tauri::async_runtime::spawn(fut);
        }
    }
}

impl Default for MeetBridge {
    fn default() -> Self {
        Self::new()
    }
}

pub fn installed_bridge() -> Option<MeetBridge> {
    INSTALLED.lock().expect("meet_bridge status").clone()
}

pub fn installed_status() -> GoogleMeetExtensionStatus {
    installed_bridge()
        .map(|meet_bridge| meet_bridge.snapshot())
        .unwrap_or_default()
}

/// Listen in Amie Dev (`com.pavel.amie.dev`) and production Amie (`com.pavel.amie`).
/// Not gated on `debug_assertions`. A Chrome Web Store id pin can tighten this later.
pub fn listen_enabled(_debug_assertions: bool, _bundle_id: Option<&str>) -> bool {
    true
}

fn unix_ms() -> u64 {
    wall_now_ms().max(0.0) as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64;
    use std::time::Duration;

    use futures_util::{SinkExt, StreamExt};
    use tokio::net::TcpListener;
    use tokio_tungstenite::connect_async;
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    use tokio_tungstenite::tungstenite::http::HeaderValue;
    use tokio_tungstenite::tungstenite::Message;

    use crate::speakers::timeline::SpeakerTimeline;

    fn temp_settings_path(label: &str) -> PathBuf {
        std::env::temp_dir()
            .join(format!("amie-meet-bridge-test-{label}-{}", uuid::Uuid::new_v4()))
            .join("extension_settings.json")
    }

    #[test]
    fn listen_gate_is_on_for_dev_and_release() {
        assert!(listen_enabled(true, Some("com.pavel.amie.dev")));
        assert!(listen_enabled(true, Some("com.pavel.amie")));
        assert!(listen_enabled(false, Some("com.pavel.amie.dev")));
        assert!(listen_enabled(false, Some("com.pavel.amie")));
        assert!(listen_enabled(false, None));
    }

    #[cfg(not(debug_assertions))]
    #[test]
    fn release_profile_listens_for_production_bundle() {
        assert!(listen_enabled(false, Some("com.pavel.amie")));
        assert!(cfg!(not(debug_assertions)));
    }

    #[tokio::test]
    async fn extension_origin_handshakes_and_a_page_origin_is_rejected() {
        let meet_bridge = MeetBridge::with_settings_path(temp_settings_path("handshake"));
        let timeline = Arc::new(Mutex::new(SpeakerTimeline::new()));
        let captured = Arc::new(AtomicU64::new(48_000));
        let speaker_cut = Arc::new(AtomicU64::new(0));
        meet_bridge.attach_session(SpeakerSink::new(
            timeline.clone(),
            captured,
            48_000,
            speaker_cut.clone(),
        ));

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = meet_bridge.clone();
        let task = tokio::spawn(async move {
            server::serve(listener, server).await;
        });

        let rejected = connect_async(request(port, "https://meet.google.com")).await;
        assert!(rejected.is_err(), "a page origin must not open meet_bridge");

        let (mut socket, _) = connect_async(request(port, "chrome-extension://abcdef"))
            .await
            .expect("extension origin");
        socket
            .send(Message::text(
                r#"{"type":"hello","protocol":1,"extension_version":"0.1.0","browser":"brave","instance_id":"b1f"}"#,
            ))
            .await
            .unwrap();
        let welcome = next_text(&mut socket).await;
        let welcome: serde_json::Value = serde_json::from_str(&welcome).unwrap();
        assert_eq!(welcome["type"], "welcome");
        assert_eq!(welcome["protocol"], 1);
        assert_eq!(welcome["recording"], true);
        assert_eq!(welcome["app_version"], protocol::app_version());

        let now = unix_ms() as f64;
        for frame in [
            format!(
                r#"{{"type":"call","tab":"b1f:1","state":"joined","portal":"cal_com","meeting_code":"scfiKTzPAQHXBWQKq4nqTi","observed_at":{now}}}"#
            ),
            r#"{"type":"roster","tab":"b1f:1","participants":[{"id":"spaces/a/devices/1","name":"Ada Lovelace","self":false},{"id":"spaces/a/devices/2","name":"Pavel Svitek","self":true}]}"#.to_string(),
            format!(
                r#"{{"type":"heartbeat","tab":"b1f:1","seq":1,"observed_at":{now},"speaking":["spaces/a/devices/1","spaces/a/devices/2"],"visibility":"visible","health":{{"meters":2,"last_meter_change_ms_ago":80,"selectors":"default"}}}}"#
            ),
        ] {
            socket.send(Message::text(frame)).await.unwrap();
        }
        tokio::time::sleep(Duration::from_millis(50)).await;

        assert!(meet_bridge.is_live());
        let status = meet_bridge.snapshot();
        assert!(status.connected);
        assert_eq!(status.browsers, vec!["brave".to_string()]);
        assert_eq!(status.in_call_tabs, 1);
        assert_eq!(status.portals, vec!["cal_com".to_string()]);
        assert_eq!(status.health, "ok");
        assert_eq!(status.remote_speaking, vec!["Ada Lovelace".to_string()]);
        assert_eq!(status.self_speaking, vec!["Pavel Svitek".to_string()]);
        let label = timeline.lock().unwrap().resolve(0, 10_000);
        assert_eq!(label.as_deref(), Some("Ada Lovelace"));
        assert_eq!(speaker_cut.load(Ordering::Relaxed), 1);

        task.abort();
    }

    #[tokio::test]
    async fn call_ended_emits_ending_and_cancel_on_rejoin() {
        let meet_bridge = MeetBridge::with_settings_path(temp_settings_path("auto-stop"));
        let events = Arc::new(Mutex::new(Vec::<AutoStopEvent>::new()));
        let captured_events = events.clone();
        meet_bridge.set_auto_stop_handler(Arc::new(move |event| {
            captured_events.lock().unwrap().push(event);
        }));

        let timeline = Arc::new(Mutex::new(SpeakerTimeline::new()));
        let captured = Arc::new(AtomicU64::new(48_000));
        let speaker_cut = Arc::new(AtomicU64::new(0));
        meet_bridge.attach_session(SpeakerSink::new(
            timeline,
            captured,
            48_000,
            speaker_cut,
        ));

        let conn = meet_bridge.on_hello("brave", "0.1.0", "b1f");
        let now = unix_ms() as f64;
        meet_bridge.on_message(
            conn,
            ClientMessage::Call {
                tab: "b1f:1:4".into(),
                state: CallState::Joined,
                meeting_code: Some("scfiKTzPAQHXBWQKq4nqTi".into()),
                portal: Some("cal_com".into()),
                reason: None,
                observed_at: now,
            },
        );
        meet_bridge.on_message(
            conn,
            ClientMessage::Call {
                tab: "b1f:1:4".into(),
                state: CallState::Left,
                meeting_code: Some("scfiKTzPAQHXBWQKq4nqTi".into()),
                portal: Some("cal_com".into()),
                reason: Some(CallLeaveReason::Ended),
                observed_at: now + 100.0,
            },
        );

        assert_eq!(
            events.lock().unwrap().as_slice(),
            &[AutoStopEvent::CallEnding {
                portal: Some("cal_com".into()),
                reason: CallLeaveReason::Ended,
                stop_in_ms: EXPLICIT_LEAVE_GRACE_MS,
            }]
        );

        // Rejoining before the 3s grace expires cancels auto-stop.
        meet_bridge.on_message(
            conn,
            ClientMessage::Call {
                tab: "b1f:1:4".into(),
                state: CallState::Joined,
                meeting_code: Some("scfiKTzPAQHXBWQKq4nqTi".into()),
                portal: Some("cal_com".into()),
                reason: None,
                observed_at: now + 500.0,
            },
        );

        assert_eq!(
            events.lock().unwrap().as_slice(),
            &[
                AutoStopEvent::CallEnding {
                    portal: Some("cal_com".into()),
                    reason: CallLeaveReason::Ended,
                    stop_in_ms: EXPLICIT_LEAVE_GRACE_MS,
                },
                AutoStopEvent::CallEndingCancelled,
            ]
        );
    }

    fn request(port: u16, origin: &str) -> tokio_tungstenite::tungstenite::http::Request<()> {
        let mut request = format!("ws://127.0.0.1:{port}/")
            .into_client_request()
            .unwrap();
        request
            .headers_mut()
            .insert("Origin", HeaderValue::from_str(origin).unwrap());
        request
    }

    async fn next_text(
        socket: &mut tokio_tungstenite::WebSocketStream<
            tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
        >,
    ) -> String {
        let frame = tokio::time::timeout(Duration::from_secs(2), socket.next())
            .await
            .expect("welcome timeout")
            .expect("socket closed")
            .expect("frame");
        match frame {
            Message::Text(text) => text.to_string(),
            other => panic!("expected text, got {other:?}"),
        }
    }
}
