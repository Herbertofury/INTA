//! Portable, deterministic companion decisions. DOM, voice and pixels belong to adapters.
//! The WebAssembly ABI contains only integers and never receives private customer data.
#![cfg_attr(target_arch = "wasm32", no_std)]

pub const ABI_VERSION: u32 = 1;
pub const ENABLED: u32 = 1;
pub const MOTION: u32 = 2;
pub const PAGE_VISIBLE: u32 = 4;
pub const IN_VIEW: u32 = 8;
pub const REDUCED_MOTION: u32 = 16;

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn inta_companion_abi() -> u32 { ABI_VERSION }

/// Off, hidden, out-of-view and reduced-motion states schedule no animation.
#[no_mangle]
pub extern "C" fn inta_companion_should_animate(flags: u32) -> u32 {
    u32::from(flags & (ENABLED | MOTION | PAGE_VISIBLE | IN_VIEW) == 15 && flags & REDUCED_MOTION == 0)
}

/// Zero-duration source frames use a readable default; other frames remain bounded.
#[no_mangle]
pub extern "C" fn inta_companion_frame_duration(raw_ms: u32) -> u32 {
    if raw_ms == 0 { 100 } else { raw_ms.clamp(16, 2500) }
}

/// Authored loops settle after finite work. A completed/invalid sequence never ticks.
#[no_mangle]
pub extern "C" fn inta_companion_continue_frame(index: u32, count: u32, steps: u32, elapsed_ms: u32) -> u32 {
    u32::from(index < count && steps <= 400 && elapsed_ms <= 12_000)
}

/// Context IDs: home, services, schedule, contact, games, account, success, remote.
/// Animation IDs: Wave=1, Explain=2, Writing=3, SendMail=4, Pleased=5, Congratulate=6.
#[no_mangle]
pub extern "C" fn inta_companion_context_animation(context: u32) -> u32 {
    match context {
        0 => 1,
        2 => 3,
        3 => 4,
        4 => 5,
        6 => 6,
        _ => 2,
    }
}

/// Only these UI intents are exposed: schedule, contact, games, tour, email, call.
/// They are navigation intents, never remote execution or customer authorization.
#[no_mangle]
pub extern "C" fn inta_companion_action(action: u32) -> u32 {
    if (1..=6).contains(&action) { action } else { 0 }
}

/// States: Idle=0, Draft=1, Reviewed=2, Opened=3, Confirmed=4, Error=5.
/// Events: Reset=0, Edit=1, Review=2, Open=3, Confirm=4, Fail=5.
/// Opening a mail client is never a sent/confirmed request. Only an explicit host
/// confirmation event after opening may move the request to Confirmed.
#[no_mangle]
pub extern "C" fn inta_companion_request_transition(state: u32, event: u32) -> u32 {
    if state > 5 { return 0; }
    match event {
        0 => 0,
        1 => 1,
        2 if state == 1 || state == 2 => 2,
        3 if state == 2 || state == 3 => 3,
        4 if state == 3 => 4,
        5 => 5,
        _ => state,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_animation_gate_is_required() {
        assert_eq!(inta_companion_should_animate(15), 1);
        for bit in [ENABLED, MOTION, PAGE_VISIBLE, IN_VIEW] {
            assert_eq!(inta_companion_should_animate(15 & !bit), 0);
        }
        assert_eq!(inta_companion_should_animate(15 | REDUCED_MOTION), 0);
        assert_eq!(inta_companion_should_animate(0), 0);
    }

    #[test]
    fn source_frames_are_bounded_without_changing_normal_durations() {
        assert_eq!(inta_companion_frame_duration(0), 100);
        assert_eq!(inta_companion_frame_duration(1), 16);
        assert_eq!(inta_companion_frame_duration(100), 100);
        assert_eq!(inta_companion_frame_duration(650), 650);
        assert_eq!(inta_companion_frame_duration(u32::MAX), 2500);
    }

    #[test]
    fn stale_or_unbounded_animation_work_stops() {
        assert_eq!(inta_companion_continue_frame(0, 1, 0, 0), 1);
        assert_eq!(inta_companion_continue_frame(1, 1, 0, 0), 0);
        assert_eq!(inta_companion_continue_frame(0, 0, 0, 0), 0);
        assert_eq!(inta_companion_continue_frame(0, 10, 401, 0), 0);
        assert_eq!(inta_companion_continue_frame(0, 10, 0, 12_001), 0);
        assert_eq!(inta_companion_continue_frame(0, 10, 400, 12_000), 1);
    }

    #[test]
    fn context_and_actions_are_deterministic() {
        assert_eq!(inta_companion_context_animation(0), 1);
        assert_eq!(inta_companion_context_animation(2), 3);
        assert_eq!(inta_companion_context_animation(3), 4);
        assert_eq!(inta_companion_context_animation(6), 6);
        assert_eq!(inta_companion_context_animation(999), 2);
        for action in 1..=6 { assert_eq!(inta_companion_action(action), action); }
        assert_eq!(inta_companion_action(0), 0);
        assert_eq!(inta_companion_action(7), 0);
    }

    #[test]
    fn email_open_is_not_a_confirmation() {
        let draft = inta_companion_request_transition(0, 1);
        let reviewed = inta_companion_request_transition(draft, 2);
        let opened = inta_companion_request_transition(reviewed, 3);
        assert_eq!((draft, reviewed, opened), (1, 2, 3));
        assert_eq!(inta_companion_request_transition(opened, 4), 4);
        assert_eq!(inta_companion_request_transition(0, 4), 0);
        assert_eq!(inta_companion_request_transition(draft, 4), 1);
        assert_eq!(inta_companion_request_transition(reviewed, 4), 2);
    }

    #[test]
    fn request_retries_and_reset_preserve_truthful_state() {
        assert_eq!(inta_companion_request_transition(2, 3), 3);
        assert_eq!(inta_companion_request_transition(3, 3), 3);
        assert_eq!(inta_companion_request_transition(3, 5), 5);
        assert_eq!(inta_companion_request_transition(5, 1), 1);
        assert_eq!(inta_companion_request_transition(4, 0), 0);
        assert_eq!(inta_companion_request_transition(999, 4), 0);
    }
}
