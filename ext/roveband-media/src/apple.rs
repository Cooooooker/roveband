//! iOS and macOS: the audio session (iOS only; macOS has none), its interruption and route-change notifications,
//! `MPNowPlayingInfoCenter` and `MPRemoteCommandCenter`. Classes are messaged dynamically, as NSH's own AVFoundation
//! code does. Everything here runs on the main thread.

use std::ptr::NonNull;
use std::sync::Once;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2::{msg_send, sel};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSOperationQueue, NSString};

use crate::{MediaEvent, MediaTopic, NowPlaying, emit};

#[link(name = "AVFoundation", kind = "framework")]
unsafe extern "C" {}

#[link(name = "MediaPlayer", kind = "framework")]
unsafe extern "C" {
    static MPMediaItemPropertyTitle: &'static NSString;
    static MPMediaItemPropertyArtist: &'static NSString;
    static MPNowPlayingInfoPropertyIsLiveStream: &'static NSString;
    static MPNowPlayingInfoPropertyPlaybackRate: &'static NSString;
}

/// `AVAudioSessionInterruptionTypeBegan`.
const INTERRUPTION_BEGAN: usize = 1;
/// `AVAudioSessionInterruptionOptionShouldResume`.
const SHOULD_RESUME: usize = 1;
/// `AVAudioSessionRouteChangeReasonOldDeviceUnavailable`: headphones unplugged, Bluetooth gone.
const OLD_DEVICE_UNAVAILABLE: usize = 2;
/// `AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation`.
const NOTIFY_OTHERS: usize = 1;
/// `MPRemoteCommandHandlerStatusSuccess`.
const HANDLED: isize = 0;

fn class(name: &std::ffi::CStr) -> Option<&'static AnyClass> {
    AnyClass::get(name)
}

/// The shared `AVAudioSession`; none on macOS.
fn session() -> Option<Retained<AnyObject>> {
    let cls = class(c"AVAudioSession")?;
    // SAFETY: AVAudioSession's documented API.
    Some(unsafe { msg_send![cls, sharedInstance] })
}

/// The playback category, set and activated. Set again on each play: NSH's `Sound` (unused here) or `<Video>`
/// would change it.
pub(crate) fn activate() {
    let Some(session) = session() else { return };
    // The category's and mode's values are their names.
    let category = NSString::from_str("AVAudioSessionCategoryPlayback");
    let mode = NSString::from_str("AVAudioSessionModeDefault");
    // SAFETY: AVAudioSession's documented API; errors are reported through the out pointer and logged.
    unsafe {
        let mut error: *mut AnyObject = std::ptr::null_mut();
        let set: Bool = msg_send![&session, setCategory: &*category, mode: &*mode, options: 0usize, error: &mut error];
        if !set.as_bool() {
            log::warn!("cannot set the playback audio session");
        }
        let mut error: *mut AnyObject = std::ptr::null_mut();
        let active: Bool = msg_send![&session, setActive: Bool::YES, error: &mut error];
        if !active.as_bool() {
            log::warn!("cannot activate the audio session");
        }
    }
}

/// Lets the session go so the apps it interrupted may play again, and clears Now Playing.
pub(crate) fn deactivate() {
    if let Some(session) = session() {
        // SAFETY: AVAudioSession's documented API.
        unsafe {
            let mut error: *mut AnyObject = std::ptr::null_mut();
            let _: Bool = msg_send![&session, setActive: Bool::NO, withOptions: NOTIFY_OTHERS, error: &mut error];
        }
    }
    if let Some(center) = now_playing_center() {
        // SAFETY: MPNowPlayingInfoCenter's documented API; nil clears it.
        unsafe {
            let none: Option<&AnyObject> = None;
            let _: () = msg_send![&center, setNowPlayingInfo: none];
        }
    }
}

fn now_playing_center() -> Option<Retained<AnyObject>> {
    let cls = class(c"MPNowPlayingInfoCenter")?;
    // SAFETY: MPNowPlayingInfoCenter's documented API.
    Some(unsafe { msg_send![cls, defaultCenter] })
}

