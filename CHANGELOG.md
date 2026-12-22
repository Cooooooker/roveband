# Changelog

All notable changes to Roveband. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
project uses [Semantic Versioning](https://semver.org/). Installer versions (shells) and OTA code packages share one
build counter; OTA releases are signed packages served from a static update feed.

The in-app notes for each version live in `release-notes.json`.

## 1.2.2 - 2026-12-22 · OTA build 148 · macOS, Android and iOS installers

### Changed
- NSH 0.10.1, from 0.7.2: pages draw faster. Its OTA packages need a 0.10.1 runtime, so 1.2.1 and older installers
  are not offered 1.2.2 and need the new installer.
- The weather sky renders at half resolution, a quarter of the pixels, and looks the same.

### Fixed
- On iPhone, swiping Roveband away ends its Live Activity; a paused or failed stream's card leaves on the system's
  own timer instead of a JS one that stopped while iOS suspended the app.
- The iOS device package links clang's runtime, which the Live Activity's `#available` checks call.

### Installers
- macOS (universal, Developer ID, notarized) and Android installers of 1.2.2 on the Releases page; iOS on TestFlight.

## 1.2.1 - 2026-12-03 · OTA build 147 · macOS and Android installers

### Changed
- One 16-point margin on phones: the header, panels, the station's card, the player capsule and the tab bar share
  both edges.
- World's time band has no "All" pill: pressing the chosen country again goes back to every country, as does an
  "All" button beside the list's title.

### Fixed
- The phone's station card grows upward at once and its neighbors rise in; a frame animation stretched it downward
  first. Its toggle is drawn 28 tall, so less room is left under it.
- The time band's labels are measured generously: neighbors such as Spain and Germany no longer overlap.
- Navigation items, rows and sky windows keep their hover styles: switching them with the selection left a stale
  wash on the item left.

### Installers
- macOS (universal, Developer ID, notarized) and Android installers of 1.2.1 on the Releases page.

## 1.2.0 - 2026-12-03 · OTA build 146

### Changed
- Phones take the night sail too (DESIGN.md, Phone layout): every page draws one header (a mono eyebrow, the title,
  its search and actions as glass buttons); Discover's title is the city, the globe takes the screen's width and the
  station's card at the foot opens upward into the neighboring channels. The player is a glass capsule above the tab
  bar, its cover turning as a record while sound plays, instead of the folding disc.
- World chooses a country on the time band, which scrolls sideways on phones and opens on the tuned station;
  Favorites are the sky windows, History the star chart over the listens by day, Settings glass cards with
  appearance previews; the player sheet turns the cover as a record.
- Content panels on phones take the blurred fill, not Liquid Glass, whose lens refracted the page's title into
  their edges; the tab bar, the capsule and round buttons keep the glass.

### Fixed
- The desktop globe starts under the city's header as it lays out: a larger window grew it into the place line.
- The time band and the favorites' windows ran their own minute timers in the background; they read the shared
  clock, which rests there.

### Performance
- The desktop's weather sky stays over the globe's column. With fixed weather on macOS, Discover measured about
  5% CPU on 1.1.34 and about 6% now (rain about 14.5% and 15.5%); on the iPhone 17 Pro simulator Discover, rain and
  Settings stayed within half a point of 1.1.34. GPU on a device is still to measure.

## 1.1.35 - 2026-12-03 · OTA build 145

### Changed
- The desktop is a night sky ("night sail", DESIGN.md): no drawn title bar or sidebar; a navigation capsule and the
  player capsule float as Liquid Glass (macOS 26; a blurred fill on earlier systems). Every page shares one grid and
  a mono eyebrow over its title.
- Discover gives the globe the window under the city's display title, with the station's card beside it (its state,
  what it plays now, the neighboring channels and their distance). World chooses a country on a time band shaded by
  where it is day, dusk and night now. Favorites are windows on each city's sky (local time, the sun's height, the
  weather), earliest morning first. History is a polar star chart of the listens beside the list by day. Settings
  takes two columns of cards with appearance previews; Player turns the cover as a record while sound plays.
- The live spectrum stays on Player only, so the player capsule keeps 1.1.34's saving. Phones are unchanged.

## 1.1.34 - 2026-12-02 · OTA build 144

### Changed
- The second stream decodes the MP3 spectrum only while a spectrum is on screen (the player); otherwise it reads the
  station's title alone and keeps about 20 s of frames, decoded from the listener's position when the player opens.
  On an iPhone 13, a page without the spectrum went from about 9% CPU to about 3%.

## 1.1.33 - 2026-12-02 · OTA build 143

