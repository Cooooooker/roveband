# Roveband — Design

*Tune into somewhere.* A world radio receiver built as an instrument: deep ink-teal panels, a low-saturation sea-green globe,
amber for what is tuned, fine ticks and mono coordinates. This file records how the NSH app realises it.

## Targets

| Family | Platforms | Shell |
| --- | --- | --- |
| Desktop | macOS (AppKit) | "Night sail": no drawn title bar; the window is a night sky (stars in dark, paper in light) and every control floats over it as glass. A vertical navigation capsule at the leading edge, search and page actions top-trailing, the page's eyebrow and display title top-leading, and the player as a glass capsule along the foot of every page but Player |
| Mobile | iOS 26 (Liquid Glass), Android API 31+ (backdrop blur) | "Night sail" as on the desktop: the night sky (paper in light) under every page; each page draws its own header (a mono eyebrow and a 34pt title, Discover's city at 48pt) with its search and actions as glass buttons top-trailing; the floating glass tab bar in the home-indicator area; above it the player as a full-width glass capsule on every page but Discover, where the station's card takes its place; player and station details as bottom sheets with a grabber |

GPUI is out of scope for 1.0 (no standalone audio/OTA host there yet).

## Desktop layout ("night sail")

One grid for every desktop page, in points: the window edge inset is 16; the navigation capsule (52 wide) sits 16 from
the leading edge, so page content starts at 84; the top 46 is the window's drag band (the traffic lights, search and
page actions on its center line); a page's header (a mono eyebrow, `text-xs` tracked, in `primary`, and its title,
`text-4xl` bold; Discover's city `text-6xl`) starts at 52; content starts 16 under the header; the player capsule is 64
tall, 16 from the foot, so content ends 96 from the foot. Glass panels take `radius-xl` (18), the capsules are full
pills, rows inside a panel `radius-lg` (12) washes inset 8 from the panel.

Glass is Apple's Liquid Glass where the system draws it (macOS 26 / iOS 26, `glassEffect`), and a blurred `glass` fill
with a `glass-edge` hairline elsewhere (`ui/Glass`).

| Page | Main visual | Content |
| --- | --- | --- |
| Discover | The globe, as large as the space between the header and the rail allows, over the tuned city's weather sky | City and coordinates top-leading; a glass card trailing: the station, its state, what it plays now, the neighboring channels with their distance; the rail under the globe |
| World | The time band: the world's longitudes unrolled, shaded by where it is day, dusk and night now, each country a mark at its longitude | The country's stations in a glass list under it |
| Favorites | A window per favorite, showing its city's sky now: the local time, day / twilight / night from the sun's height there, the weather | Ordered by local time, earliest first |
| History | A polar star chart: each city listened to is a star, consecutive listens joined by arcs, the latest one dashed | The listens by day in a glass list beside it |
| Settings | Appearance as three preview windows | Two columns of glass cards |
| Player | The cover as a record, turning while sound plays | Name, now playing, the live spectrum, transport, volume, sleep timer, the station's facts |

The live spectrum stays on Player only: the second stream decodes spectra only while a spectrum is on screen, and the
capsule is on screen all the time.

## Phone layout ("night sail")

