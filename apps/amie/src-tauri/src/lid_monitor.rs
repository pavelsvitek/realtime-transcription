//! Detects MacBook lid close (clamshell state) and automatically finishes any
//! active transcription session before macOS sleeps or enters clamshell mode.

/// Tracks MacBook clamshell (lid) transitions so only an active open -> closed
/// transition triggers an automatic finish.
///
/// Users who start a meeting in clamshell mode (lid already closed with an
/// external monitor) are not interrupted by unrelated power notifications.
#[derive(Debug, Default)]
pub struct LidStateTracker {
    was_closed: Option<bool>,
}

impl LidStateTracker {
    pub fn new(initial_closed: Option<bool>) -> Self {
        Self {
            was_closed: initial_closed,
        }
    }

    /// Records the latest `AppleClamshellState` and returns `true` only when
    /// the lid transitions from open (`false`) to closed (`true`).
    pub fn on_clamshell_state(&mut self, is_closed: bool) -> bool {
        let prev = self.was_closed.replace(is_closed);
        matches!(prev, Some(false)) && is_closed
    }

    /// Called when macOS is about to enter full system sleep
    /// (`kIOMessageSystemWillSleep`). Returns `true` when the lid is closed so
    /// an active session finishes cleanly before macOS suspends the process.
    pub fn on_system_will_sleep(&mut self, is_closed: bool) -> bool {
        self.was_closed = Some(is_closed);
        is_closed
    }
}

