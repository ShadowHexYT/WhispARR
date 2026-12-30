//! Types text into the focused app: put it on the clipboard, press paste, put the old clipboard back.

use std::time::Duration;

pub struct ActiveApp {
    pub name: String,
    pub window_id: String,
    pub pid: u64,
    #[cfg(windows)]
    foreground: usize,
}

pub fn active_app() -> Option<ActiveApp> {
    #[cfg(windows)]
    let foreground = foreground_window()?;
    let w = active_win_pos_rs::get_active_window().ok()?;
    if w.process_id == 0 || w.window_id.trim().is_empty() || w.window_id == "0" {
        return None;
    }
    let name = if w.app_name.is_empty() {
        w.process_path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default()
    } else {
        w.app_name
    };
    #[cfg(windows)]
    if foreground_window() != Some(foreground) {
        return None;
    }
    Some(ActiveApp {
        name,
        window_id: w.window_id,
        pid: w.process_id,
        #[cfg(windows)]
        foreground,
    })
}

#[cfg(windows)]
fn foreground_window() -> Option<usize> {
    let hwnd = unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() };
    (!hwnd.0.is_null()).then_some(hwnd.0 as usize)
}

/// Waits until the user lets go of modifier keys, so Ctrl+V isn't read as Ctrl+Win+V.
fn wait_for_modifiers_released() {
    // A second push-to-talk can outlast the ordinary modifier timeout.
    while crate::hotkey::SWALLOW_ESC.load(std::sync::atomic::Ordering::Relaxed)
        && crate::hotkey::modifiers_held()
    {
        std::thread::sleep(Duration::from_millis(20));
    }
    for _ in 0..60 {
        if !crate::hotkey::modifiers_held() {
            return;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

pub fn set_clipboard(text: &str, allow_history: bool) -> Result<(), String> {
    let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        use arboard::SetExtWindows;
        if !allow_history {
            return cb.set().exclude_from_history().exclude_from_cloud().text(text).map_err(|e| e.to_string());
        }
    }
    let _ = allow_history;
    cb.set_text(text).map_err(|e| e.to_string())
}

fn focused(target: Option<&ActiveApp>) -> bool {
    matches!((target, active_app()), (Some(t), Some(now))
        if t.pid == now.pid && t.window_id == now.window_id)
}

// Capture the sequence while the clipboard is still exclusively open. On restore,
// compare under the same lock as the write, including after any open retries.
#[cfg(windows)]
mod clipboard {
    use clipboard_win::{raw, register_format, Clipboard};

    pub fn sequence() -> Option<u32> {
        raw::seq_num().map(|n| n.get())
    }

    pub fn write(text: &str, history: bool, expected: Option<u32>) -> Result<Option<u32>, String> {
        let mut attempts = 5;
        let _guard = loop {
            match Clipboard::new() {
                Ok(c) => break c,
                Err(e) if attempts == 0 => return Err(e.to_string()),
                Err(_) => {
                    attempts -= 1;
                    std::thread::sleep(super::Duration::from_millis(5));
                }
            }
        };
        if expected.is_some() && sequence() != expected {
            return Ok(None);
        }
        raw::set_string(text).map_err(|e| e.to_string())?;
        if !history {
            for name in ["CanUploadToCloudClipboard", "CanIncludeInClipboardHistory"] {
                let format = register_format(name).ok_or("Clipboard privacy format unavailable")?;
                raw::set_without_clear(format.get(), &0u32.to_ne_bytes()).map_err(|e| e.to_string())?;
            }
        }
        Ok(sequence())
    }
}

#[cfg(target_os = "macos")]
mod clipboard {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    use objc2_foundation::NSString;

    pub fn sequence() -> Option<isize> {
        Some(NSPasteboard::generalPasteboard().changeCount())
    }

    pub fn write(text: &str, _: bool, expected: Option<isize>) -> Result<Option<isize>, String> {
        let board = NSPasteboard::generalPasteboard();
        let string = NSString::from_str(text);
        if expected.is_some_and(|n| board.changeCount() != n) {
            return Ok(None);
        }
        // Use our ownership change, never a later sample from another writer.
        let count = board.clearContents();
        if !board.setString_forType(&string, unsafe { NSPasteboardTypeString }) {
            return Err("Could not write to the clipboard".into());
        }
        Ok(Some(count))
    }
}

/// Returns false when the text was only left on the clipboard.
pub fn paste(text: &str, target: Option<&ActiveApp>, keep: bool, history: bool) -> Result<bool, String> {
    if !focused(target) {
        set_clipboard(text, history)?;
        return Ok(false);
    }
    wait_for_modifiers_released();
    let previous = if keep { None } else { arboard::Clipboard::new().ok().and_then(|mut c| c.get_text().ok()) };
    let written = clipboard::write(text, history, None)?;
    std::thread::sleep(Duration::from_millis(30));
    if written.is_none() || clipboard::sequence() != written {
        return Err("Clipboard changed. Nothing was pasted".into());
    }
    if crate::hotkey::modifiers_held() || !send_paste_keys(target)? {
        return Ok(false);
    }
    // Stay on the serial worker until the receiving app has read the text.
    std::thread::sleep(Duration::from_millis(450));
    if let Some(prev) = previous {
        let _ = clipboard::write(&prev, false, written);
    }
    Ok(true)
}

#[cfg(windows)]
fn send_paste_keys(target: Option<&ActiveApp>) -> Result<bool, String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let key = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: crate::hotkey::PASTE_MARK },
        },
    };
    let inputs = [key(0x11, false), key(0x56, false), key(0x56, true), key(0x11, true)];
    // The metadata lookup can involve disk I/O. Sample the HWND again at dispatch.
    if !focused(target) || foreground_window() != target.map(|t| t.foreground) {
        return Ok(false);
    }
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() {
        Ok(true)
    } else {
        Err("Windows blocked the paste keystroke".into())
    }
}

