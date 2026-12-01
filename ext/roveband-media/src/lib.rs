//! Roveband's background audio, imported from `roveband-media`. NSH's `AudioPlayer` plays the stream; this module
//! gives it what a radio app needs around it on the platform: the playback audio session (so iOS keeps playing in
//! the background), interruptions (a call, Siri) and unplugged headphones as events, and the lock screen's and
//! Control Center's Now Playing with their remote commands. It also shows the stream as a Live Activity (iOS 16.2+),
//! finds the device's approximate location (iOS and Android) and lets the phones quit from the background once an
//! update is ready. Calls a platform has no part for do nothing there.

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
    /// The station's cover as PNG, for the lock screen, Control Center and the notification.
    pub artwork: Option<Vec<u8>>,
}

/// What the Live Activity shows (iOS 16.2+): the lock screen's card and the Dynamic Island.
#[derive(Debug, Clone, Default, PartialEq, JsObject)]
pub struct LiveActivity {
    /// The station's name.
    pub name: String,
    /// Its city and country, in the app's language.
    pub place: String,
    /// The track the station names, when it does.
    pub track: Option<String>,
    /// "onAir", "waiting" (connecting, reconnecting, buffering), "error" or "paused".
    pub state: String,
    /// The state in the app's language.
    pub label: String,
    /// The station's cover colors (`#rrggbb`).
    pub paper: String,
    pub ink: String,
    pub highlight: String,
}

/// Where the device is, to about a kilometre.
#[derive(Debug, Clone, Default, PartialEq, JsObject)]
pub struct Place {
    pub lat: f64,
    pub lon: f64,
    /// The radius of uncertainty, in metres.
    pub accuracy: f64,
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

    /// The device's approximate location, asking for the permission the first time. Null when it is refused, location
    /// is off, no fix is known, or the platform gives none here (macOS, which the app locates by its network instead).
    pub async fn locate() -> Option<Place> {
        #[cfg(target_os = "ios")]
        {
            let answer = match run_on_main_thread(apple::locate).await {
                Ok(answer) => answer,
                Err(error) => {
                    log::warn!("media locate: {error}");
                    return None;
                }
            };
            return answer.await.ok().flatten();
        }
        #[cfg(target_os = "android")]
        return android::locate().await;
        #[allow(unreachable_code)]
        None
    }

    /// Quits the app. The app calls it only from the background with nothing playing, where the system ends apps
    /// anyway, so the next open runs a downloaded package; on Android closing the activity would leave the process
    /// (and its old package) running. Elsewhere it does nothing.
    pub fn quit() {
        // An activity outlives its app: the island would go on showing a stream that is gone.
        #[cfg(target_os = "ios")]
        apple::end_activity(0.0);
        #[cfg(any(target_os = "ios", target_os = "android"))]
        std::process::exit(0);
    }

    /// Shows the stream as a Live Activity: starts it, or updates the one shown. iOS 16.2 and later; elsewhere, or
    /// with Live Activities turned off, it does nothing.
    pub fn show_activity(activity: LiveActivity) {
        #[cfg(target_os = "ios")]
        apple::show_activity(&activity);
        #[cfg(not(target_os = "ios"))]
        let _ = activity;
    }

    /// Ends the Live Activity, its last state staying `linger` seconds (0: gone at once).
    pub fn end_activity(linger: f64) {
        #[cfg(target_os = "ios")]
        std::thread::spawn(move || apple::end_activity(linger));
        #[cfg(not(target_os = "ios"))]
        let _ = linger;
    }

    /// Whether `quit` ends the app here. iOS shells of 1.1.20 quit without having this.
    pub fn can_quit() -> bool {
        cfg!(any(target_os = "ios", target_os = "android"))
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
