package com.roveband.media;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

/**
 * Keeps Roveband playing in the background (a foreground service of type mediaPlayback) and gives it a media
 * session: the notification's and the lock screen's controls, headphone buttons, and "audio becoming noisy" when
 * headphones are unplugged. NSH's player plays the stream; this only reports what the listener asks for, through
 * {@link #onMediaEvent}, to roveband-media's Rust. Platform APIs only: NSH packages no AndroidX.
 */
public final class PlaybackService extends Service {
    /** Hands "play", "pause", "toggle", "next", "previous" or "unplugged" to the app (Rust, roveband-media). */
    static native void onMediaEvent(String event);

    private static final String CHANNEL = "playback";
    private static final int NOTIFICATION = 1;

    private MediaSession session;
    private boolean noisyRegistered;
    /** The station's cover, kept between updates (the app sends it with each one). */
    private Bitmap artwork;

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) send("unplugged");
        }
    };

    private static void send(String event) {
        try {
            onMediaEvent(event);
        } catch (UnsatisfiedLinkError e) {
            // The app's library is not loaded (the process restarted the service alone): nothing to tell.
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null && manager.getNotificationChannel(CHANNEL) == null) {
            // The app's name is a plain string in an NSH package, not a resource: read it through the package manager.
            CharSequence name = getPackageManager().getApplicationLabel(getApplicationInfo());
            NotificationChannel channel = new NotificationChannel(CHANNEL, name, NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        session = new MediaSession(this, "Roveband");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { send("play"); }
            @Override public void onPause() { send("pause"); }
            @Override public void onStop() { send("pause"); }
            @Override public void onSkipToNext() { send("next"); }
            @Override public void onSkipToPrevious() { send("previous"); }
        });
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (action == null) action = "";
        switch (action) {
            case "update":
                byte[] art = intent.getByteArrayExtra("artwork");
                if (art != null) artwork = BitmapFactory.decodeByteArray(art, 0, art.length);
                update(intent.getStringExtra("title"), intent.getStringExtra("artist"), intent.getBooleanExtra("playing", false));
                break;
            case "stop":
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                break;
            case "previous":
            case "toggle":
            case "next":
                send(action);
                break;
            default:
                break;
        }
        return START_NOT_STICKY;
    }

    private PendingIntent actionIntent(String action, int code) {
        Intent intent = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, code, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void update(String title, String artist, boolean playing) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist);
        // The station's cover: the lock screen and the media controls show the session's art.
        if (artwork != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork).putBitmap(MediaMetadata.METADATA_KEY_ART, artwork);
        session.setMetadata(metadata.build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
                .build());

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent open = launch == null ? null : PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder = new Notification.Builder(this, CHANNEL);
        if (artwork != null) builder.setLargeIcon(artwork);
        Notification notification = builder
                .setSmallIcon(getApplicationInfo().icon)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(open)
                .setOngoing(playing)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", actionIntent("previous", 1)).build())
                .addAction(new Notification.Action.Builder(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Play", actionIntent("toggle", 2)).build())
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", actionIntent("next", 3)).build())
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
                .build();

        if (playing) {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTIFICATION, notification);
            if (!noisyRegistered) {
                IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
                if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, filter, Context.RECEIVER_NOT_EXPORTED);
                else registerReceiver(noisy, filter);
                noisyRegistered = true;
            }
        } else {
            // Paused: no longer in the foreground, so the system may stop it and the listener can swipe it away; the
            // notification stays to play again from.
            stopForeground(STOP_FOREGROUND_DETACH);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.notify(NOTIFICATION, notification);
        }
    }

    @Override
    public void onDestroy() {
        if (noisyRegistered) unregisterReceiver(noisy);
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