### Changed
- The weather sky draws at half size and is scaled up: a quarter of the pixels. On an iPhone 13 a rainy sky's GPU
  impact went from 0.91 to 0.47; the app's CPU stayed about 16%, the per-frame cost being in the shader path.
- The tuning sounds are made at 48 kHz, the output's rate, so NSH's sound engine does not resample them on every
  cycle (the engine keeps running from the first click until the app quits).

## 1.1.32 - 2026-12-02 · OTA build 142

### Changed
- Rain and snow fall at 20 Hz instead of 30, and the sky skips the clouds' noise and the falling layers where its fade
  would hide them. Measured on the device, neither changed the cost noticeably.

## 1.1.31 - 2026-12-02 · OTA build 141

### Fixed
- A station kept playing in the background only until the first tuning click: NSH's `Sound` sets the audio session to
  ambient when it first loads, and iOS silences an ambient app in the background. A playing station now takes the
  playback session back once the clicks have loaded. The bug came with the tuning sounds in 1.1.26.

### Changed
- The weather sky's shader reads a clock the app runs natively at 30 Hz for rain, snow and storms and 15 Hz for
  clouds, fog and stars, instead of drawing at the display's rate.
- docs/performance.md: the background measurement is redone on 1.1.31 with the station heard playing (0.4% CPU);
  the earlier 12% → 0.3% figure is withdrawn.

## 1.1.30 - 2026-12-02 · OTA build 140

### Fixed
- An update download that breaks off on the network (the runtime reports it as "package refused: <network error>")
  says the network dropped and is tried again twice, instead of reading as a failed verification.

### Added
- docs/performance.md: what keeps the app light on the battery, with real-device measurements (iPhone 13: Discover
  playing 37% → 15% CPU, background playing 12% → 0.3%).

## 1.1.29 - 2026-12-02 · OTA build 139

### Changed
- The city lights flicker by the opacity of six Canvas layers drawn once per view instead of redrawing every frame;
  the loop stops while no light in the round view faces the viewer. Night scenes on the simulator went from about
  19–25% CPU to 7–8%.

### Fixed
- On short phones the tuner's globe sizes itself to the screen, so Play stays clear of the tab bar.

## 1.1.28 - 2026-12-02 · OTA build 138

### Changed
- Much less battery: loops, live shaders, the spectrum, the minute clock and weather polling rest while the app is in
  the background; the globe and the weather sky rest under the phone's player sheet; the globe's clouds step once a
  second instead of every frame; endless loops ask for 15–30 Hz. On the simulator Discover went from about 55% CPU
  at 60 fps to 23–30%, and background playback from 60 fps to none.

## 1.1.27 - 2026-12-01 · OTA build 137

### Changed
- No static while sweeping the globe, and the station keeps its volume; the click per city and the lock stay.

### Fixed
- A pinch to zoom no longer turns the globe or locks a station.

## 1.1.26 - 2026-12-01 · OTA build 136

### Changed
- The globe turns like a tuning dial: dragging only looks around while a reticle names the station nearest the
  middle (a selection haptic and a click as it changes); a throw coasts and stops without tuning. Holding still on
  the cursor fills a lock ring and tunes it; a tap on its name or a city tunes too.

### Added
- A dotted signal line from the reticle back to the tuned station; its end (or a chevron at the limb) turns home.
- Crowded cities fan out under the cursor.
- Zoom: pinch, double-tap, Control-scroll or a touchpad pinch.
- Generated tuning sounds (a click per city, static under a dipped station while sweeping, a clunk on lock), with a
  switch in Settings.

## 1.1.25 - 2026-12-01 · OTA build 135

### Changed
- Search and browsing by country leave out broadcasters run for political advocacy.

## 1.1.24 - 2026-12-01 · OTA build 134

### Changed
- Stations named in Chinese show an English name in English and traditional characters in Traditional Chinese and
  Japanese; search finds them by either name.
- Stations from Radio Browser name Hong Kong, Macao and Taiwan as regions of China ("Hong Kong, China").

## 1.1.23 - 2026-12-01 · OTA build 133 · iOS installer build 133

### Added
- The stream as a Live Activity on the lock screen and in the Dynamic Island (iOS 16.2+, installer): the station as a
  record in its cover colors with the state's ring, its name, place or track, and the state mark. A pause stays 10
  minutes and a failure one, then it ends; one left by a killed run is cleared at launch.

### Changed
- Play in a station's details closes them and leaves the station to the mini player.

## 1.1.22 - 2026-12-01 · OTA build 132

### Changed
- The phone's mini player rests as a turning disc in the corner; a tap opens the full row, which folds again when a
  page scrolls or the section changes.

## 1.1.21 - 2026-12-01 · OTA build 131 · iOS installer build 131

