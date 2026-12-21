<div align="center">

<img src="assets/icon/icon-macos.png" width="128" height="128" alt="Roveband app icon">

# Roveband

**Tune into somewhere.** Spin a real globe, land on a city, listen to its radio.

English | [简体中文](README.zh-CN.md)

[![Platforms](https://img.shields.io/badge/platforms-iOS%20%7C%20Android%20%7C%20macOS-1a2425?style=flat-square)](#getting-started)
[![NSH](https://img.shields.io/badge/NSH-0.10.1-ffb86d?style=flat-square)](https://nsh.dev)
[![OTA](https://img.shields.io/badge/updates-signed%20OTA-4f7a6c?style=flat-square)](#over-the-air-updates)
[![CI](https://github.com/Cooooooker/roveband/actions/workflows/ci.yml/badge.svg)](https://github.com/Cooooooker/roveband/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-1a2425?style=flat-square)](LICENSE)
[![Latest](https://img.shields.io/badge/latest%20OTA-1.2.1-ffb86d?style=flat-square)](CHANGELOG.md)

</div>

Roveband is a world radio receiver built as an instrument. An orthographic Natural Earth globe is the tuner: drag it
by longitude, tap a city, or turn the shuffle knob and let the world spin. It plays live stations from the
[Radio Browser](https://www.radio-browser.info/) directory, keeps favorites and history on the device, and needs no
account.

It is a standalone [NSH](https://nsh.dev) app: one TypeScript codebase rendered with each platform's native views,
installed once per platform and updated over the air with signed code packages from a static update feed.

**Download:** macOS and Android installers are on the [Releases](https://github.com/Cooooooker/roveband/releases/latest)
page; iOS installs through [TestFlight](https://testflight.apple.com/join/fUEkuXrv). The released installers take their
updates from [roveband-updates](https://github.com/Cooooooker/roveband-updates), a public repository of signed files.

<p align="center">
  <img src="docs/screenshots/macos-discover.png" width="880" alt="Roveband on macOS: Chengdu tuned on the globe, the station's card and its nearby channels beside it, the player along the foot">
</p>

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Over-the-air updates](#over-the-air-updates)
- [Releasing](#releasing)
- [Reusing the OTA setup](#reusing-the-ota-setup)
- [Configuration](#configuration)
- [Design](#design)
- [Native module](#native-module)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [Credits](#credits)
- [License](#license)

## Features

- **Globe tuner.** Natural Earth 1:50m coastlines, projected orthographically at ~60 fps. In dark mode it is the
  Earth seen from orbit: GPU shaders light the sea and its glint, draw the atmosphere, clouds that turn with the
  globe, and night and the twilights pixel by pixel where the real sun puts them now. Light mode keeps a paper atlas
  under the same light. City lights twinkle on the night side. It turns like a tuning dial: dragging only looks around while a
  reticle names the station under the middle (a click and a tick as it changes), holding still on it locks it in,
  a tap on its name or a city tunes too, and a dotted signal line leads back to what plays. Crowded cities fan out
  under the cursor; pinch, double-tap or Control-scroll zooms in. Arrow keys and screen readers step through the band.
- **Shuffle knob.** A tuning knob drawn from the app icon's arcs: turn it and the globe makes one extra lap before it
  decelerates onto a random city.
- **Real stations.** 37 curated HTTPS streams across six continents, 16 of them in China (Hong Kong, China among them), plus
  live search and browsing by country (swipe between countries) through Radio Browser with server failover and
  caching. Tap a station anywhere for its details.
- **Nearest station first.** On the first launch Roveband tunes the station nearest to you and marks it: the device's
  approximate location on iOS and Android when allowed, the network address's otherwise (macOS uses that only).
- **One stream state.** Every player surface says the same thing: amber while waiting for sound (connecting,
  reconnecting, buffering), sage on air, red with the reason and a retry on a failure.
- **Player.** A live spectrum decoded from the stream itself, the track now playing, the station's local time and
  weather, previous / next, volume, a sleep timer (to a time or the end of the track), and what the station is.
- **Background audio.** Keeps playing with the screen locked or the app in the background, shows the station, its
  cover and the track on the lock screen and in Control Center (macOS: Now Playing; Android: a media notification)
  with their buttons, resumes after a call
  or Siri when the system allows, pauses when headphones are unplugged, and reconnects a dropped stream. Native code
  in `ext/roveband-media`, a Rust nshm (see [Native module](#native-module)).
- **Live Activity.** On iPhone (iOS 16.2+) the station shows on the lock screen and in the Dynamic Island as a record
  in its cover colors, with its name and the stream's state.
- **Library.** Favorites and listening history, kept on the device and untouched by updates.
- **Native on every platform.** Liquid Glass tab bar on iOS 26, backdrop blur on Android 12+, a collapsible icon
  sidebar and hidden title bar on macOS, dark and light appearances from one set of semantic tokens. On phones the
  mini player rests as a turning record in the corner and opens on a tap.
- **Four languages.** Simplified Chinese, Traditional Chinese, English and Japanese, following the system or the
  language picked in Settings. Translations live in `locales/` and ship with OTA packages.
- **Over-the-air updates.** Code changes reach installed apps without a store release: checked on start, downloaded
  when the listener taps Update, verified against signatures, applied on the next launch, and rolled back
  automatically if the new code fails to start.

## Getting started

### Prerequisites

| Tool | Version | For |
| --- | --- | --- |
| [nsh](https://nsh.dev/docs/installation.md) | **0.10.1** (pinned) | everything |
| Rust (rustup) | stable, with `aarch64-apple-ios`, `aarch64-apple-ios-sim`, Android targets | `ext/roveband-media` |
| JDK | 11+ | rebuilding the Android service jar |
| Xcode | 26 with an iOS simulator | iOS |
| Android SDK | API 35 emulator or device | Android |
| macOS | 14+ | macOS |
| Python | 3.9+ | release scripts |

All scripts expect nsh at `~/.nsh-releases/v0.10.1/nsh/bin/nsh`; set `NSH` to use another path to the same version.

### Run

```sh
git clone https://github.com/Cooooooker/roveband.git
cd roveband
NSH=~/.nsh-releases/v0.10.1/nsh/bin/nsh

$NSH check                               # type check
$NSH test                                # headless UI tests
$NSH run --port 8817                     # macOS window with hot reload (pick a free port)
$NSH run --port 8817 --target ios        # iOS simulator
$NSH run --port 8817 --target android    # Android emulator or device
```

### Test on a real platform

`nsh test` drives the app with each platform's own input, without touching your pointer:

```sh
echo 'await app.press("id:random-play"); await app.screenshot("shot.png")' \
  | $NSH test App.tsx --target ios --device "iPhone 17 Pro Max"
```

## Project structure

```text
App.tsx                  root: loads the library, follows the appearance, picks the shell
src/
  ui/                    styled controls over nsh/base, icon family, motion tokens
  features/
    tuner/               globe, tuning rail, shuffle knob
    player/              receiver, player sheet, dock
    pages/               Discover, World, Favorites, History, Settings
    shell/               desktop sidebar shell, phone glass shell, update bar
    stations/            rows, lists, generated cover art
  store/                 player, library, Radio Browser, OTA, navigation, stream tap, weather, media
  audio/                 stream analyzer (minimp3's Layer III front end, ported)
  geo/                   projection and the generated land data
  data/stations.ts       the curated band
ext/roveband-media/      the native module: Rust (iOS, macOS, Android), the Live Activity's Swift (swift/) and the
                         Android service (android/)
ios/RovebandActivity/    the Live Activity's widget extension (SwiftUI, built by scripts/build-activity.sh)
locales/                 translations: interface, station places and descriptions, release notes
theme.json               semantic color tokens, light and dark
release-notes.json       one line per version: shown in the app and signed into the manifest
scripts/                 keys, packaging, OTA build and release
tools/build-geo.mjs      regenerates src/geo/land.ts and cities.ts from Natural Earth
DESIGN.md                visual language, tokens, motion inventory
```

## Over-the-air updates

Installed apps run the code they shipped with until the feed they were built for serves a newer signed package. The
feed is three kinds of static files on any HTTPS host (a web server, object storage behind a CDN, a release page):
`latest.json`, its signature `latest.json.sig`, and the packages it points to. The diagrams use the names of the
scripts, commands and files involved, so each step can be traced in the code.

### Who holds which key

| Key | Held by | Signs | Trusted by |
| --- | --- | --- | --- |
| `root.secret` | the developer, offline | `release.cert` | the app, through `root.pub` (`updater.packages.roots`) |
| `release.secret` + `release.cert` | the developer or CI | every package (`nsh publish`) | the app, as long as the root certifies it for this app id |
| `update.secret` | the developer or CI | `latest.json` and its `.sig` | the app (`updater.publicKey`) |

A package reaches devices only signed by a certified release key **and** named by a manifest the update key signed,
so a host that is compromised can withhold updates but cannot push its own code.

### 1. One-time setup

```mermaid
flowchart TD
    K["scripts/keys.sh"] --> KG["nsh keygen<br/>root, release, update"]
    KG --> CERT["nsh certify<br/>root.secret signs release.cert<br/>for the app id, 365 days"]
    FEED["choose the feed URL<br/>ROVEBAND_FEED_URL, ROVEBAND_PACKAGE_BASE_URL"] --> PKG
    KG --> PKG["scripts/package.sh target --updater<br/>writes updater.url, publicKey and packages.roots"]
    PKG --> INST["IPA, APK and macOS archive<br/>their trust can no longer change"]
    CERT -.-> REL["used by every release"]
```

### 2. One release

```mermaid
sequenceDiagram
    autonumber
    participant Dev as Developer, scripts/release.sh
    participant Host as Static feed host
    participant App as Installed app
    Dev->>Dev: raise version and build, add the notes to release-notes.json
    Dev->>Dev: nsh check and nsh test, then git commit
    Dev->>Dev: scripts/ota.sh: nsh publish signs the package with release.secret
    Dev->>Dev: nsh verify against root.pub
    Dev->>Dev: nsh update-manifest signs latest.json and latest.json.sig with update.secret
    Dev->>Host: upload the package, then latest.json and its .sig (ROVEBAND_UPLOAD)
    Dev->>Host: read latest.json back, compare version and build, then git push
    App->>Host: checkForPackage fetches latest.json and its .sig
    App->>App: verify the manifest with updater.publicKey
    App->>Host: downloadPackage, only when the listener taps Update
    App->>App: check size and sha256, the signature chain to packages.roots, revocations, runtime and build
    App->>App: keep it as updates/next.nshpkg for the next start
```

### 3. Every start on the device

This is the NSH runtime's own logic ([OTA Updates, On the device](https://nsh.dev/docs/ota-updates.md)); the app
has no code for it. It was verified on macOS with a package that throws at start.

```mermaid
flowchart TD
    START(["app starts"]) --> T{"updates/trying.nshpkg left over?"}
    T -- yes --> TD["delete it<br/>the last trial crashed or was killed"]
    TD --> N
    T -- no --> N{"updates/next.nshpkg?"}
    N -- yes --> V{"verifies again?"}
    V -- passes --> TRY["rename to trying.nshpkg<br/>run it on trial"]
    V -- fails --> DEL["delete next.nshpkg"]
    DEL --> CUR
    N -- no --> CUR{"current.nshpkg<br/>still verifies?"}
    CUR -- yes --> RUN["run current.nshpkg"]
    CUR -- no --> BUILTIN["delete it if present<br/>run the code the app was built with"]
    TRY --> H{"trial"}
    H -- "10 s past the first frame,<br/>or the user quits first" --> OK["becomes current.nshpkg<br/>build recorded in trust/nsh-trust.json as the floor"]
    H -- "code fails to load or the VM is stopped" --> RB["delete it<br/>the next start runs what ran before"]
    H -- "crash or forced quit" --> LEFT["trying.nshpkg stays<br/>deleted at the next start"]
```

"Verifies" means each time: signed by a release key a trusted root certifies, not revoked, for this app id and
runtime, its build above the installer's own and not below any build accepted before. Builds below that floor are
refused even when correctly signed, so a fix always ships as a higher build.

A check only says a new version is there; nothing downloads until the listener taps Update. Then:

| Platform | After the package is downloaded and verified |
| --- | --- |
| macOS | the app restarts into it |
| Android | installers from 1.1.21 quit once the app is in the background with nothing playing, and the next open runs it; older ones close the app at once |
| iOS | installers from 1.1.20 quit once the app is in the background with nothing playing, and the next open runs it; older ones say to swipe the app away |

## Releasing

Keys live outside the repository in `~/.config/roveband/keys` (`scripts/keys.sh` creates them once and certifies the
release key for the app id). Never commit or print a `.secret`.

### Ship code (OTA)

Roveband's own feed is a public GitHub repository served by `raw.githubusercontent.com`:

```sh
export ROVEBAND_FEED_URL=https://raw.githubusercontent.com/Cooooooker/roveband-updates/main/latest.json
export ROVEBAND_PACKAGE_BASE_URL=https://raw.githubusercontent.com/Cooooooker/roveband-updates/main
export ROVEBAND_FEED_REPO=~/code/roveband-updates                       # a clone of that repository
export ROVEBAND_UPLOAD='scripts/upload-git.sh "$FILE" "$DEST"'

scripts/release.sh -m "What changed" --push
```

Any other static host works the same way with its own copy command, for example
`ROVEBAND_UPLOAD='aws s3 cp "$FILE" "s3://example-bucket/roveband/$DEST"'`.

`release.sh` raises the patch version and the build, records the notes, runs `nsh check` and `nsh test`, commits,
signs the package and the manifest, uploads the package before the manifest, reads the feed back and pushes the
commit. It refuses to run on a dirty tree. Without `ROVEBAND_UPLOAD` it stops after signing and lists what to upload.

The same build by hand: `scripts/ota.sh` writes `dist/ota/<version>/<id>-<build>.nshpkg` and
`dist/ota/feed/latest.json` + `.sig`. To roll back, serve an earlier manifest again only if its build is above every
build devices accepted: devices never go below a build they ran, so a fix always ships as a higher build.

### Ship installers

```sh
scripts/package.sh ios --updater -- --sign "Apple Development: …" --profile <profile.mobileprovision>
scripts/package.sh android --updater -- --keystore ~/.config/roveband/keys/android-release.jks --key-alias roveband
scripts/package.sh macos --updater
scripts/package.sh ios-simulator --updater -- --run --device "iPhone 17 Pro Max"
```

The iOS packages build the Live Activity's widget extension first (`scripts/build-activity.sh`, which needs
[XcodeGen](https://github.com/yonaskolb/XcodeGen)); a device package then needs a provisioning profile for
`<app id>.Activity` too, given with a second `--profile`. `--updater` bakes the OTA trust into the app (it needs `ROVEBAND_FEED_URL`). Distribute the installers through
TestFlight and the App Store, Google Play, or your own site.

## Reusing the OTA setup

Roveband's OTA pipeline is not tied to radio; another standalone NSH app can take it as it is.

| You want | Look at |
| --- | --- |
| Create and certify signing keys | `scripts/keys.sh` |
| Bake the update trust into installers | `scripts/package.sh`, `scripts/inject-updater.py`, `scripts/env.sh` |
| Build, sign and publish an OTA release | `scripts/release.sh`, `scripts/ota.sh`, `scripts/upload-git.sh` |
| Check, download and apply updates in the app, and treat 404 as up to date | `src/store/updates.ts` |
| Tell the user a new version is there, per platform | `src/features/shell/UpdateReady.tsx` (swap in your own `Button` and copy) |
| One set of release notes for the app and the manifest | `release-notes.json`, `src/features/pages/Settings.tsx` |

Steps: put your app id in `nsh.json` (it also scopes `Storage`, so changing it later loses on-device data), copy
`scripts/` and rename the `ROVEBAND_*` variables if you like, run `scripts/keys.sh` once, build the baseline installers
with `scripts/package.sh <target> --updater`, then ship every later code change with `scripts/release.sh`.

**Why there is no update address to type in Settings.** An installer trusts what it was built with: the manifest key
and the package root decide what it runs, not the address it fetches from. An address entered at run time could only
point at another copy of the same developer's feed, signed by the same keys; a fork brings its own keys and builds its
own installers. A build without `--updater` (or `nsh run`) checks for nothing, and Settings says so.

### Pitfalls

- **A wrong feed URL or package root fails silently until it is too late.** Installers built with them reject or never
  find your packages, and you only find out on the first update. Trust cannot change after install, so the only fix
  is reinstalling.
- **Losing `update.secret` or `root.secret` ends OTA for installed apps.** They only accept what those keys vouch for,
  so every user would need a new installer. Losing the Android keystore is worse: new APKs cannot install over old
  ones. Back the keys up somewhere safe before shipping the first installer, and never commit or print them.
- **`release.cert` expires** after `CERT_DAYS` (365 by default). Rerun `scripts/keys.sh` to renew it.
- **Installers and packages share one NSH runtime and one build counter.** Pin the NSH version, and give every OTA
  package a build above the installer's.
- **What an installer fixes stays fixed:** the feed URL, the manifest public key, the package root, the runtime,
  native code, permissions and the icon. Changing any of them needs a new installer.
- **iOS has no way to restart an app.** A downloaded package runs from the next cold start; Roveband quits only from
  the background with nothing playing, where iOS ends apps anyway, and says in the app that the next open uses it.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `NSH` | `~/.nsh-releases/v0.10.1/nsh/bin/nsh` | nsh binary (must be 0.10.1) |
| `ROVEBAND_KEYS` | `~/.config/roveband/keys` | signing keys and the Android keystore |
| `ROVEBAND_FEED_URL` | (required for `--updater` and releases) | the `latest.json` URL installed apps poll |
| `ROVEBAND_PACKAGE_BASE_URL` | (required for releases) | the URL the package directories sit under |
| `ROVEBAND_PACKAGE_ROOT` | `$ROVEBAND_KEYS/root.pub` | the package root baked into installers |
| `ROVEBAND_UPLOAD` | (none) | copy command `release.sh` runs with `$FILE` and `$DEST` |
| `ROVEBAND_FEED_REPO` | (none) | the clone `scripts/upload-git.sh` publishes into |
| `DIST` | `./dist` | build output |

## Design

Battery use, what the app does to keep it low and real-device measurements are in
[docs/performance.md](docs/performance.md).

The interface is a "global tuner": deep ink-teal instrument panels, a low-saturation globe,
amber for what is tuned, fine ticks and mono coordinates. Tokens, components, the motion inventory and the finishing
checklist are in [DESIGN.md](DESIGN.md).

## Native module

NSH 0.10.1's `AudioPlayer` plays the stream but leaves the platform around it out (its design doc lists background
playback and Now Playing as non-goals), so the app carries `ext/roveband-media`, a Rust nshm imported from
`roveband-media`:

- **iOS / macOS** (`src/apple.rs`): the `playback` audio session and `UIBackgroundModes = audio` (declared in the
  crate's `Cargo.toml`), `AVAudioSession` interruption and route-change notifications, `MPNowPlayingInfoCenter` with
  the station's cover and `MPRemoteCommandCenter`; on iOS the approximate location (Core Location) and quitting for a
  downloaded update.
- **Live Activity** (iOS 16.2+): ActivityKit is Swift-only, so `swift/` is built by the crate's `build.rs` into a
  static library that starts, updates and ends the activity, and the widget extension that draws it lives in
  `ios/RovebandActivity` (built by `scripts/build-activity.sh`, carried through `nsh.json` `ios.extensions`). Both
  compile the same `RovebandActivityAttributes.swift`.
- **Android** (`src/android.rs` and `android/src/…/PlaybackService.java`): a foreground service of type
  `mediaPlayback` with a `MediaSession` notification and the station's cover; buttons and "audio becoming noisy" come
  back through JNI; the coarse location permission and the last known location. NSH compiles no Java: after changing it run `ext/roveband-media/android/build.sh` and commit the jar.

`src/store/media.ts` loads it with a dynamic `import()`, so an OTA package still runs on installers built before the
module: there the import rejects and the app plays in the foreground only. The behavior follows the platforms' rules
and what react-native-track-player, audio_service and Transistor do: resume after an interruption only when the
system marks it resumable, never take the audio back from another app, pause when the output goes away.

## Known limitations

- Background audio needs an installer built with `ext/roveband-media` (from 1.1.17's native build on); older
  installers play in the foreground only. Android's background service was verified on an Android 15 emulator
  (foreground service, a minute in the background, media session commands); unplugged headphones and calls still
  need a device.
- Native features arrive with installers, not OTA packages: the Live Activity needs a 1.1.23 installer and iOS 16.2;
  the macOS Now Playing cover and Android's quit for an update need 1.1.21; location and iOS's quit need 1.1.20.
  Older installers skip them.
- Only HTTPS streams in MP3 or AAC are offered. Stations from Radio Browser report their country in English.
- `scripts/package.sh` signs macOS ad hoc; pass your own identity and profile for distribution builds.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: work on `main`, keep `nsh check` and `nsh test` green, write commit
messages in English, and release with `scripts/release.sh`. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Credits

- Map data: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- Station directory: [Radio Browser](https://www.radio-browser.info/), a community-run open directory. Audio streams
  belong to their stations.
- Weather and local time: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).
- Spectrum decoding ported from [minimp3](https://github.com/lieff/minimp3) (CC0); solar position after
  [leaflet-terminator](https://github.com/mapbox/leaflet-terminator) (ISC). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Built with [NSH](https://nsh.dev).

## License

[Apache License 2.0](LICENSE). Station streams, names and the directory's data belong to their owners.
