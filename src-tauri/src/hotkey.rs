//! Global keyboard listener. Supports hold-to-talk on modifier-only shortcuts (Ctrl + Win, Fn),
//! which normal global-shortcut APIs can't do.

use crate::store::Shortcut;
use once_cell::sync::{Lazy, OnceCell};
use parking_lot::{Mutex, RwLock};
use serde::Serialize;
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HotkeyEvent {
    DictateDown,
    DictateUp,
    HandsFree,
    PasteLast,
    Escape,
    OtherKey,
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mods {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
    pub fn_key: bool,
}

impl Mods {
    fn of(s: &Shortcut) -> Self {
        Self { ctrl: s.ctrl, alt: s.alt, shift: s.shift, meta: s.meta, fn_key: s.fn_key }
    }
    fn any(&self) -> bool {
        self.ctrl || self.alt || self.shift || self.meta || self.fn_key
    }
}

#[derive(Default)]
pub struct Bindings {
    pub dictate: Shortcut,
    pub hands_free: Option<Shortcut>,
    pub paste_last: Option<Shortcut>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Captured {
    pub mods: Mods,
    pub key: Option<u32>,
    pub key_label: Option<String>,
    /// True once every key is released: the shortcut is final.
    pub done: bool,
}

static BINDINGS: Lazy<RwLock<Bindings>> = Lazy::new(|| RwLock::new(Bindings::default()));
static SENDER: OnceCell<Mutex<Sender<HotkeyEvent>>> = OnceCell::new();
static CAPTURE: OnceCell<Mutex<Box<dyn Fn(Captured) + Send>>> = OnceCell::new();
pub static CAPTURING: AtomicBool = AtomicBool::new(false);
/// Set while recording so Esc cancels instead of reaching the app.
pub static SWALLOW_ESC: AtomicBool = AtomicBool::new(false);
pub static PAUSED: AtomicBool = AtomicBool::new(false);

struct Core {
    mods: Mods,
    keys: HashSet<u32>,
    dictate_active: bool,
    swallowed: HashSet<u32>,
    capture_best: Option<Captured>,
}

static CORE: Lazy<Mutex<Core>> = Lazy::new(|| {
    Mutex::new(Core { mods: Mods::default(), keys: HashSet::new(), dictate_active: false, swallowed: HashSet::new(), capture_best: None })
});

pub fn set_bindings(b: Bindings) {
    *BINDINGS.write() = b;
}

pub fn set_capture_handler(f: impl Fn(Captured) + Send + 'static) {
    let _ = CAPTURE.set(Mutex::new(Box::new(f)));
}

pub fn modifiers_held() -> bool {
    CORE.lock().mods.any()
}

fn send(e: HotkeyEvent) {
    if cfg!(debug_assertions) {
        eprintln!("[hotkey] {e:?}");
    }
    if let Some(tx) = SENDER.get() {
        let _ = tx.lock().send(e);
    }
}

fn emit_capture(c: Captured) {
    if let Some(f) = CAPTURE.get() {
        (f.lock())(c);
    }
}

/// Called by the platform layer whenever the modifier state changes.
/// Returns true when the caller should inject a "mask" key (stops Win/Alt opening menus).
fn on_mods(new: Mods) -> bool {
    let mut c = CORE.lock();
    if cfg!(debug_assertions) && std::env::var("WHISPARR_TEST_INJECTED").is_ok() {
        eprintln!("[hotkey] mods {new:?} keys {:?} active {}", c.keys, c.dictate_active);
    }
    let old = c.mods;
    c.mods = new;
    if CAPTURING.load(Ordering::Relaxed) {
        if new.any() {
            let best = c.capture_best.clone();
            let more = best.as_ref().map(|b| b.key.is_none() && count(new) >= count(b.mods)).unwrap_or(true);
            if more {
                let cap = Captured { mods: new, key: None, key_label: None, done: false };
                c.capture_best = Some(cap.clone());
                drop(c);
                emit_capture(cap);
            }
        } else if c.keys.is_empty() {
            if let Some(mut b) = c.capture_best.take() {
                b.done = true;
                drop(c);
                emit_capture(b);
            }
        }
        return false;
    }
    if PAUSED.load(Ordering::Relaxed) {
        return false;
    }
    let b = BINDINGS.read();
    let d = &b.dictate;
    if d.key.is_none() && !d.is_empty() {
        let want = Mods::of(d);
        if !c.dictate_active && new == want && c.keys.is_empty() && old != new {
            c.dictate_active = true;
            drop(c);
            send(HotkeyEvent::DictateDown);
            return want.meta || want.alt;
        }
        if c.dictate_active && !contains(new, want) {
            c.dictate_active = false;
            drop(c);
            send(HotkeyEvent::DictateUp);
        }
    } else if c.dictate_active && !contains(new, Mods::of(d)) {
        c.dictate_active = false;
        drop(c);
        send(HotkeyEvent::DictateUp);
    }
    false
}

fn count(m: Mods) -> u8 {
    m.ctrl as u8 + m.alt as u8 + m.shift as u8 + m.meta as u8 + m.fn_key as u8
}

fn contains(have: Mods, want: Mods) -> bool {
    (!want.ctrl || have.ctrl) && (!want.alt || have.alt) && (!want.shift || have.shift) && (!want.meta || have.meta) && (!want.fn_key || have.fn_key)
}

fn matches(s: &Shortcut, mods: Mods, key: u32) -> bool {
    s.key == Some(key) && Mods::of(s) == mods
}

/// Called by the platform layer for every non-modifier key. Returns true to swallow the key.
fn on_key(code: u32, down: bool, label: impl FnOnce() -> String, is_escape: bool) -> bool {
    let mut c = CORE.lock();
    if down {
        let repeat = !c.keys.insert(code);
        if CAPTURING.load(Ordering::Relaxed) {
            if !repeat {
                let cap = Captured { mods: c.mods, key: Some(code), key_label: Some(label()), done: false };
                c.capture_best = Some(cap.clone());
                drop(c);
                emit_capture(cap);
            }
            return true;
        }
        if repeat {
            return c.swallowed.contains(&code);
        }
        if PAUSED.load(Ordering::Relaxed) {
            return false;
        }
        let b = BINDINGS.read();
        let mods = c.mods;
        if matches(&b.dictate, mods, code) {
            c.dictate_active = true;
            c.swallowed.insert(code);
            drop(c);
            send(HotkeyEvent::DictateDown);
            return true;
        }
        if let Some(hf) = &b.hands_free {
            if matches(hf, mods, code) {
                c.swallowed.insert(code);
                drop(c);
                send(HotkeyEvent::HandsFree);
                return true;
            }
        }
        if let Some(pl) = &b.paste_last {
            if matches(pl, mods, code) {
                c.swallowed.insert(code);
                drop(c);
                send(HotkeyEvent::PasteLast);
                return true;
            }
        }
        if is_escape {
            drop(c);
            send(HotkeyEvent::Escape);
            return SWALLOW_ESC.load(Ordering::Relaxed);
        }
        if c.dictate_active {
            drop(c);
            if cfg!(debug_assertions) {
                eprintln!("[hotkey] other key {code}");
            }
            send(HotkeyEvent::OtherKey);
        }
        false
    } else {
        c.keys.remove(&code);
        if CAPTURING.load(Ordering::Relaxed) {
            if c.keys.is_empty() && !c.mods.any() {
                if let Some(mut b) = c.capture_best.take() {
                    b.done = true;
                    drop(c);
                    emit_capture(b);
                }
            }
            return true;
        }
        let b = BINDINGS.read();
        if c.dictate_active && b.dictate.key == Some(code) {
            c.dictate_active = false;
            c.swallowed.remove(&code);
            drop(c);
            send(HotkeyEvent::DictateUp);
            return true;
        }
        c.swallowed.remove(&code)
    }
}

pub fn start(tx: Sender<HotkeyEvent>) {
    let _ = SENDER.set(Mutex::new(tx));
    std::thread::Builder::new()
        .name("hotkeys".into())
        .spawn(platform::run)
        .expect("hotkey thread");
}

pub fn begin_capture() {
    CORE.lock().capture_best = None;
    CAPTURING.store(true, Ordering::Relaxed);
}

pub fn end_capture() {
    CAPTURING.store(false, Ordering::Relaxed);
    CORE.lock().capture_best = None;
}

/// Human-readable name for a shortcut, e.g. "Ctrl + Win".
pub fn label(s: &Shortcut) -> String {
    let mac = cfg!(target_os = "macos");
    let mut parts: Vec<String> = vec![];
    if s.fn_key {
        parts.push("Fn".into());
    }
    if s.ctrl {
        parts.push(if mac { "Control".into() } else { "Ctrl".into() });
    }
    if s.alt {
        parts.push(if mac { "Option".into() } else { "Alt".into() });
    }
    if s.shift {
        parts.push("Shift".into());
    }
    if s.meta {
        parts.push(if mac { "Command".into() } else { "Win".into() });
    }
    if let Some(k) = &s.key_label {
        parts.push(k.clone());
    }
    parts.join(" + ")
}

// ---------------------------------------------------------------- Windows

#[cfg(windows)]
mod platform {
    use super::*;
    use windows::Win32::Foundation::*;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use windows::Win32::UI::WindowsAndMessaging::*;

    static TEST_INJECTED: Lazy<bool> = Lazy::new(|| cfg!(debug_assertions) && std::env::var("WHISPARR_TEST_INJECTED").is_ok());
    pub const PASTE_MARK: usize = 0x5748_5350;

    static WIN_MODS: Lazy<Mutex<(bool, bool, bool, bool, bool, bool, bool, bool)>> =
        Lazy::new(|| Mutex::new((false, false, false, false, false, false, false, false)));

    fn vk_label(vk: u32) -> String {
        match vk {
            0x20 => "Space".into(),
            0x0D => "Enter".into(),
            0x09 => "Tab".into(),
            0x08 => "Backspace".into(),
            0x1B => "Esc".into(),
            0x14 => "Caps Lock".into(),
            0x2D => "Insert".into(),
            0x2E => "Delete".into(),
            0x24 => "Home".into(),
            0x23 => "End".into(),
            0x21 => "Page Up".into(),
            0x22 => "Page Down".into(),
            0x25 => "Left".into(),
            0x26 => "Up".into(),
            0x27 => "Right".into(),
            0x28 => "Down".into(),
            0x70..=0x87 => format!("F{}", vk - 0x6F),
            0x30..=0x39 | 0x41..=0x5A => char::from_u32(vk).map(|c| c.to_string()).unwrap_or_default(),
            0x60..=0x69 => format!("Num {}", vk - 0x60),
            0xC0 => "`".into(),
            0xBD => "-".into(),
            0xBB => "=".into(),
            0xDB => "[".into(),
            0xDD => "]".into(),
            0xDC => "\\".into(),
            0xBA => ";".into(),
            0xDE => "'".into(),
            0xBC => ",".into(),
            0xBE => ".".into(),
            0xBF => "/".into(),
            0x13 => "Pause".into(),
            0x2C => "Print Screen".into(),
            0x91 => "Scroll Lock".into(),
            _ => format!("Key {vk}"),
        }
    }

    fn inject_mask_key() {
        // 0xE8 is unassigned. Tapping it while Win/Alt is held stops Start / menu bar opening on release.
        std::thread::spawn(|| unsafe {
            let mk = |flags: KEYBD_EVENT_FLAGS| INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0xE8), wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
            };
            let inputs = [mk(KEYBD_EVENT_FLAGS(0)), mk(KEYEVENTF_KEYUP)];
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        });
    }

    unsafe extern "system" fn hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code == HC_ACTION as i32 {
            let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
            // Debug builds can accept synthetic keys for automated tests (WHISPARR_TEST_INJECTED=1).
            let injected = kb.flags.0 & LLKHF_INJECTED.0 != 0 && !(*TEST_INJECTED && kb.vkCode != 0xE8 && kb.dwExtraInfo != PASTE_MARK);
            if !injected {
                let msg = wparam.0 as u32;
                let down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
                let vk = kb.vkCode;
                let swallow = {
                    let mut m = WIN_MODS.lock();
                    let is_mod = match vk {
                        0xA2 => { m.0 = down; true }
                        0xA3 => { m.1 = down; true }
                        0xA4 => { m.2 = down; true }
                        0xA5 => { m.3 = down; true }
                        0xA0 => { m.4 = down; true }
                        0xA1 => { m.5 = down; true }
                        0x5B => { m.6 = down; true }
                        0x5C => { m.7 = down; true }
                        0x11 | 0x12 | 0x10 => true,
                        _ => false,
                    };
                    if is_mod {
                        let mods = Mods { ctrl: m.0 || m.1, alt: m.2 || m.3, shift: m.4 || m.5, meta: m.6 || m.7, fn_key: false };
                        drop(m);
                        if on_mods(mods) {
                            inject_mask_key();
                        }
                        false
                    } else if matches!(vk, 0x07 | 0x0E | 0x0F | 0xE7 | 0xE8 | 0xFF) {
                        // Reserved and packet codes that Windows and IMEs inject; never real presses.
                        drop(m);
                        false
                    } else {
                        drop(m);
                        on_key(vk, down, || vk_label(vk), vk == 0x1B)
                    }
                };
                if swallow {
                    return LRESULT(1);
                }
            }
        }
        CallNextHookEx(None, code, wparam, lparam)
    }

    pub fn run() {
        unsafe {
            let hmod = GetModuleHandleW(None).ok();
            let h = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook), hmod.map(|m| HINSTANCE(m.0)), 0);
            if h.is_err() {
                log::error!("keyboard hook failed: {:?}", h.err());
                return;
            }
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }

    pub fn has_permission() -> bool {
        true
    }
}