/// The lock screen's and Control Center's Now Playing: a live stream, no duration, the rate saying whether it plays.
pub(crate) fn now_playing(info: &NowPlaying) {
    let (Some(center), Some(dictionary), Some(number)) =
        (now_playing_center(), class(c"NSMutableDictionary"), class(c"NSNumber"))
    else {
        return;
    };
    // SAFETY: Foundation's and MediaPlayer's documented API; the keys are MediaPlayer's exported constants.
    unsafe {
        let info_dict: Retained<AnyObject> = msg_send![dictionary, dictionary];
        let put = |key: &NSString, value: &AnyObject| {
            let _: () = msg_send![&info_dict, setObject: value, forKey: key];
        };
        put(MPMediaItemPropertyTitle, &NSString::from_str(&info.title));
        if let Some(artist) = &info.artist {
            put(MPMediaItemPropertyArtist, &NSString::from_str(artist));
        }
        let live: Retained<AnyObject> = msg_send![number, numberWithBool: Bool::YES];
        put(MPNowPlayingInfoPropertyIsLiveStream, &live);
        let rate: Retained<AnyObject> = msg_send![number, numberWithDouble: if info.playing { 1.0f64 } else { 0.0f64 }];
        put(MPNowPlayingInfoPropertyPlaybackRate, &rate);
        let _: () = msg_send![&center, setNowPlayingInfo: &*info_dict];
        // macOS shows Now Playing by its playback state (iOS by the session): 1 playing, 2 paused.
        let responds: Bool = msg_send![&center, respondsToSelector: sel!(setPlaybackState:)];
        if cfg!(target_os = "macos") && responds.as_bool() {
            let state: usize = if info.playing { 1 } else { 2 };
            let _: () = msg_send![&center, setPlaybackState: state];
        }
    }
}

/// A notification's `userInfo` number for `key`, 0 when absent.
fn info_number(notification: &NSNotification, key: &str) -> usize {
    let Some(info) = notification.userInfo() else { return 0 };
    let key = NSString::from_str(key);
    // SAFETY: NSDictionary's and NSNumber's documented API.
    unsafe {
        let value: Option<Retained<AnyObject>> = msg_send![&info, objectForKey: &*key];
        value.map(|v| msg_send![&v, unsignedIntegerValue]).unwrap_or(0)
    }
}

/// Observes the session's notifications and registers the remote commands, once per process (the module's setup
/// runs again on a development reload).
pub(crate) fn install() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        observe_session();
        register_commands();
    });
}

fn observe_session() {
    if class(c"AVAudioSession").is_none() {
        return;
    }
    let center = NSNotificationCenter::defaultCenter();
    let main = NSOperationQueue::mainQueue();
    // The notification names' and keys' values are their names.
    let interruption = RcBlock::new(|notification: NonNull<NSNotification>| {
        // SAFETY: the center hands a live notification for the block's call.
        let notification = unsafe { notification.as_ref() };
        let began = info_number(notification, "AVAudioSessionInterruptionTypeKey") == INTERRUPTION_BEGAN;
        let resume = info_number(notification, "AVAudioSessionInterruptionOptionKey") & SHOULD_RESUME != 0;
        emit(
            MediaTopic::Interruption,
            MediaEvent { began: Some(began), should_resume: (!began).then_some(resume), ..Default::default() },
        );
    });
    let route = RcBlock::new(|notification: NonNull<NSNotification>| {
        // SAFETY: as above.
        let notification = unsafe { notification.as_ref() };
        if info_number(notification, "AVAudioSessionRouteChangeReasonKey") == OLD_DEVICE_UNAVAILABLE {
            emit(MediaTopic::Unplugged, MediaEvent::default());
        }
    });
    // SAFETY: NSNotificationCenter's documented API. The observers live for the process: kept, never removed.
    unsafe {
        for (name, block) in [
            ("AVAudioSessionInterruptionNotification", &interruption),
            ("AVAudioSessionRouteChangeNotification", &route),
        ] {
            let observer = center.addObserverForName_object_queue_usingBlock(
                Some(&NSString::from_str(name)),
                None,
                Some(&main),
                block,
            );
            std::mem::forget(observer);
        }
    }
}

fn register_commands() {
    let Some(cls) = class(c"MPRemoteCommandCenter") else { return };
    // SAFETY: MPRemoteCommandCenter's documented API. Targets live for the process.
    unsafe {
        let center: Retained<AnyObject> = msg_send![cls, sharedCommandCenter];
        let commands: [(Retained<AnyObject>, &'static str); 5] = [
            (msg_send![&center, playCommand], "play"),
            (msg_send![&center, pauseCommand], "pause"),
            (msg_send![&center, togglePlayPauseCommand], "toggle"),
            (msg_send![&center, nextTrackCommand], "next"),
            (msg_send![&center, previousTrackCommand], "previous"),
        ];
        for (command, name) in commands {
            let _: () = msg_send![&command, setEnabled: Bool::YES];
            let handler = RcBlock::new(move |_event: NonNull<AnyObject>| -> isize {
                emit(MediaTopic::Command, MediaEvent { command: Some(name.to_owned()), ..Default::default() });
                HANDLED
            });
            let target: Retained<AnyObject> = msg_send![&command, addTargetWithHandler: &*handler];
            std::mem::forget(target);
        }
    }
}
