//! Android: drives `com.roveband.media.PlaybackService` (android/src, shipped as android/media-glue.jar) with
//! intents, and hears its media session's buttons through a JNI native method. Audio focus is NSH's player's own.

use nsh::jni::JNIEnv;
use nsh::jni::objects::{JClass, JObject, JString, JValue};

use crate::{MediaEvent, MediaTopic, NowPlaying, emit};

const SERVICE: &str = "com.roveband.media.PlaybackService";

/// The service's button presses, the media session's commands and "unplugged".
#[unsafe(no_mangle)]
extern "system" fn Java_com_roveband_media_PlaybackService_onMediaEvent(
    mut env: JNIEnv<'_>,
    _: JClass<'_>,
    event: JString<'_>,
) {
    let event: String = env.get_string(&event).map(Into::into).unwrap_or_default();
    if event == "unplugged" {
        emit(MediaTopic::Unplugged, MediaEvent::default());
    } else {
        emit(MediaTopic::Command, MediaEvent { command: Some(event), ..Default::default() });
    }
}

/// The application context NSH keeps in `ndk-context`.
fn context<'a>() -> JObject<'a> {
    // SAFETY: NSH sets the application context before any extension code runs; it lives for the process.
    unsafe { JObject::from_raw(ndk_context::android_context().context().cast()) }
}

/// An intent for the service with `action`.
fn intent<'a>(env: &mut JNIEnv<'a>, action: &str) -> nsh::jni::errors::Result<JObject<'a>> {
    let ctx = context();
    let package = env.call_method(&ctx, "getPackageName", "()Ljava/lang/String;", &[])?.l()?;
    let intent = env.new_object("android/content/Intent", "()V", &[])?;
    // By name: a thread Rust attached finds only the system's classes, not the app's.
    let class = env.new_string(SERVICE)?;
    env.call_method(
        &intent,
        "setClassName",
        "(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;",
        &[JValue::Object(&package), JValue::Object(&class)],
    )?;
    let action = env.new_string(action)?;
    env.call_method(&intent, "setAction", "(Ljava/lang/String;)Landroid/content/Intent;", &[JValue::Object(&action)])?;
    Ok(intent)
}

fn put_string(env: &mut JNIEnv<'_>, intent: &JObject<'_>, key: &str, value: &str) -> nsh::jni::errors::Result<()> {
    let key = env.new_string(key)?;
    let value = env.new_string(value)?;
    env.call_method(
        intent,
        "putExtra",
        "(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;",
        &[JValue::Object(&key), JValue::Object(&value)],
    )?;
    Ok(())
}

/// Shows `info` in the notification; playing, the service runs in the foreground so the process keeps playing.
/// Android 12+ starts a foreground service only while the app is visible: a play started in front does it.
pub(crate) fn update(info: &NowPlaying) {
    let result = nsh::with_env(|env| {
        let intent = intent(env, "update")?;
        put_string(env, &intent, "title", &info.title)?;
        put_string(env, &intent, "artist", info.artist.as_deref().unwrap_or(""))?;
        let key = env.new_string("playing")?;
        env.call_method(
            &intent,
            "putExtra",
            "(Ljava/lang/String;Z)Landroid/content/Intent;",
            &[JValue::Object(&key), JValue::Bool(info.playing.into())],
        )?;
        if let Some(png) = &info.artwork {
            let key = env.new_string("artwork")?;
            let bytes = env.byte_array_from_slice(png)?;
            env.call_method(
                &intent,
                "putExtra",
                "(Ljava/lang/String;[B)Landroid/content/Intent;",
                &[JValue::Object(&key), JValue::Object(&bytes)],
            )?;
        }
        let start = if info.playing { "startForegroundService" } else { "startService" };
        env.call_method(
            context(),
            start,
            "(Landroid/content/Intent;)Landroid/content/ComponentName;",
            &[JValue::Object(&intent)],
        )?;
        Ok(())
    });
    if let Err(error) = result {
        log::warn!("media service update: {error}");
    }
}

/// Stops the service and removes its notification.
pub(crate) fn stop() {
    let result = nsh::with_env(|env| {
        let intent = intent(env, "stop")?;
        env.call_method(
            context(),
            "startService",
            "(Landroid/content/Intent;)Landroid/content/ComponentName;",
            &[JValue::Object(&intent)],
        )?;
        Ok(())
    });
    if let Err(error) = result {
        log::warn!("media service stop: {error}");
    }
}

/// The latest fix Android kept, after asking for approximate location the first time: the network's first (quick,
/// to a city block), then any other provider's. None when refused or nothing is known; the app falls back to its
/// network's location then.
pub(crate) async fn locate() -> Option<crate::Place> {
    use nsh::permissions::{self, Permission};
    let answers = permissions::request(&["android.permission.ACCESS_COARSE_LOCATION"]).await.ok()?;
    if answers.first() != Some(&Permission::Granted) {
        return None;
    }
    nsh::with_env(|env| {
        let name = env.new_string("location")?;
        let manager = env
            .call_method(
                context(),
                "getSystemService",
                "(Ljava/lang/String;)Ljava/lang/Object;",
                &[JValue::Object(&name)],
            )?
            .l()?;
        for provider in ["network", "fused", "passive"] {
            let provider = env.new_string(provider)?;
            let fix = env.call_method(
                &manager,
                "getLastKnownLocation",
                "(Ljava/lang/String;)Landroid/location/Location;",
                &[JValue::Object(&provider)],
            );
            // An unknown provider ("fused" before Android 12) throws.
            let fix = match fix {
                Ok(fix) => fix.l()?,
                Err(_) => {
                    env.exception_clear()?;
                    continue;
                }
            };
            if fix.is_null() {
                continue;
            }
            let lat = env.call_method(&fix, "getLatitude", "()D", &[])?.d()?;
            let lon = env.call_method(&fix, "getLongitude", "()D", &[])?.d()?;
            let accuracy = env.call_method(&fix, "getAccuracy", "()F", &[])?.f()? as f64;
            return Ok(Some(crate::Place { lat, lon, accuracy }));
        }
        Ok(None)
    })
    .ok()
    .flatten()
}
