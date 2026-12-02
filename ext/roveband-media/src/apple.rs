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
    static MPMediaItemPropertyArtwork: &'static NSString;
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

/// The playback category, set and activated. Set again on each play: NSH's `Sound` (the tuning clicks) or `<Video>`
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
        if let Some(art) = info.artwork.as_deref().and_then(artwork) {
            put(MPMediaItemPropertyArtwork, &art);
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

/// `CGSize` (`NSSize` on macOS).
#[repr(C)]
#[derive(Clone, Copy)]
struct Size {
    width: f64,
    height: f64,
}

// SAFETY: `CGSize` is two doubles, width then height.
unsafe impl objc2::Encode for Size {
    const ENCODING: objc2::Encoding = objc2::Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]);
}

/// The station's cover for Now Playing, made once per image (Now Playing updates with every track).
fn artwork(png: &[u8]) -> Option<Retained<AnyObject>> {
    use std::cell::RefCell;
    use std::hash::{DefaultHasher, Hash, Hasher};
    thread_local! {
        static LAST: RefCell<Option<(u64, Retained<AnyObject>)>> = const { RefCell::new(None) };
    }
    let mut hasher = DefaultHasher::new();
    png.hash(&mut hasher);
    let key = hasher.finish();
    if let Some(art) = LAST.with(|last| last.borrow().as_ref().filter(|(k, _)| *k == key).map(|(_, art)| art.clone())) {
        return Some(art);
    }
    let image_class = if cfg!(target_os = "macos") { c"NSImage" } else { c"UIImage" };
    let (data, image, artwork) = (class(c"NSData")?, class(image_class)?, class(c"MPMediaItemArtwork")?);
    // SAFETY: Foundation's, UIKit's or AppKit's, and MediaPlayer's documented API; the handler keeps the image it
    // hands back.
    let art = unsafe {
        let bytes: Retained<AnyObject> =
            msg_send![data, dataWithBytes: png.as_ptr().cast::<std::ffi::c_void>(), length: png.len()];
        let blank_image: objc2::rc::Allocated<AnyObject> = msg_send![image, alloc];
        let picture: Option<Retained<AnyObject>> = msg_send![blank_image, initWithData: &*bytes];
        let picture = picture?;
        let size: Size = msg_send![&picture, size];
        let handler = RcBlock::new(move |_: Size| -> *mut AnyObject { Retained::as_ptr(&picture).cast_mut() });
        let blank: objc2::rc::Allocated<AnyObject> = msg_send![artwork, alloc];
        let art: Retained<AnyObject> = msg_send![blank, initWithBoundsSize: size, requestHandler: &*handler];
        art
    };
    LAST.with(|last| *last.borrow_mut() = Some((key, art.clone())));
    Some(art)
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

#[cfg(target_os = "ios")]
pub(crate) use location::locate;

/// iOS's location, for the station nearest to the listener: a reduced-accuracy fix through `CLLocationManager`,
/// after the system's prompt the first time. All on the main thread, where the manager calls its delegate.
#[cfg(target_os = "ios")]
mod location {
    use std::cell::RefCell;
    use std::sync::Mutex;

    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject, NSObject, NSObjectProtocol};
    use objc2::{Encode, Encoding, MainThreadMarker, MainThreadOnly, define_class, msg_send};
    use tokio::sync::oneshot;

    use crate::Place;

    #[link(name = "CoreLocation", kind = "framework")]
    unsafe extern "C" {}

    /// `CLLocationCoordinate2D`.
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Coordinate {
        latitude: f64,
        longitude: f64,
    }

    // SAFETY: `CLLocationCoordinate2D` is two doubles, latitude then longitude.
    unsafe impl Encode for Coordinate {
        const ENCODING: Encoding = Encoding::Struct("CLLocationCoordinate2D", &[f64::ENCODING, f64::ENCODING]);
    }

    /// `CLAuthorizationStatus`.
    const NOT_DETERMINED: i32 = 0;
    const RESTRICTED: i32 = 1;
    const DENIED: i32 = 2;
    /// `kCLLocationAccuracyKilometer`: a city is all the app needs, and it keeps the prompt's precise switch off.
    const KILOMETER: f64 = 1000.0;

    static WAITING: Mutex<Vec<oneshot::Sender<Option<Place>>>> = Mutex::new(Vec::new());

    thread_local! {
        static MANAGER: RefCell<Option<(Retained<AnyObject>, Retained<Delegate>)>> = const { RefCell::new(None) };
    }

    fn finish(place: Option<Place>) {
        for waiter in WAITING.lock().unwrap_or_else(|e| e.into_inner()).drain(..) {
            let _ = waiter.send(place.clone());
        }
    }

    define_class!(
        // SAFETY: NSObject has no subclassing requirements, and `Delegate` implements no `Drop`.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "RovebandLocationDelegate"]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        impl Delegate {
            #[unsafe(method(locationManager:didUpdateLocations:))]
            fn did_update(&self, _manager: &AnyObject, locations: &AnyObject) {
                // SAFETY: the manager hands a non-empty NSArray of CLLocation.
                let place = unsafe {
                    let last: Option<Retained<AnyObject>> = msg_send![locations, lastObject];
                    last.map(|fix| {
                        let at: Coordinate = msg_send![&fix, coordinate];
                        let accuracy: f64 = msg_send![&fix, horizontalAccuracy];
                        Place { lat: at.latitude, lon: at.longitude, accuracy }
                    })
                };
                finish(place);
            }

            #[unsafe(method(locationManager:didFailWithError:))]
            fn did_fail(&self, _manager: &AnyObject, _error: &AnyObject) {
                finish(None);
            }

            #[unsafe(method(locationManagerDidChangeAuthorization:))]
            fn did_change(&self, manager: &AnyObject) {
                follow(manager);
            }
        }
    );

    /// Moves a waiting request on: asks for the permission, gives up when refused, or asks for one fix.
    fn follow(manager: &AnyObject) {
        if WAITING.lock().unwrap_or_else(|e| e.into_inner()).is_empty() {
            return;
        }
        // SAFETY: CLLocationManager's documented API (iOS 14+).
        unsafe {
            let status: i32 = msg_send![manager, authorizationStatus];
            match status {
                NOT_DETERMINED => {
                    let _: () = msg_send![manager, requestWhenInUseAuthorization];
                }
                RESTRICTED | DENIED => finish(None),
                _ => {
                    let _: () = msg_send![manager, requestLocation];
                }
            }
        }
    }

    /// Starts a request; the receiver gets the place, or None.
    pub(crate) fn locate() -> oneshot::Receiver<Option<Place>> {
        let (waiter, answer) = oneshot::channel();
        WAITING.lock().unwrap_or_else(|e| e.into_inner()).push(waiter);
        let (Some(mtm), Some(class)) = (MainThreadMarker::new(), AnyClass::get(c"CLLocationManager")) else {
            finish(None);
            return answer;
        };
        MANAGER.with(|slot| {
            let mut slot = slot.borrow_mut();
            let (manager, _) = slot.get_or_insert_with(|| {
                let delegate = Delegate::alloc(mtm).set_ivars(());
                // SAFETY: CLLocationManager's and NSObject's documented API; the manager keeps a weak delegate,
                // which lives beside it here.
                unsafe {
                    let delegate: Retained<Delegate> = msg_send![super(delegate), init];
                    let manager: Retained<AnyObject> = msg_send![class, new];
                    let _: () = msg_send![&manager, setDesiredAccuracy: KILOMETER];
                    let _: () = msg_send![&manager, setDelegate: &*delegate];
                    (manager, delegate)
                }
            });
            follow(manager);
        });
        answer
    }
}