#[cfg(target_os = "macos")]
pub use macos::spawn_lid_monitor;

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::{c_char, c_void};
    use std::ptr::{null, null_mut};
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::Mutex;
    use std::thread::JoinHandle;

    use core_foundation::base::{CFGetTypeID, CFRelease, CFTypeID, CFTypeRef, TCFType};
    use core_foundation::string::{CFString, CFStringRef};
    use tauri::AppHandle;

    use super::LidStateTracker;
    use crate::ipc::transcript::AutoStopReason;
    use crate::transcription::finish_auto_stopped_session;

    type MachPort = u32;
    type IoObject = MachPort;
    type IoService = IoObject;
    type IoConnect = IoObject;
    type IoRegistryEntry = IoObject;
    type KernReturn = i32;
    type IoReturn = KernReturn;
    type IoOptionBits = u32;
    type IoNotificationPortRef = *mut c_void;
    type CfMutableDictionaryRef = *mut c_void;
    type CfRunLoopRef = *mut c_void;
    type CfRunLoopSourceRef = *mut c_void;

    type IoServiceInterestCallback = unsafe extern "C" fn(
        refcon: *mut c_void,
        service: IoService,
        message_type: u32,
        message_argument: *mut c_void,
    );

    const KERN_SUCCESS: KernReturn = 0;
    const K_IO_MAIN_PORT_DEFAULT: MachPort = 0;
    const K_IO_MESSAGE_CAN_SYSTEM_SLEEP: u32 = 0xE000_0270;
    const K_IO_MESSAGE_SYSTEM_WILL_SLEEP: u32 = 0xE000_0280;

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IONotificationPortCreate(main_port: MachPort) -> IoNotificationPortRef;
        fn IONotificationPortDestroy(notify: IoNotificationPortRef);
        fn IONotificationPortGetRunLoopSource(notify: IoNotificationPortRef) -> CfRunLoopSourceRef;
        fn IOServiceMatching(name: *const c_char) -> CfMutableDictionaryRef;
        fn IOServiceGetMatchingService(
            main_port: MachPort,
            matching: CfMutableDictionaryRef,
        ) -> IoService;
        fn IOServiceAddInterestNotification(
            notify_port: IoNotificationPortRef,
            service: IoService,
            interest_type: *const c_char,
            callback: IoServiceInterestCallback,
            ref_con: *mut c_void,
            notification: *mut IoObject,
        ) -> KernReturn;
        fn IORegistryEntryCreateCFProperty(
            entry: IoRegistryEntry,
            key: CFStringRef,
            allocator: *const c_void,
            options: IoOptionBits,
        ) -> CFTypeRef;
        fn IOObjectRelease(object: IoObject) -> KernReturn;
        fn IORegisterForSystemPower(
            refcon: *mut c_void,
            the_port_ref: *mut IoNotificationPortRef,
            callback: IoServiceInterestCallback,
            notifier: *mut IoObject,
        ) -> IoConnect;
        fn IOAllowPowerChange(kernel_port: IoConnect, notification_id: libc::c_long) -> IoReturn;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFRunLoopDefaultMode: CFStringRef;
        fn CFRunLoopGetCurrent() -> CfRunLoopRef;
        fn CFRunLoopAddSource(rl: CfRunLoopRef, source: CfRunLoopSourceRef, mode: CFStringRef);
        fn CFBooleanGetTypeID() -> CFTypeID;
        fn CFBooleanGetValue(boolean: CFTypeRef) -> u8;
    }

    struct LidMonitorState {
        app_handle: AppHandle,
        root_domain: IoService,
        root_port: AtomicU32,
        tracker: Mutex<LidStateTracker>,
    }

    /// Spawns a background thread listening to macOS IOKit clamshell and sleep
    /// notifications so closing a MacBook lid finishes any active transcription.
    pub fn spawn_lid_monitor(app_handle: AppHandle) -> JoinHandle<()> {
        std::thread::Builder::new()
            .name("lid-monitor".into())
            .spawn(move || run_lid_monitor(app_handle))
            .expect("failed to spawn lid monitor thread")
    }

    fn run_lid_monitor(app_handle: AppHandle) {
        let root_domain = unsafe {
            let matching = IOServiceMatching(b"IOPMrootDomain\0".as_ptr().cast::<c_char>());
            if matching.is_null() {
                tracing::warn!("Failed to create IOPMrootDomain matching dictionary");
                return;
            }
            IOServiceGetMatchingService(K_IO_MAIN_PORT_DEFAULT, matching)
        };
        if root_domain == 0 {
            tracing::warn!("IOPMrootDomain service not available; lid close monitor disabled");
            return;
        }

        let initial_closed = unsafe { read_clamshell_closed(root_domain) };
        tracing::info!(?initial_closed, "Starting macOS lid close monitor");

        let state: &'static LidMonitorState = Box::leak(Box::new(LidMonitorState {
            app_handle,
            root_domain,
            root_port: AtomicU32::new(0),
            tracker: Mutex::new(LidStateTracker::new(initial_closed)),
        }));
        let state_ptr = (state as *const LidMonitorState).cast::<c_void>().cast_mut();

        let run_loop = unsafe { CFRunLoopGetCurrent() };
        let mut sources_added = 0usize;

        // 1. Watch `IOPMrootDomain` general interest so lid close is caught
        // immediately, including in clamshell mode with an external display
        // where macOS does not sleep.
        let clamshell_port = unsafe { IONotificationPortCreate(K_IO_MAIN_PORT_DEFAULT) };
        let mut _clamshell_notifier: IoObject = 0;
        if !clamshell_port.is_null() {
            let status = unsafe {
                IOServiceAddInterestNotification(
                    clamshell_port,
                    root_domain,
                    b"IOGeneralInterest\0".as_ptr().cast::<c_char>(),
                    clamshell_interest_callback,
                    state_ptr,
                    &mut _clamshell_notifier,
                )
            };
            if status == KERN_SUCCESS {
                unsafe {
                    let source = IONotificationPortGetRunLoopSource(clamshell_port);
                    CFRunLoopAddSource(run_loop, source, kCFRunLoopDefaultMode);
                }
                sources_added += 1;
            } else {
                tracing::warn!(status, "Failed to register IOPMrootDomain interest notification");
                unsafe {
                    IONotificationPortDestroy(clamshell_port);
                }
            }
        } else {
            tracing::warn!("Failed to create IONotificationPort for lid monitor");
        }

        // 2. Register for system power notifications on the same run loop so
        // macOS waits for `IOAllowPowerChange` while we flush and finalize the
        // meeting before sleep begins.
        let mut power_port: IoNotificationPortRef = null_mut();
        let mut _power_notifier: IoObject = 0;
        let root_port = unsafe {
            IORegisterForSystemPower(state_ptr, &mut power_port, power_callback, &mut _power_notifier)
        };
        if root_port != 0 && !power_port.is_null() {
            state.root_port.store(root_port, Ordering::Release);
            unsafe {
                let source = IONotificationPortGetRunLoopSource(power_port);
                CFRunLoopAddSource(run_loop, source, kCFRunLoopDefaultMode);
            }
            sources_added += 1;
        } else {
            tracing::warn!("Failed to register for macOS system power notifications");
        }

        if sources_added == 0 {
            unsafe {
                IOObjectRelease(root_domain);
            }
            return;
        }

        loop {
            unsafe {
                core_foundation::runloop::CFRunLoopRun();
            }
        }
    }

    unsafe fn read_clamshell_closed(root_domain: IoService) -> Option<bool> {
        let key = CFString::new("AppleClamshellState");
        let value = IORegistryEntryCreateCFProperty(
            root_domain,
            key.as_concrete_TypeRef(),
            null(),
            0,
        );
        if value.is_null() {
            return None;
        }
        let result = if CFGetTypeID(value) == CFBooleanGetTypeID() {
            Some(CFBooleanGetValue(value) != 0)
        } else {
            None
        };
        CFRelease(value);
        result
    }

    unsafe extern "C" fn clamshell_interest_callback(
        refcon: *mut c_void,
        _service: IoService,
        _message_type: u32,
        _message_argument: *mut c_void,
    ) {
        if refcon.is_null() {
            return;
        }
        let state = &*(refcon as *const LidMonitorState);
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let Some(is_closed) = (unsafe { read_clamshell_closed(state.root_domain) }) else {
                return;
            };
            let just_closed = state
                .tracker
                .lock()
                .map(|mut tracker| tracker.on_clamshell_state(is_closed))
                .unwrap_or(false);
            if just_closed {
                tracing::info!("MacBook lid closed; finishing active transcription");
                finish_auto_stopped_session(&state.app_handle, None, AutoStopReason::LidClosed);
            }
        }));
    }

    unsafe extern "C" fn power_callback(
        refcon: *mut c_void,
        _service: IoService,
        message_type: u32,
        message_argument: *mut c_void,
    ) {
        if refcon.is_null() {
            return;
        }
        let state = &*(refcon as *const LidMonitorState);
        let root_port = state.root_port.load(Ordering::Acquire);
        let notification_id = message_argument as usize as libc::c_long;

        match message_type {
            K_IO_MESSAGE_CAN_SYSTEM_SLEEP => {
                if root_port != 0 {
                    IOAllowPowerChange(root_port, notification_id);
                }
            }
            K_IO_MESSAGE_SYSTEM_WILL_SLEEP => {
                let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    let Some(is_closed) = (unsafe { read_clamshell_closed(state.root_domain) })
                    else {
                        return;
                    };
                    let should_stop = state
                        .tracker
                        .lock()
                        .map(|mut tracker| tracker.on_system_will_sleep(is_closed))
                        .unwrap_or(false);
                    if should_stop {
                        tracing::info!(
                            "System sleeping with MacBook lid closed; finishing active transcription"
                        );
                        finish_auto_stopped_session(
                            &state.app_handle,
                            None,
                            AutoStopReason::LidClosed,
                        );
                    }
                }));
                if root_port != 0 {
                    IOAllowPowerChange(root_port, notification_id);
                }
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn triggers_only_on_open_to_closed_transition() {
        let mut tracker = LidStateTracker::new(Some(false));

        assert!(!tracker.on_clamshell_state(false));
        assert!(tracker.on_clamshell_state(true));
        // Repeated notifications while lid remains closed do not re-trigger.
        assert!(!tracker.on_clamshell_state(true));
        // Reopening does not trigger.
        assert!(!tracker.on_clamshell_state(false));
        // Closing again triggers again.
        assert!(tracker.on_clamshell_state(true));
    }

    #[test]
    fn ignores_already_closed_clamshell_mode_on_startup() {
        let mut tracker = LidStateTracker::new(Some(true));

        assert!(!tracker.on_clamshell_state(true));
        assert!(!tracker.on_clamshell_state(true));
        // Opening and later closing the lid triggers normally.
        assert!(!tracker.on_clamshell_state(false));
        assert!(tracker.on_clamshell_state(true));
    }

    #[test]
    fn unknown_initial_state_learns_without_spurious_trigger() {
        let mut tracker = LidStateTracker::new(None);
        assert!(!tracker.on_clamshell_state(true));
        assert!(!tracker.on_clamshell_state(false));
        assert!(tracker.on_clamshell_state(true));
    }

    #[test]
    fn system_will_sleep_triggers_only_when_lid_is_closed_and_deduplicates_interest_event() {
        let mut tracker = LidStateTracker::new(Some(false));

        // Sleep with lid open does not trigger lid-close stop.
        assert!(!tracker.on_system_will_sleep(false));

        // Sleep with lid closed triggers immediately and suppresses a later duplicate interest event.
        assert!(tracker.on_system_will_sleep(true));
        assert!(!tracker.on_clamshell_state(true));
    }
}