One 16-point margin on phones: the header, panels, the station's card, the player capsule and the tab bar share
its two edges. Panels take `radius-xl`; rows 60 tall with 44pt / 48dp targets. The header starts under the status bar: eyebrow (`text-xs` mono, `primary`),
title (`text-3xl` bold; Discover's city `text-5xl`), glass buttons (40) on its trailing edge. Content ends above the
player capsule (56 tall, 8 above the tab bar), so nothing scrolls out from under it unseen.

| Page | Phone |
| --- | --- |
| Discover | The city is the page's title; the globe takes the width; the rail under it; the station's glass card at the foot (state, name, what plays, favorite, play) opens upward into the neighboring channels |
| World | The time band, three screens wide, scrolls sideways under the finger and centers the chosen country; its stations in a glass list |
| Favorites | The sky windows in two columns |
| History | The star chart, then the listens by day, in one scroll |
| Settings | Glass cards; appearance as three previews |
| Player | The bottom sheet: the record turning while sound plays, the spectrum, the controls |

## Tokens (`theme.json`)

- **Surfaces**: `background`, `sidebar`, `raised`, `raised-2`, `hover`, `press`, `border`.
- **Text**: `foreground`, `muted-foreground`; accent `primary` (amber `#ffb86d` dark / rust `#a4502b` light) with `primary-foreground`.
- **Status**: `on-air` (live green), `destructive`.
- **Instrument** (same in both appearances): `instrument`, `instrument-edge`, `instrument-line`, `instrument-foreground`, `instrument-muted`, `instrument-tick`.
- **Globe**: `globe-ocean`, `globe-ocean-deep`, `globe-land`, `globe-land-lit`, `globe-grid`, `globe-rim`, `globe-glow`, `globe-signal`, `globe-label`, `globe-target`, `globe-target-label`, `globe-tick(-major)`, `globe-disc` (the dark disc behind the phone's globe in light mode).
- **Atlas** (follows the appearance; the phone's globe and shuffle knob): `atlas-disc`, `atlas-ocean`, `atlas-ocean-deep`,
  `atlas-land`, `atlas-land-lit`, `atlas-dot`, `atlas-grid`, `atlas-rim`, `atlas-glow`, `atlas-signal`, `atlas-label`,
  `atlas-target`, `atlas-target-label`, `atlas-tick`, `atlas-tick-major`, `atlas-ring`, `atlas-knob-face`,
  `atlas-knob-face-hi`, `atlas-knob-tick`. Dark values equal the instrument globe; light values are a paper atlas.
  The globe takes `palette="instrument" | "atlas"` and reads every color from that set; `globe-night` / `atlas-night`
  tint the night side of the Canvas-only globe. Every platform draws the same globe, with no longitude dial.
- **Earth** (the dark appearance's orbital globe, `src/features/tuner/earth.ts`): `earth-ocean`, `earth-deep`,
  `earth-glint`, `earth-land`, `earth-land-lit`, `earth-ice`, `earth-night`, `earth-dusk`, `earth-cloud`, `earth-air`,
  all drawn from the brand's ink-teal and sage rather than photographic blues. The light appearance keeps the atlas
  under the same light shader (`atlas-night`, `atlas-dusk`, white clouds). `atlas-city` / `globe-city` are the city
  lights.
- **Glass**: `glass`, `glass-edge`, `glass-selected`, `scrim`.
- **Radii**: `radius-sm` 5, `radius` 9, `radius-lg` 12, `radius-xl` 18, `radius-pill` 28.
- **Art palettes** are data (`ART_PALETTES` in `src/data/stations.ts`): each station's generated cover picks one by its id.

No raw colors in presentation code; the globe and covers compute alpha variants from tokens only.

## Type and icons

- System font; `font-mono` for coordinates, versions, call signs and stream quality. Nothing under 12pt but tab labels and the rail's call signs.
- Tuner city 46pt (desktop) / 36pt (phone), tracking tight; page titles 20 / 22pt.
- One linear icon family (`src/ui/icons`, 28 glyphs): 24pt grid, 1.65 stroke, round caps and joins; `tune` is drawn from
  the app icon's arcs. Icons go through `ui/Icon` (sizes 12/16/18/21/24, tones from tokens). No emoji, no text glyphs.
- App icon: `assets/icon/icon.png` (1024, full bleed for iOS), `icon-macos.png` (824 tile inset with shadow),
  Android adaptive foreground/background/monochrome, all generated from `icon.svg`.

## The `ui` layer (`src/ui`)

`Icon`, `Button` (primary / secondary / ghost / outline / instrument / glass; sm / md; phones get 44pt / 48dp),
`IconButton` (ghost / instrument / tinted / glass; presses reach the touch target past a smaller look, desktop tooltip), `PlayButton` (glyph swap + connecting ring), `Slider`, `Select`,
`Segmented`, `ChoiceCards` (a choice shown as pictures: the appearance's previews), `Chips`, `SearchField` (field / glass), `Caption`, `Eyebrow` and `PageTitle` (a desktop page's mono line and its title, `page` or `display`), `SectionLine`, `Group` / `Row`, `Mono`, `Badge`, `Empty`,
`ProgressBar`, `LiveMark`, `Glass` (panel / capsule: native Liquid Glass on macOS 26 and iOS 26, a blurred `glass` fill elsewhere), `NavCapsule` (the desktop's navigation), `ChoiceSheet` (phone sheet of choices), `toast()` / `Toaster`. `Select` has an `icon`
variant (the desktop's sleep-timer alarm). Each wraps its `nsh/base` counterpart; features never style controls.

## Motion tokens (`src/ui/motion.ts`)

`instant` 120 · `fast` 160 · `base` 240 · `slow` 360 · `globe` 480 ms; easings enter (ease-out cubic), move
(ease-in-out cubic), leave (ease-in quad), settle (0.22, 1, 0.36, 1); distances 4 / 8 / 16; scales press 0.97, icon 0.95.
Playback loops (`motionBeat`, half-periods): on air 900, waiting for sound 700, the disc's ring 1100 ms; the folded
record turns once in `recordTurn` 12 s. `touch` is the phone target (44pt / 48dp); `reach(side)` widens presses past a
smaller control to it.

## Motion inventory

Reduced motion: lines land at their end state at once unless noted. Known gaps: the spectrum keeps updating, the
weather sky's fade and some press transitions are not yet guarded.

Unseen motion rests: every endless loop, the live shaders, the spectrum and the minute clock stop while the app is in
the background (`unseen()` in `ui/motion.ts`), and the tuner's (city lights, clouds, weather sky) also while the phone's
player sheet covers the page. Endless loops ask for a capped frame rate (`loopRate`): 30 Hz for breaths and the
record, 15 Hz for the city lights.

| Screen | Change | Tool and tokens | Verified |
| --- | --- | --- | --- |
| All | Press on buttons, rows, tabs | `active:scale-[0.97]` (icons 0.95), transition 150ms, plus press wash | macOS, iOS |
| All | Hover on controls (desktop) | `hover:bg-hover` wash, 150ms | macOS |
| All | Section changes | Page cross-fades in rising 6pt, `base`, enter | macOS, iOS |
| All | Favorite toggled | Heart glyph fills (tone swap) + toast slides up 8pt and fades, leaves scaling to 0.95 | macOS, iOS, Android |
| Discover | Globe turns to a tuned station | JS tween of the view centre, `globe` 480ms, ease-out cubic | macOS, iOS, Android |
| Discover | Drag the globe | 1:1 under the finger (57.3/R °/pt), longitude and tilt (±65°); no easing while held | iOS (held drag screenshot), macOS 59 fps |
| Discover | Looking around (drag) | A reticle marks the middle; the station nearest it on the sphere is the cursor (its ring and name with a play mark), a selection haptic and a soft click as it changes; a dotted signal line runs back to the tuned station, a ring at its end or a chevron at the limb when it is behind | iOS |
| Discover | Release a drag | Coasts with the gesture's velocity (0.22s worth, ≤90°, ease-out) and stops where it is: nothing is tuned | iOS |
| Discover | Hold still on the cursor | After 220ms a lock ring fills around it (600ms, JS-drawn), then a medium impact, a clunk, and the globe snaps onto the station it tunes | iOS (screenshots) |
| Discover | Crowded cities | Three or more stations within 22pt of the cursor fan out on a ring around it, each with a leader to its place | iOS |
| Discover | Zoom | Pinch scales the view natively and redraws at the new zoom on release; double-tap toggles 1× / 2.2× (`base`, ease-out); Control-scroll and touchpad pinch zoom live; the globe is clipped to its circle | iOS (double-tap screenshot) |
| Discover | Tuning sounds | A soft generated click as the cursor passes a city and a clunk on lock; off in Settings | — |
| Discover | Tap a city, or the cursor's name | Tunes it; the globe snaps onto it; the signal line's end turns home; a double-tap elsewhere zooms | headless |
| World | Swipe between countries | Native paging scroll, a page per country (only the page in view and its neighbors are made); the time band follows: its mark moves to the country, and on phones the band scrolls it to the middle (animated `scrollTo`, still under reduced motion) | iOS |
| Lists | A station row opens its details | Bottom sheet on phones, right-side sheet on the desktop, sliding with the platform's sheet motion; the row's play button plays at once | iOS |
| Settings | Check for updates | The button's icon turns into a spinning arc (native loop, 900 ms linear; still under reduced motion) for at least 0.7 s | iOS |
| Discover | City lights | Night-side cities breathe on one native loop (`AnimatedValue`, 9 s linear, 15 Hz) read through six phases; large cities steadier, small towns quicker and deeper. Over the shaders each size flickers in two phases, six Canvas layers drawn at full strength whose opacity the loop moves, so the flicker redraws nothing (close to the per-light alpha, not identical where halos overlap); the loop stops while no light in the round view faces the viewer, and rests in the background or under the player sheet; the Canvas-only globe keeps six phases drawn light by light; still under reduced motion | iOS, macOS |
| Discover | Clouds and daylight | The light shader turns the clouds with the globe and drifts them east (a uniform stepped once a second: under half a point a step, so the shader draws once a second); night and the twilights follow the real sun per pixel; clouds hold still under reduced motion | iOS, macOS |
| Discover | Night moves | The night caps and the sun's highlight follow the real sun, redrawn on the minute; no tween (it moves 0.25° a minute) | iOS |
| Discover | City name changes | Rises 8pt and fades in, `base` | macOS |
| Discover | Rail moves to the new station | Rail slides by the slot count toward the move, `base`, ease-in-out | macOS |
| Discover / Player / dock | Play ↔ pause | Old glyph shrinks to 0.4 and fades while the new one grows in, `base` | macOS, iOS |
| Discover / Player / dock | Connecting / reconnecting / buffering | Ring around the glyph breathes (700ms each way, 30 Hz) until sound plays | macOS |
| Lock screen / Dynamic Island (iOS 16.2+) | Live Activity | The station as a record in its cover colors with a ring in the state color, its name, place or track, and the state mark; it draws only when the app updates it (no motion of its own); a pause stays 10 min, a failure 1 min, then it ends | iOS (package; the renderer draws it) |
| Every player surface, the current row, details | Stream state | One state for all: amber dot pulsing quicker (700ms) while waiting for sound, sage dot breathing (900ms) on air (both 30 Hz), still red dot and the reason with Retry on a failure, still muted when paused; the phone dock's second line and the current row say it; still under reduced motion | iOS |
| All | On air | Live dot breathes (900ms each way, 30 Hz); still when paused | macOS, iOS, Android |
| Player | Live spectrum | 48 hairline bars (2 pt) from the stream itself (MP3: mel bands 40 Hz–12 kHz, each on its own auto-gain mixed with a shared scale; AAC: the level's last seconds moving left), lined up with the playback clock; JS sets targets 30×/s from the peak of the last 45 ms and each bar runs a native 33 ms linear timing to it; rises at once, falls 5.5 heights/s; settles to dots when paused (`slow`, ease-out); reduced motion sets without timing | iOS |
| Discover | Weather sky | A shader behind the tuner draws the tuned city's weather: three depths of rain leaning with the wind, snow drifting and swaying, clouds drifting, low fog bands, storm flashes, twinkling stars on a clear night, a still warm glow on a clear day (draws once); it fades out toward the page. Another city's weather fades out (`base`, ease-in) and in (2 × `slow`, ease-out). Reduced motion keeps the sky's tone and clouds, no falling rain or snow The shader reads a clock the app runs natively at 20 Hz for rain, snow and storms and 15 Hz for drifting clouds, fog and stars, not the display's rate. It draws at half size and is scaled up twice: every frame is drawn at the screen's scale, so its pixels are its cost. | iOS |
| Player | Sleep timer set | The alarm beside the favorite tints primary with its countdown beside it, each second (tabular numbers); choices in a sheet on phones, a popup on desktop | iOS |
| Player | Now playing changes | The track card (below volume, so it opens downward) appears or its title changes in place; no motion (it changes every few minutes). The sheet keeps one height; its content scrolls | iOS |
| Player (phone) | Player opens / closes | Native bottom sheet with a visible grabber and swipe to close | iOS |
| Desktop navigation capsule | Current section | One amber highlight slides to the item, `base`, ease-in-out; hover wash `instant`; press 0.95; tooltip after 600 ms | macOS (placement; the slide not filmed) |
| Desktop player capsule | Play ↔ pause, connecting | The play control's glyph swap and breathing ring; the state mark breathes on air | — |
| World (desktop) | Country chosen on the time band | The country's mark fills amber and its label turns primary, `fast`; the list pages to it (animated `scrollTo`) | — |
| World (desktop) | Sun on the band | Moves with the clock, redrawn on the minute; no tween (a quarter degree a minute) | macOS |
| Favorites (desktop) | Hover / press on a window | Its edge brightens and a wash comes in, `instant`; press 0.97 on the soft settle; no lift | — |
| Favorites (desktop) | Local time and sky change | Redrawn on the minute; no motion | macOS |
| History (desktop) | A listen arrives | The chart redraws with the new star and arc; no motion (it changes when tuning, not while looking) | macOS |
| Settings (desktop) | Appearance chosen | The chosen preview's ring and label take the primary color, `fast` | macOS |
| Player (desktop) | Sound plays | The record turns (12 s a lap, 30 Hz) only on air and stops where it is on a pause; still under reduced motion | — |
| Phone tab bar | Current tab | One glass pill slides to the tab, `base` | iOS, Android |
| Phone player capsule | Sound plays | The cover in it turns as a record (12 s a lap, 30 Hz) only on air and stops where it is; still under reduced motion | — |
| Discover (phone) | The station card opens / closes | The card, anchored at its foot, grows upward at once; the neighbors rise 8pt and fade in (`base`, enter), and leave at once; its chevron turns 180°, 200 ms; instant under reduced motion | — |
| World (phone) | A country chosen | The band scrolls to center it (animated `scrollTo`, still under reduced motion); its mark fills amber, `fast`; it opens centered on the tuned station | iOS (positions) |
| Phone header | Search opens | Field slides in 16pt and fades, `base`; Cancel closes at once | iOS |
| Settings | Update progress | Progress bar width transition 200ms | iOS, Android (OTA) |
| Discover | Shuffle knob turned (phone) | Knob dial turns 2.5 laps (`timing`, ease-out, 1500 ms) while the globe makes one extra lap and decelerates (ease-out quartic, 1500 ms) onto a random city; light haptic on the turn, selection haptic on landing | iOS (screen recording frames) |
| Discover | Update ready | The ready bar appears at the top of Discover with the platform's action | macOS, Android |
| Lists | Rows | No entrance wave: lists are short and refetched often | — |

## Scrolling

Every scrolling surface hides its scroll indicator (`scrollbar={false}`); content edges, the floating bars' insets and
list rhythm carry the position instead.

## Interaction

- Shuffle: on phones a tuning knob in the tuner header, drawn from the app icon's arcs on the dark `globe-disc`; on the
  desktop a labeled button beside the directory. Both play a random station of the band.
- Updates: a release build checks once after start and only says a new version is there (a bar on Discover, the card
  in Settings, with when it last checked); nothing downloads until the listener taps Update. Then it downloads and
  verifies: macOS restarts into it; phones that can quit (iOS installers from 1.1.20, Android from 1.1.21) do so once
  the app is in the background with nothing playing, so the next open runs it; older Android installers close at once,
  older iOS ones say to swipe the app away.
- First launch: the device's approximate location (or the network address's) tunes the nearest station once, and a
  locate mark sits before its city while it is the nearest.
- Stations in lists open their details (cover, place, local sky, Play, favorite, about); Play there closes them and
  leaves the station to the mini player.
- Live Activity (iOS 16.2+, `store/media.ts`): follows the play state from the first play; a pause stays 10 min and a
  failure 1 min before it ends, timed by the system (the card ends at once and stays up that long, so a suspended app
  cannot leave it); swiping the app away while it plays ends it (installers built after 1.2.1); quitting for an
  update ends it, and one left by a killed run is cleared at launch.
- Spectrum and now playing: the platform player gives no samples, so `store/tap` opens a second connection to the
  stream (with `Icy-MetaData: 1`) 0.4 s after the player asks for it, while the app is in front (or a timer waits for
  the track to end), and
  analyzes it (`src/audio/stream-analyzer.ts`, minimp3's Layer III front end up to the spectrum). Its stream time is
  mapped onto the player's by `heard = player position − (tap request − player request)`: both connections get the
  same server burst, so a slice plays when the player has played that much; starting with the player, it has the
  first second already. It doubles the stream's data while it runs.
- Drops: a live stream that ends, errors on the network or waits for data over 12 s reconnects to its live point
  (1, 2, 4 s apart, while the app is in front) before it reports a failure. On iOS a pause the system made shows as
  paused; Android's player handles audio focus itself.
- Background audio (`store/media.ts` over `ext/roveband-media`, where the installer has it): the playback session is
  taken as a stream starts; Now Playing shows the track (or the station) with the station under it; remote commands
  play, pause, toggle and step the band; a call or Siri pauses it and, when the system marks the end resumable,
  reconnects to the live point; another app taking the audio is left alone; unplugged headphones pause it. Drops
  reconnect in the background too. Android shows the same in a media notification from a foreground service.
- Tuning while paused only selects; while playing it switches the stream (one `AudioPlayer` at a time).
- Stream failures (network, decode, timeout 15s, a live stream ending) show the reason and a retry; the app keeps working.
- Search: local band and favorites at once; Radio Browser after a 350ms pause, cached 10 min, server failover.
  Directory results leave out advocacy broadcasters (`LEFT_OUT` in `store/radio-browser.ts`) and name Hong Kong,
  Macao and Taiwan as regions of China.
- Keyboard: globe is focusable (`adjustable`), arrows step the band; every control is a `Button`/`Toggle`/`Slider`
  with a label; tooltips on desktop icon buttons; Android back steps out of a section to Discover.

## Finishing checklist (dark and light, macOS and iOS; Android dark)

- Radius: panels, groups and sheets' lists 12, controls 5–9, pills full, glass bars 28 (iOS) / 18 (Android), covers 5/9/12 — consistent.
- Typography: one scale; mono only for data. Passed.
- Spacing and alignment: 28pt desktop margins, 12–16pt phone; rows 54–62pt. Passed.
- Color: tokens only; the tuner and its globe follow the appearance on every platform. Passed.
- Hover / pressed: every control (see inventory). Passed on macOS.
- States: idle, connecting, playing, buffering, error + retry, empty favorites / history / search. Passed headless and on screen.
- Motion: inventory above, verified lines marked.
- Desktop (night sail), dark and light at 1180 × 760 on macOS 26.4: every page shot and read; the minimum window (860 × 600) is not yet checked.
- Phone (night sail), dark and light on an iPhone 17 Pro simulator (iOS 26.5) and an API 35 emulator: every page shot and read. Content panels take the blurred fill on phones: Liquid Glass's lens refracted the page's title into their edges.
- Known gaps: iOS 26 Liquid Glass refracts list content under the tab bar strongly (system material); Radio Browser
  country names come in English for API stations.
