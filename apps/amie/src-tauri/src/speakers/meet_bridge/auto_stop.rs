//! Automatic stop-recording state machine driven by browser call-end signals.
//!
//! Pure state transitions with persisted `auto_stop_on_call_end` preference (default `true`).
//! Keeps Tauri `AppHandle` out of domain logic so every edge case is unit-tested directly.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::protocol::CallLeaveReason;

/// Short tail-drain window after an explicit hang-up (`Leave` click or post-call screen)
/// so the final spoken utterance commits before stopping capture.
pub const EXPLICIT_LEAVE_GRACE_MS: u64 = 3_000;

/// Longer rejoin window after an ambiguous tab close, navigation, reload, or abrupt disconnect
/// so `Cmd+R` tab refreshes and Chrome MV3 service-worker restarts do not cut recordings short.
pub const DISCONNECT_GRACE_MS: u64 = 10_000;

const SETTINGS_FILE: &str = "extension_settings.json";
const APP_SUPPORT_SUBDIR: &str = "com.pavel.amie";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionSettings {
    #[serde(default = "default_true")]
    pub auto_stop_on_call_end: bool,
}

fn default_true() -> bool {
    true
}

impl Default for ExtensionSettings {
    fn default() -> Self {
        Self {
            auto_stop_on_call_end: true,
        }
    }
}

pub fn default_settings_path() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(home)
        .join("Library/Application Support")
        .join(APP_SUPPORT_SUBDIR)
        .join(SETTINGS_FILE)
}

