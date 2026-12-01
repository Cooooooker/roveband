# Agent guide

Read `CONTRIBUTING.md` before changing anything: the development loop, conventions, commits and the release flow live
there. UI changes follow the NSH Design Guides and this app's `DESIGN.md` (its tokens, controls and motion inventory).

## Done means

- `nsh check`, `nsh build` and `nsh test` pass with the pinned 0.7.2 (`~/.nsh-releases/v0.7.2/nsh/bin/nsh`), plus the
  Rust checks for a change under `ext/`.
- A visible change was looked at in the running app, light and dark.

## Gotchas

- **OTA packages run on older installers.** The native module loads through `import("roveband-media")` in
  `src/store/media.ts`, which rejects on installers built without it: route new native calls through that import and
  keep the app working when it fails.
- **Installers fix what they bake in:** the updater trust, the runtime, native permissions, the icon and `features` in
  `nsh.json`. Dropping `"shader"` there prunes wgpu from installers, and the weather sky falls back to Canvas.
- **NSH does not compile Java.** After editing `ext/roveband-media/android/src`, run
  `ext/roveband-media/android/build.sh` and commit the rebuilt `media-glue.jar`.
- **The Live Activity is two builds.** ActivityKit is Swift-only: `ext/roveband-media/swift/` is built into the
  native module by its `build.rs`, and the widget extension in `ios/RovebandActivity` by `scripts/build-activity.sh`
  (xcodegen), which `scripts/package.sh` runs for iOS. Both compile `RovebandActivityAttributes.swift`; change it in
  one place. `nsh run` / `nsh test --target ios` hosts carry neither the extension nor `NSSupportsLiveActivities`, so
  check it in a package (`scripts/package.sh ios-simulator`).
- **Tests drive the Chinese UI**, so `App.test.tsx` selects by Chinese labels.
- **Search open source first.** Before writing a decoder, a parser or an astronomy or geo algorithm, look for a mature
  implementation; port it under its license and record it in `THIRD_PARTY_NOTICES.md`.
- **Scripts stay host-neutral.** Feed and key settings come from `ROVEBAND_*` variables (`scripts/env.sh`); private
  hostnames stay out of this repository, its history and its releases.

## Downstream copies

Other repositories may merge this one and add files of their own, such as a hosting overlay with its own guide at the
root. Code changes land here first; a downstream copy edits only its own files and publishes the same version and
build released here.
