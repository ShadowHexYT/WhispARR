//! Types text into the focused app: put it on the clipboard, press paste, put the old clipboard back.

use std::time::Duration;

pub struct ActiveApp {
    pub name: String,
    pub window_id: String,
    pub pid: u64,
}

pub fn active_app() -> Option<ActiveApp> {
    let w = active_win_pos_rs::get_active_window().ok()?;
    let name = if w.app_name.is_empty() {
        w.process_path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default()
    } else {
        w.app_name
    };
    Some(ActiveApp { name, window_id: w.window_id, pid: w.process_id })
}

/// Waits until the user lets go of modifier keys, so Ctrl+V isn't read as Ctrl+Win+V.
fn wait_for_modifiers_released() {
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

/// Returns true when the text was pasted, false when it was only left on the clipboard.
pub fn paste(text: &str, keep_in_clipboard: bool, allow_history: bool) -> Result<bool, String> {
    let previous = if keep_in_clipboard { None } else { arboard::Clipboard::new().ok().and_then(|mut c| c.get_text().ok()) };
    set_clipboard(text, allow_history)?;
    wait_for_modifiers_released();
    std::thread::sleep(Duration::from_millis(30));
    send_paste_keys()?;
    if let Some(prev) = previous {
        // Give the target app time to read the clipboard before restoring it.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(450));
            let _ = set_clipboard(&prev, false);
        });
    }
    Ok(true)
}

#[cfg(windows)]
fn send_paste_keys() -> Result<(), String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let key = |vk: u16, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: crate::hotkey::PASTE_MARK },
        },
    };
    let inputs = [key(0x11, false), key(0x56, false), key(0x56, true), key(0x11, true)];
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() {
        Ok(())
    } else {
        Err("Windows blocked the paste keystroke".into())
    }
}

#[cfg(target_os = "macos")]
fn send_paste_keys() -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags, CGEventTapLocation};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    let src = CGEventSource::new(CGEventSourceStateID::HIDSystemState).map_err(|_| "No event source")?;
    let down = CGEvent::new_keyboard_event(src.clone(), 9, true).map_err(|_| "No key event")?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    let up = CGEvent::new_keyboard_event(src, 9, false).map_err(|_| "No key event")?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    down.post(CGEventTapLocation::HID);
    up.post(CGEventTapLocation::HID);
    Ok(())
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