pub fn load_settings(path: &Path) -> ExtensionSettings {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<ExtensionSettings>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_settings(path: &Path, settings: &ExtensionSettings) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create settings directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize extension settings: {e}"))?;
    std::fs::write(path, json).map_err(|e| format!("Failed to write extension settings: {e}"))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingAutoStop {
    pub generation: u64,
    pub portal: Option<String>,
    pub reason: CallLeaveReason,
    pub stop_in_ms: u64,
    pub deadline_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AutoStopAction {
    None,
    Arm(PendingAutoStop),
    Cancel,
}

#[derive(Debug, Clone)]
pub struct AutoStopState {
    enabled: bool,
    session_active: bool,
    saw_browser_call: bool,
    session_cancelled: bool,
    next_generation: u64,
    pending: Option<PendingAutoStop>,
}

impl AutoStopState {
    pub fn new(enabled: bool) -> Self {
        Self {
            enabled,
            session_active: false,
            saw_browser_call: false,
            session_cancelled: false,
            next_generation: 0,
            pending: None,
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn set_enabled(&mut self, enabled: bool) -> AutoStopAction {
        self.enabled = enabled;
        if !enabled && self.pending.take().is_some() {
            self.next_generation = self.next_generation.saturating_add(1);
            return AutoStopAction::Cancel;
        }
        AutoStopAction::None
    }

    pub fn saw_browser_call(&self) -> bool {
        self.saw_browser_call
    }

    pub fn has_pending(&self) -> bool {
        self.pending.is_some()
    }

    pub fn on_session_started(&mut self, has_active_browser_call: bool) -> AutoStopAction {
        let had_pending = self.pending.take().is_some();
        self.next_generation = self.next_generation.saturating_add(1);
        self.session_active = true;
        self.saw_browser_call = has_active_browser_call;
        self.session_cancelled = false;
        if had_pending {
            AutoStopAction::Cancel
        } else {
            AutoStopAction::None
        }
    }

    pub fn on_session_stopped(&mut self) -> AutoStopAction {
        let had_pending = self.pending.take().is_some();
        self.next_generation = self.next_generation.saturating_add(1);
        self.session_active = false;
        self.saw_browser_call = false;
        self.session_cancelled = false;
        if had_pending {
            AutoStopAction::Cancel
        } else {
            AutoStopAction::None
        }
    }

    /// Call whenever any browser call tab is active (joined, roster, speakers, heartbeat).
    pub fn on_browser_call_active(&mut self) -> AutoStopAction {
        if !self.session_active {
            return AutoStopAction::None;
        }
        self.saw_browser_call = true;
        if self.pending.take().is_some() {
            self.next_generation = self.next_generation.saturating_add(1);
            return AutoStopAction::Cancel;
        }
        AutoStopAction::None
    }

    /// Call when all browser call tabs have left, disconnected, or gone stale.
    pub fn on_browser_calls_empty(
        &mut self,
        portal: Option<String>,
        reason: CallLeaveReason,
        native_meeting_app_running: bool,
        now_ms: u64,
    ) -> AutoStopAction {
        if !self.session_active
            || !self.enabled
            || !self.saw_browser_call
            || self.session_cancelled
            || native_meeting_app_running
        {
            return AutoStopAction::None;
        }
        let stop_in_ms = grace_ms_for_reason(reason);
        if let Some(existing) = &self.pending {
            // If an explicit hang-up arrives while a longer disconnect timer is pending, tighten it.
            let new_deadline = now_ms.saturating_add(stop_in_ms);
            if new_deadline >= existing.deadline_ms {
                return AutoStopAction::None;
            }
        }
        self.next_generation = self.next_generation.saturating_add(1);
        let pending = PendingAutoStop {
            generation: self.next_generation,
            portal,
            reason,
            stop_in_ms,
            deadline_ms: now_ms.saturating_add(stop_in_ms),
        };
        self.pending = Some(pending.clone());
        AutoStopAction::Arm(pending)
    }

    /// User clicked "Keep recording" during the countdown.
    pub fn cancel_for_session(&mut self) -> AutoStopAction {
        self.session_cancelled = true;
        if self.pending.take().is_some() {
            self.next_generation = self.next_generation.saturating_add(1);
            return AutoStopAction::Cancel;
        }
        AutoStopAction::None
    }

    /// Called when the grace timer fires. Returns `Some` only if the timer is still current.
    pub fn confirm_due(&mut self, generation: u64) -> Option<PendingAutoStop> {
        if !self.session_active || !self.enabled || self.session_cancelled {
            self.pending = None;
            return None;
        }
        if self.pending.as_ref().is_some_and(|p| p.generation == generation) {
            self.pending.take()
        } else {
            None
        }
    }
}

pub fn grace_ms_for_reason(reason: CallLeaveReason) -> u64 {
    match reason {
        CallLeaveReason::Ended | CallLeaveReason::Left => EXPLICIT_LEAVE_GRACE_MS,
        CallLeaveReason::Closed => DISCONNECT_GRACE_MS,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_leave_arms_3s_grace_and_confirms() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(true);
        let action =
            state.on_browser_calls_empty(Some("cal_com".into()), CallLeaveReason::Ended, false, 1_000);
        let AutoStopAction::Arm(pending) = action else {
            panic!("expected Arm, got {action:?}");
        };
        assert_eq!(pending.stop_in_ms, EXPLICIT_LEAVE_GRACE_MS);
        assert_eq!(pending.portal.as_deref(), Some("cal_com"));
        assert_eq!(pending.reason, CallLeaveReason::Ended);
        assert_eq!(state.confirm_due(pending.generation), Some(pending));
    }

    #[test]
    fn disconnect_arms_10s_grace_and_rejoin_cancels() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(false);
        assert_eq!(state.on_browser_call_active(), AutoStopAction::None);

        let action = state.on_browser_calls_empty(
            Some("google_meet".into()),
            CallLeaveReason::Closed,
            false,
            5_000,
        );
        let AutoStopAction::Arm(pending) = action else {
            panic!("expected Arm");
        };
        assert_eq!(pending.stop_in_ms, DISCONNECT_GRACE_MS);

        assert_eq!(state.on_browser_call_active(), AutoStopAction::Cancel);
        assert!(state.confirm_due(pending.generation).is_none());
    }

    #[test]
    fn never_stops_recording_that_never_saw_a_browser_call() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(false);
        assert_eq!(
            state.on_browser_calls_empty(None, CallLeaveReason::Ended, false, 1_000),
            AutoStopAction::None
        );
    }

    #[test]
    fn skips_auto_stop_when_native_meeting_app_is_running() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(true);
        assert_eq!(
            state.on_browser_calls_empty(Some("cal_com".into()), CallLeaveReason::Ended, true, 1_000),
            AutoStopAction::None
        );
    }

    #[test]
    fn keep_recording_cancels_current_session_until_next_session() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(true);
        let AutoStopAction::Arm(pending) =
            state.on_browser_calls_empty(Some("cal_com".into()), CallLeaveReason::Ended, false, 1_000)
        else {
            panic!("expected Arm");
        };
        assert_eq!(state.cancel_for_session(), AutoStopAction::Cancel);
        assert!(state.confirm_due(pending.generation).is_none());
        // Another call-empty check in the same session stays suppressed.
        assert_eq!(
            state.on_browser_calls_empty(Some("cal_com".into()), CallLeaveReason::Ended, false, 5_000),
            AutoStopAction::None
        );
        // Next recording session resets cancellation.
        state.on_session_stopped();
        state.on_session_started(true);
        assert!(matches!(
            state.on_browser_calls_empty(Some("cal_com".into()), CallLeaveReason::Ended, false, 6_000),
            AutoStopAction::Arm(_)
        ));
    }

    #[test]
    fn disabling_setting_cancels_pending_and_blocks_new_arms() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(true);
        let AutoStopAction::Arm(pending) =
            state.on_browser_calls_empty(Some("google_meet".into()), CallLeaveReason::Ended, false, 1_000)
        else {
            panic!("expected Arm");
        };
        assert_eq!(state.set_enabled(false), AutoStopAction::Cancel);
        assert!(state.confirm_due(pending.generation).is_none());
        assert_eq!(
            state.on_browser_calls_empty(Some("google_meet".into()), CallLeaveReason::Ended, false, 2_000),
            AutoStopAction::None
        );
    }

    #[test]
    fn manual_stop_invalidates_pending_timer() {
        let mut state = AutoStopState::new(true);
        state.on_session_started(true);
        let AutoStopAction::Arm(pending) =
            state.on_browser_calls_empty(Some("google_meet".into()), CallLeaveReason::Ended, false, 1_000)
        else {
            panic!("expected Arm");
        };
        assert_eq!(state.on_session_stopped(), AutoStopAction::Cancel);
        assert!(state.confirm_due(pending.generation).is_none());
    }
}
