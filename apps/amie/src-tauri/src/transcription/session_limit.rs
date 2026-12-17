//! Hard duration cap for live transcription sessions.
//!
//! Spawns a lightweight watchdog per session that fires once the meeting hits
//! `MAX_MEETING_DURATION` (2 hours). Dropping the returned `SessionLimitGuard`
//! cancels the watchdog immediately so normal stops leave no lingering threads.

use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::{Duration, Instant, SystemTime};

/// Hard cap on a single meeting's transcription duration (2 hours).
pub const MAX_MEETING_DURATION: Duration = Duration::from_secs(2 * 60 * 60);

/// Periodic wake slice so wall-clock jumps (e.g. system sleep while lid open)
/// are observed promptly without busy-waiting.
const WATCHDOG_POLL_INTERVAL: Duration = Duration::from_secs(5);

/// Cancels the session-limit watchdog when dropped.
pub struct SessionLimitGuard {
    _cancel_tx: mpsc::Sender<()>,
}

/// Spawns a watchdog thread that invokes `on_timeout` if `max_duration` elapses
/// before the returned guard is dropped.
pub fn spawn_session_limit_watchdog<F>(
    max_duration: Duration,
    on_timeout: F,
) -> SessionLimitGuard
where
    F: FnOnce() + Send + 'static,
{
    let (cancel_tx, cancel_rx) = mpsc::channel::<()>();
    let _ = std::thread::Builder::new()
        .name("meeting-duration-watchdog".into())
        .spawn(move || {
            let expired = wait_for_limit_or_cancel(
                &cancel_rx,
                max_duration,
                WATCHDOG_POLL_INTERVAL,
            );
            if expired {
                on_timeout();
            }
        });

    SessionLimitGuard {
        _cancel_tx: cancel_tx,
    }
}

/// Computes remaining wait time against both monotonic and wall-clock deadlines.
///
/// Using the minimum of both protects against backwards NTP jumps (monotonic
/// still enforces the cap) and system sleep where monotonic uptime pauses
/// (wall clock still enforces the cap on wake).
fn remaining_until_deadline(
    now_mono: Instant,
    deadline_mono: Instant,
    now_wall: SystemTime,
    deadline_wall: SystemTime,
) -> Duration {
    let rem_mono = deadline_mono.saturating_duration_since(now_mono);
    let rem_wall = deadline_wall
        .duration_since(now_wall)
        .unwrap_or(Duration::ZERO);
    rem_mono.min(rem_wall)
}

fn wait_for_limit_or_cancel(
    cancel_rx: &mpsc::Receiver<()>,
    max_duration: Duration,
    poll_interval: Duration,
) -> bool {
    let deadline_mono = Instant::now() + max_duration;
    let deadline_wall = SystemTime::now() + max_duration;

    loop {
        let remaining = remaining_until_deadline(
            Instant::now(),
            deadline_mono,
            SystemTime::now(),
            deadline_wall,
        );
        if remaining.is_zero() {
            return true;
        }
        let wait = remaining.min(poll_interval);
        match cancel_rx.recv_timeout(wait) {
            Ok(()) | Err(RecvTimeoutError::Disconnected) => return false,
            Err(RecvTimeoutError::Timeout) => continue,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    #[test]
    fn max_meeting_duration_is_two_hours() {
        assert_eq!(MAX_MEETING_DURATION, Duration::from_secs(7_200));
    }

    #[test]
    fn watchdog_fires_when_duration_elapses() {
        let (done_tx, done_rx) = mpsc::channel();
        let _guard = spawn_session_limit_watchdog(Duration::from_millis(40), move || {
            let _ = done_tx.send(());
        });

        assert!(
            done_rx.recv_timeout(Duration::from_secs(1)).is_ok(),
            "watchdog should invoke callback once duration elapses"
        );
    }

    #[test]
    fn dropping_guard_cancels_watchdog_before_deadline() {
        let fired = Arc::new(AtomicBool::new(false));
        let fired_clone = Arc::clone(&fired);
        let guard = spawn_session_limit_watchdog(Duration::from_millis(80), move || {
            fired_clone.store(true, Ordering::SeqCst);
        });

        drop(guard);
        std::thread::sleep(Duration::from_millis(140));
        assert!(
            !fired.load(Ordering::SeqCst),
            "canceled watchdog must not invoke callback"
        );
    }

    #[test]
    fn remaining_hits_zero_when_either_monotonic_or_wall_clock_expires() {
        let now_mono = Instant::now();
        let now_wall = SystemTime::now();

        // Wall clock jumped past deadline (e.g. system slept while lid open).
        let rem_wall_expired = remaining_until_deadline(
            now_mono,
            now_mono + Duration::from_secs(3600),
            now_wall + Duration::from_secs(10),
            now_wall,
        );
        assert_eq!(rem_wall_expired, Duration::ZERO);

        // Monotonic clock reached deadline even if NTP stepped wall clock backwards.
        let rem_mono_expired = remaining_until_deadline(
            now_mono,
            now_mono,
            now_wall,
            now_wall + Duration::from_secs(3600),
        );
        assert_eq!(rem_mono_expired, Duration::ZERO);

        // Neither expired: returns the smaller remaining duration.
        let rem_active = remaining_until_deadline(
            now_mono,
            now_mono + Duration::from_secs(120),
            now_wall,
            now_wall + Duration::from_secs(90),
        );
        assert_eq!(rem_active, Duration::from_secs(90));
    }
}