// ---------------------------------------------------------------- macOS

#[cfg(target_os = "macos")]
mod platform {
    use super::*;
    use core_foundation::runloop::{kCFRunLoopCommonModes, CFRunLoop};
    use core_graphics::event::*;

    fn key_label(code: u32) -> String {
        let s = match code {
            49 => "Space", 36 => "Return", 48 => "Tab", 51 => "Delete", 53 => "Esc", 57 => "Caps Lock",
            123 => "Left", 124 => "Right", 125 => "Down", 126 => "Up",
            0 => "A", 11 => "B", 8 => "C", 2 => "D", 14 => "E", 3 => "F", 5 => "G", 4 => "H", 34 => "I", 38 => "J",
            40 => "K", 37 => "L", 46 => "M", 45 => "N", 31 => "O", 35 => "P", 12 => "Q", 15 => "R", 1 => "S",
            17 => "T", 32 => "U", 9 => "V", 13 => "W", 7 => "X", 16 => "Y", 6 => "Z",
            29 => "0", 18 => "1", 19 => "2", 20 => "3", 21 => "4", 23 => "5", 22 => "6", 26 => "7", 28 => "8", 25 => "9",
            122 => "F1", 120 => "F2", 99 => "F3", 118 => "F4", 96 => "F5", 97 => "F6", 98 => "F7", 100 => "F8",
            101 => "F9", 109 => "F10", 103 => "F11", 111 => "F12",
            50 => "`", 27 => "-", 24 => "=", 33 => "[", 30 => "]", 42 => "\\", 41 => ";", 39 => "'", 43 => ",", 47 => ".", 44 => "/",
            _ => return format!("Key {code}"),
        };
        s.to_string()
    }

