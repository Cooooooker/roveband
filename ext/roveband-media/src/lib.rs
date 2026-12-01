//! Roveband's background audio, imported from `roveband-media`. NSH's `AudioPlayer` plays the stream; this module
//! gives it what a radio app needs around it on the platform: the playback audio session (so iOS keeps playing in
//! the background), interruptions (a call, Siri) and unplugged headphones as events, and the lock screen's and
//! Control Center's Now Playing with their remote commands. Elsewhere its calls do nothing.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use nsh_core::prelude::*;
use tokio::sync::mpsc;

#[cfg(target_os = "android")]
mod android;
#[cfg(any(target_os = "ios", target_os = "macos"))]
mod apple;

/// What `Media.on` listens to.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PropEnum)]
pub enum MediaTopic {
    /// A remote command: the lock screen, Control Center, headphones' buttons or media keys.
    #[default]
    Command,
    /// Another app or the system took the audio (a call, Siri, an alarm), or gave it back.
    Interruption,
    /// The audio output went away (headphones unplugged, a Bluetooth device disconnected).
    Unplugged,
}

/// An event `Media.on` reports.
#[derive(Debug, Clone, Default, PartialEq, JsObject)]
pub struct MediaEvent {
    /// For `command`: `"play"`, `"pause"`, `"toggle"`, `"next"` or `"previous"`.
    pub command: Option<String>,
    /// For `interruption`: true when it begins, false when it ends.
    pub began: Option<bool>,
    /// For an interruption that ended: whether the system says playback may resume (a call that ended, not another
    /// app that started playing).
    pub should_resume: Option<bool>,
}

/// What the lock screen and Control Center show.
#[derive(Debug, Clone, Default, PartialEq, JsObject)]
pub struct NowPlaying {
    /// The first line: the track when the station names it, else the station.
    pub title: String,
    /// The second line: the station when the title is a track.
    pub artist: Option<String>,
    /// Whether it plays (the play / pause button follows it).
    pub playing: bool,
}

static LISTENERS: Mutex<Vec<(u64, MediaTopic, mpsc::UnboundedSender<MediaEvent>)>> = Mutex::new(Vec::new());
static NEXT_LISTENER: AtomicU64 = AtomicU64::new(1);

/// Hands `event` to the listeners of `topic`; from any thread (an Objective-C block, a JNI call).
#[allow(dead_code)]
pub(crate) fn emit(topic: MediaTopic, event: MediaEvent) {
    let mut listeners = LISTENERS.lock().unwrap_or_else(|e| e.into_inner());
    listeners.retain(|(_, t, tx)| *t != topic || tx.send(event.clone()).is_ok());
}

/// Background audio, interruptions and Now Playing.
#[module]
pub struct Media;

#[module]
impl Media {
    /// Takes the playback audio session, before a stream plays: iOS then keeps playing in the background and others'
    /// audio pauses. Remote commands start reaching `on("command")`.
    pub async fn activate() {
        #[cfg(any(target_os = "ios", target_os = "macos"))]
        if let Err(error) = run_on_main_thread(apple::activate).await {
            log::warn!("media activate: {error}");
        }
    }

    /// Shows `info` on the lock screen and in Control Center (on Android, in the media notification, whose service
    /// keeps the app playing in the background while it plays).
    pub async fn update(info: NowPlaying) {
        #[cfg(any(target_os = "ios", target_os = "macos"))]
        if let Err(error) = run_on_main_thread(move || apple::now_playing(&info)).await {
            log::warn!("media update: {error}");
        }
        #[cfg(target_os = "android")]
        android::update(&info);
        #[cfg(not(any(target_os = "ios", target_os = "macos", target_os = "android")))]
        let _ = info;
    }

    /// Gives the audio session back once playback stopped, telling the apps it interrupted that they may play again,
    /// and clears Now Playing.
    pub async fn deactivate() {
        #[cfg(any(target_os = "ios", target_os = "macos"))]
        if let Err(error) = run_on_main_thread(apple::deactivate).await {
            log::warn!("media deactivate: {error}");
        }
        #[cfg(target_os = "android")]
        android::stop();
    }

    /// Listens to `topic`. Returns a function that stops listening.
    pub fn on(topic: MediaTopic, listener: Callback<MediaEvent>, cx: CallCx<'_>) -> Stop {
        let id = NEXT_LISTENER.fetch_add(1, Ordering::Relaxed);
        let (tx, mut rx) = mpsc::unbounded_channel();
        LISTENERS.lock().unwrap_or_else(|e| e.into_inner()).push((id, topic, tx));
        cx.start(async move {
            while let Some(event) = rx.recv().await {
                listener.post(event);
            }
        });
        // Dropping the sender ends the task above.
        Stop::new(move || LISTENERS.lock().unwrap_or_else(|e| e.into_inner()).retain(|(i, _, _)| *i != id))
    }
}

/// What `App.tsx` imports from `roveband-media`.
#[native_module("roveband-media")]
fn native(registry: &mut Registry) {
    registry.module::<Media>();
    #[cfg(any(target_os = "ios", target_os = "macos"))]
    apple::install();
}