#[cfg(target_os = "ios")]
unsafe extern "C" {
    fn roveband_activity_update(json: *const std::ffi::c_char);
    fn roveband_activity_end(linger: f64);
}

/// Starts or updates the Live Activity (`swift/RovebandActivityBridge.swift`).
#[cfg(target_os = "ios")]
pub(crate) fn show_activity(activity: &crate::LiveActivity) {
    let mut json = String::from("{");
    let mut field = |key: &str, value: &str| {
        if json.len() > 1 {
            json.push(',');
        }
        json.push_str(&format!("\"{key}\":{}", quoted(value)));
    };
    field("name", &activity.name);
    field("place", &activity.place);
    if let Some(track) = &activity.track {
        field("track", track);
    }
    field("state", &activity.state);
    field("label", &activity.label);
    field("paper", &activity.paper);
    field("ink", &activity.ink);
    field("highlight", &activity.highlight);
    json.push('}');
    let Ok(json) = std::ffi::CString::new(json) else { return };
    // SAFETY: the bridge reads the NUL-terminated string during the call only.
    unsafe { roveband_activity_update(json.as_ptr()) }
}

/// Ends the Live Activity, waiting up to two seconds for ActivityKit.
#[cfg(target_os = "ios")]
pub(crate) fn end_activity(linger: f64) {
    // SAFETY: a plain C call into the bridge.
    unsafe { roveband_activity_end(linger) }
}

/// `value` as a JSON string.
#[cfg(target_os = "ios")]
fn quoted(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for c in value.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