    pub fn has_permission() -> bool {
        extern "C" {
            fn AXIsProcessTrusted() -> bool;
        }
        unsafe { AXIsProcessTrusted() }
    }

    pub fn run() {
        loop {
            let tap = CGEventTap::new(
                CGEventTapLocation::HID,
                CGEventTapPlacement::HeadInsertEventTap,
                CGEventTapOptions::Default,
                vec![CGEventType::KeyDown, CGEventType::KeyUp, CGEventType::FlagsChanged],
                |_proxy, etype, event| {
                    let raw = etype as u32;
                    // Re-enable after macOS disables a slow tap.
                    if raw == 0xFFFFFFFE || raw == 0xFFFFFFFF {
                        return Some(event.to_owned());
                    }
                    let f = event.get_flags();
                    let code = event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE) as u32;
                    match etype {
                        CGEventType::FlagsChanged => {
                            on_mods(Mods {
                                ctrl: f.contains(CGEventFlags::CGEventFlagControl),
                                alt: f.contains(CGEventFlags::CGEventFlagAlternate),
                                shift: f.contains(CGEventFlags::CGEventFlagShift),
                                meta: f.contains(CGEventFlags::CGEventFlagCommand),
                                // Arrow keys also set the Fn flag; only the real Fn key (63) counts.
                                fn_key: f.contains(CGEventFlags::CGEventFlagSecondaryFn) && (code == 63 || code == 179 || CORE.lock().mods.fn_key),
                            });
                            Some(event.to_owned())
                        }
                        CGEventType::KeyDown | CGEventType::KeyUp => {
                            let down = matches!(etype, CGEventType::KeyDown);
                            if on_key(code, down, || key_label(code), code == 53) {
                                None
                            } else {
                                Some(event.to_owned())
                            }
                        }
                        _ => Some(event.to_owned()),
                    }
                },
            );
            match tap {
                Ok(tap) => unsafe {
                    let source = tap.mach_port.create_runloop_source(0).expect("runloop source");
                    CFRunLoop::get_current().add_source(&source, kCFRunLoopCommonModes);
                    tap.enable();
                    CFRunLoop::run_current();
                },
                Err(_) => {
                    // No Accessibility / Input Monitoring permission yet. Try again shortly.
                    std::thread::sleep(std::time::Duration::from_secs(2));
                }
            }
        }
    }
}

pub fn has_permission() -> bool {
    platform::has_permission()
}

#[cfg(windows)]
pub use platform::PASTE_MARK;