### Changed
- One stream state across every player surface: amber while waiting for sound (connecting, reconnecting, buffering),
  sage on air, red with the reason and Retry on a failure; a failure ends playback, so Play retries. The phone's dock
  and the current row say it, and the folded record turns only while sound plays, keeping its angle across pauses.
- Phone controls drawn smaller than the touch target take presses at 44pt (iOS) / 48dp (Android).

### Added
- macOS Now Playing shows the station's cover (installer).
- Android quits for a downloaded update in the background while nothing plays, so the next open runs it (installer).

## 1.1.20 - 2026-12-01 · OTA build 130 · iOS installer build 130

### Added
- First launch tunes to the nearest station: the device's coarse location on iOS and Android (asked once), the IP's
  otherwise. A locate mark shows before the city when the tuned station is the nearest.
- Station details: tapping a row opens them (cover, place, local sky, play, favorite, about) in a sheet.
- The World tab pages between countries with a swipe; the pills follow and fill the selected one.
- The tuning rail drags like a dial.
- The lock screen and Android's media notification show each station's cover.
- Checking for updates shows its progress and when it last looked; on iOS a downloaded update applies by quitting in
  the background while nothing plays.

### Changed
- The phone's mini player folds into a turning record while a page scrolls and opens again when it rests.
- A taller tab bar at the system's size and position; refined icons, spacing and sizes of the player, rows and
  settings. The globe's drag hint is gone and the globe sits centered.

## 1.1.19 - 2026-12-01 · OTA build 129 · iOS installer build 129

### Added
- Sixteen stations across China (Hong Kong, China among them), first in the list (Beijing, Shanghai, Guangzhou, Hong Kong, Chengdu,
  Wuhan, Xi'an, Changsha, Xiamen, Harbin, Chongqing, Nanjing, Dalian, Zhengzhou, Ürümqi, Sanya); China and Hong Kong, China
  lead the World tab's countries.
- City lights that twinkle on the night side, from Natural Earth's populated places.

### Changed
- The globe: in dark mode the Earth seen from orbit, drawn by shaders (the sea and its glint, the atmosphere, clouds
  that turn with it, night and the twilight per pixel) in the brand's ink-teal and sage; in light mode the paper atlas
  under the same light. Natural Earth 1:50m coastlines replace the traced mask.
- The desktop drops its longitude dial and follows the appearance like the phones.

## 1.1.18 - 2026-12-01 · OTA build 128

### Fixed
- Now Playing and the media session start with the first play, not at launch: before it Roveband shows nothing on
  the lock screen, in Control Center or in Android's notifications, and Android starts no foreground service (which
  crashed some installers at launch).

## 1.1.17 - 2026-12-01 · OTA build 127 · iOS installer build 127

### Added
- Background audio through `ext/roveband-media`, a Rust nshm, in installers built with it (the iOS installer 1.1.17,
  build 127, on TestFlight): playback continues with the screen locked or the app in the background; the lock screen
  and Control Center show the station and track with play, pause and station stepping; a call or Siri pauses it and
  it reconnects when the system marks the end resumable; unplugged headphones pause it; drops reconnect in the
  background. Android's foreground media service and notification are built but not yet checked on a device.
- OTA packages load the module with a dynamic import: older installers keep playing in the foreground only.

## 1.1.16 - 2026-11-30 · OTA build 126

### Changed
- The player sheet keeps one height and scrolls; what's playing sits below the controls, so it opens downward when
  the title arrives.
- The sleep timer is a small alarm beside the favorite, with its countdown beside it. The website button is gone.

### Added
- About: each built-in station's description in four languages, with its location, style and stream.

## 1.1.15 - 2026-11-30 · OTA build 125

### Fixed
- The player sheet stops under the status bar and scrolls when its content is taller; the cover sizes to the screen.
- The spectrum moves from the first second: the second connection starts with the player (and stops in the
  background).
- The weather sky shows on the installed shells, which were packaged without the shader renderer: it falls back to a
  natively animated Canvas.

### Added
- Live streams that drop, end or stall reconnect to their live point (1, 2, 4 s apart) before reporting a failure;
  on iOS a pause the system made shows as paused.

## 1.1.14 - 2026-11-30 · OTA build 124

### Changed
- Updates wait for the listener: a check only announces a new version, and Update downloads and verifies it, then
  leaves the app (macOS restarts into it, Android closes, iOS says to swipe the app away). Nothing downloads in the
  background any more; apps still on 1.1.13 code fetch this one as before.
- The spectrum: 48 hairline bars on mel bands up to 12 kHz, each band on its own auto-gain mixed with a shared scale,
  peaks over 45 ms and a faster fall, so it follows the music closely.