#[cfg(target_os = "macos")]
fn send_paste_keys(target: Option<&ActiveApp>) -> Result<bool, String> {
    use core_graphics::event::{CGEvent, CGEventFlags, CGEventTapLocation};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    let src = CGEventSource::new(CGEventSourceStateID::HIDSystemState).map_err(|_| "No event source")?;
    let down = CGEvent::new_keyboard_event(src.clone(), 9, true).map_err(|_| "No key event")?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    let up = CGEvent::new_keyboard_event(src, 9, false).map_err(|_| "No key event")?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    if !focused(target) {
        return Ok(false);
    }
    down.post(CGEventTapLocation::HID);
    up.post(CGEventTapLocation::HID);
    Ok(true)
}

// ---------------------------------------------------------------- volume ducking

#[cfg(windows)]
pub mod duck {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::*;

    fn with_volume<R>(f: impl FnOnce(&IAudioEndpointVolume) -> windows::core::Result<R>) -> Option<R> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let dev = e.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
            let vol: IAudioEndpointVolume = dev.Activate(CLSCTX_ALL, None).ok()?;
            f(&vol).ok()
        }
    }

    pub fn get() -> Option<f32> {
        with_volume(|v| unsafe { v.GetMasterVolumeLevelScalar() })
    }

    pub fn set(level: f32) {
        let _ = with_volume(|v| unsafe { v.SetMasterVolumeLevelScalar(level.clamp(0.0, 1.0), std::ptr::null()) });
    }
}

#[cfg(target_os = "macos")]
pub mod duck {
    use std::process::Command;

    pub fn get() -> Option<f32> {
        let out = Command::new("osascript").args(["-e", "output volume of (get volume settings)"]).output().ok()?;
        String::from_utf8_lossy(&out.stdout).trim().parse::<f32>().ok().map(|v| v / 100.0)
    }

    pub fn set(level: f32) {
        let _ = Command::new("osascript")
            .args(["-e", &format!("set volume output volume {}", (level.clamp(0.0, 1.0) * 100.0).round())])
            .status();
    }
}
