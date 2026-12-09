//! The floating pill at the bottom of the screen. It's a transparent, never-focused window.
//! The window is bigger than the pill, so clicks pass through everywhere except the pill itself.

use parking_lot::Mutex;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

const W: f64 = 420.0;
const H: f64 = 120.0;

/// The pill's rectangle inside the window, in logical pixels, reported by the pill page.
static BOUNDS: Mutex<(f64, f64, f64, f64)> = Mutex::new((0.0, 0.0, 0.0, 0.0));
static PHASE: Mutex<&'static str> = Mutex::new("idle");

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "pill", WebviewUrl::App("pill.html".into()))
        .title("WhispARR")
        .inner_size(W, H)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible_on_all_workspaces(true)
        .visible(false)
        .build()?;
    let _ = w.set_ignore_cursor_events(true);
    position(app);
    Ok(())
}

pub fn set_bounds(x: f64, y: f64, w: f64, h: f64) {
    *BOUNDS.lock() = (x, y, w, h);
}

/// Puts the pill on the screen that has the mouse.
pub fn position(app: &AppHandle) {
    let Some(win) = app.get_webview_window("pill") else { return };
    let place = app.state::<Arc<crate::store::Store>>().settings().pill_position;
    let cursor = app.cursor_position().ok();
    let monitors = win.available_monitors().unwrap_or_default();
    let monitor = cursor
        .and_then(|c| {
            monitors.into_iter().find(|m| {
                let (p, s) = (m.position(), m.size());
                c.x >= p.x as f64 && c.x < (p.x + s.width as i32) as f64 && c.y >= p.y as f64 && c.y < (p.y + s.height as i32) as f64
            })
        })
        .or_else(|| win.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return };
    let scale = m.scale_factor();
    let area = m.work_area();
    let (ww, wh) = ((W * scale) as i32, (H * scale) as i32);
    let x = area.position.x + (area.size.width as i32 - ww) / 2;
    let y = if place == "top" { area.position.y + (8.0 * scale) as i32 } else { area.position.y + area.size.height as i32 - wh - (6.0 * scale) as i32 };
    let _ = win.set_size(LogicalSize::new(W, H));
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

pub fn on_phase(app: &AppHandle, phase: &'static str) {
    // "done" without a note means the text was typed: nothing left to show.
    let phase = if phase == "done" { "idle" } else { phase };
    let prev = std::mem::replace(&mut *PHASE.lock(), phase);
    if !is_shown(prev) && is_shown(phase) {
        position(app);
    }
    refresh_visibility(app);
    // Errors and notes fade out on their own.
    if phase == "error" || phase == "notice" {
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(2900));
            let mut p = PHASE.lock();
            if *p == phase {
                *p = "idle";
                drop(p);
                refresh_visibility(&app);
            }
        });
    }
}

/// The pill is only on screen while you're talking, plus a short note when something went wrong.
fn is_shown(phase: &str) -> bool {
    matches!(phase, "listening" | "handsfree" | "error" | "notice")
}

pub fn refresh_visibility(app: &AppHandle) {
    let Some(win) = app.get_webview_window("pill") else { return };
    let always = app.state::<Arc<crate::store::Store>>().settings().pill_always;
    let phase = *PHASE.lock();
    let show = always || is_shown(phase);
    if show {
        let _ = win.show();
    } else {
        // Let the pill play its exit animation first.
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(350));
            if !is_shown(*PHASE.lock()) && !app.state::<Arc<crate::store::Store>>().settings().pill_always {
                if let Some(w) = app.get_webview_window("pill") {
                    let _ = w.hide();
                }
            }
        });
    }
}

/// Lets clicks through the transparent part of the window.
pub fn start_hover_watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut ignoring = true;
        loop {
            std::thread::sleep(Duration::from_millis(50));
            let Some(win) = app.get_webview_window("pill") else { continue };
            if !win.is_visible().unwrap_or(false) {
                continue;
            }
            let (Ok(pos), Ok(cursor), Ok(scale)) = (win.outer_position(), app.cursor_position(), win.scale_factor()) else { continue };
            let (bx, by, bw, bh) = *BOUNDS.lock();
            let lx = (cursor.x - pos.x as f64) / scale;
            let ly = (cursor.y - pos.y as f64) / scale;
            let inside = bw > 0.0 && lx >= bx - 4.0 && lx <= bx + bw + 4.0 && ly >= by - 4.0 && ly <= by + bh + 4.0;
            if inside == ignoring {
                ignoring = !inside;
                let _ = win.set_ignore_cursor_events(ignoring);
            }
        }
    });
}