### Added
- The sky behind the globe shows the tuned city's weather: rain and snow in three depths leaning with the wind,
  drifting clouds, fog, storm flashes, stars on a clear night, a warm glow on a clear day. Drawn by a shader; shells
  packaged from now on keep the shader feature.

## 1.1.13 - 2026-11-30 · OTA build 123

### Added
- A live spectrum decoded from the station's own stream on a second connection (minimp3's Layer III front end, ported):
  MP3 stations show their frequency bands, AAC stations their level, in step with what is heard.
- The track now playing (ICY titles), the stream's quality, the station's website, and the city's local time and
  weather (Open-Meteo) on the player; the temperature on the globe.
- The globe is lit by the real sun: night and twilights where they are now, a highlight and rim light toward the sun,
  and a faint glow on stations in the dark. Phones drop the longitude ring for a thin atmosphere.
- Sleep timer: 45 and 90 minutes and "end of track"; a pill that counts down.

### Changed
- Settings: preferences, updates, then about, without row descriptions.
- The player drops the dial ruler and the cover's label; Discover shows one status line; no text under 12 pt.
- Radio Paradise plays its MP3 stream.

## 1.1.12 - 2026-11-30 · OTA build 122

### Fixed
- On phones the section title, the tuner, the player card and lists share one 16 pt left edge.

## 1.1.11 - 2026-11-30 · OTA build 121

### Changed
- On phones, Settings → Language opens a bottom sheet of the five choices; the chosen one is checked, applies at once
  and closes the sheet. The desktop keeps its menu.

## 1.1.10 - 2026-11-30 · OTA build 120

### Added
- Simplified Chinese, Traditional Chinese, English and Japanese. The app follows the system language (Traditional
  Chinese also when Android reports zh-TW, zh-HK or zh-MO), or the one picked in Settings → Language. Release notes
  in Settings are translated too.

## 1.1.9 - 2026-11-30 · OTA build 119

### Changed
- No app changes. Verifies the release scripts after `--channel` was removed.

## 1.1.8 - 2026-11-30 · OTA build 118

### Changed
- No app changes. The first release cut entirely by the release script, from the version bump to the published
  channel.

## 1.1.7 - 2026-11-30 · OTA build 117

### Changed
- In light mode the phone globe is drawn as a light paper atlas (pale sea, sage land, dark ticks) instead of a dark
  disc on a light page; the shuffle knob follows. The desktop instrument panel keeps its dark palette.

## 1.1.6 - 2026-11-30 · OTA build 116

### Changed
- Shuffle is now a tuning knob drawn from the app icon's arcs on phones. Turning it spins the globe one extra lap
  before it decelerates onto a random city, with a light haptic on the turn and on landing.

## 1.1.5 - 2026-11-30 · OTA build 115

### Added
- An "update ready" bar on Discover once a package is downloaded and verified, with the action each platform allows:
  restart on macOS, close the app on Android, a cold-start hint on iOS.
- A release script: one command from a commit to a published OTA release.

### Changed
- The shuffle control moved from a banner on Discover into the tuner panel.
- Releases are cut from `main`.

## 1.1.4 - 2026-11-30 · OTA build 114

### Fixed
- The player sheet shows its grabber; the cover no longer touches the sheet's top edge.
- The sleep timer reads as a select (current value and a downward chevron) instead of a boxed button.

### Changed
- Scroll indicators are hidden on every scrolling surface.

## 1.1.3 - 2026-11-30 · OTA build 113

### Added
- Settings shows the running version's release notes, and the new version's when an update is available.

### Removed
- The update check log under the update card.

## 1.1.2 - 2026-11-30 · OTA build 112

### Fixed
- A channel with nothing published (HTTP 404) reads as "up to date" instead of a failed update.

## 1.1.1 - 2026-11-30 · OTA build 111

### Fixed
- The phone tab bar sits down in the home-indicator area, where iOS 26 places its floating bar.

## 1.1.0 - 2026-11-30 · OTA build 110

### Added
- Shuffle: let Roveband pick a station somewhere else in the world.

## 1.0.0 - 2026-11-30 · installer build 100

### Added
- Globe tuner on Natural Earth data with 1:1 drag, tilt, coasting release and keyboard stepping.
- 21 curated HTTPS stations, Radio Browser search and browsing by country.
- Player with live waveform, band dial, volume and sleep timer; favorites and history on the device.
- iOS, Android and macOS shells: Liquid Glass and blur tab bar on phones, collapsible sidebar on macOS, dark and light
  appearances.
- Over-the-air updates: signed packages, verified download, trial run and automatic rollback.
