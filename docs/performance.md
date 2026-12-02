# Performance and battery

What Roveband does to stay light on the battery, and how it was measured.

## Rules the app follows

- **Nothing runs that no one sees.** In the background (`lifecycle()`), loops, live shaders, the spectrum, the minute
  clock and weather polling rest; under the phone's player sheet the globe and the weather sky rest too.
- **Slow motion asks for a slow frame rate.** Endless loops request 15–30 Hz (`loopRate` in `src/ui/motion.ts`): a
  breath, a turning record and the city lights look the same as at 60 or 120 Hz.
- **Shaders draw at the scene's rate, not the display's.** The weather sky reads a clock the app runs natively at
  20 Hz for rain, snow and storms and 15 Hz for drifting clouds, fog and stars, instead of `nsh.time`.
- **A soft scene draws at a lower resolution.** Each shader frame is drawn at the screen's scale, so its pixels are
  its cost, more than its frame rate: on the device, lowering the rain from 30 to 20 Hz changed nothing measurable.
  The weather sky draws at half size and is scaled up twice, a quarter of the pixels.
- **Draw once, move by the compositor.** The globe's clouds step once a second through a uniform instead of reading
  `nsh.time` every frame; the city lights are six Canvas layers drawn once per view whose opacity a native loop
  moves, so the flicker redraws nothing. The loop stops while no light in the round view faces the viewer.
- **No size changes after a shader is made.** A shader view that is resized draws blank, so the phone globe is made
  once the screen's height is known.

## Real-device measurement (iPhone 13, iOS 27.0)

Instruments' Power Profiler attached to Roveband, a station playing, the same appearance and brightness for both
builds, 60 s per phase, each foreground phase recorded twice (the two agreed within 1%).

| Phase | 1.1.27 (before) | 1.1.29 (after) |
| --- | --- | --- |
| Discover, playing: Roveband CPU | 37% | 15% |
| Discover, playing: CPU impact | 1.42 | 0.10 |
| Discover, playing: GPU impact | 0.90 | 0.89 |
| Discover, playing: display impact | 1.84 | 1.82 |

The weather sky on a rainy city (Discover, same station, 60 s each):

| Build | Roveband CPU | GPU impact |
| --- | --- | --- |
| 1.1.32, rain at 20 Hz | 16.4% | 0.91 |
| 1.1.32, Reduce Motion on (the sky still) | 7.1% | 0.00 |
| 1.1.33, the sky drawn at half size | 16.1% | 0.47 |

Drawing a quarter of the pixels halved the GPU's share; the CPU's stayed, as most of it is the cost of each frame
(buffers, submission, compositing) rather than of its pixels.

The station's second stream (for the spectrum and the title) was the largest steady cost in front: its MP3
spectrum is decoded in the JS engine, which runs on an efficiency core. Since 1.1.34 it is decoded only while the
player shows the spectrum. Settings page, the same station, 60 s each:

| Build | Roveband CPU |
| --- | --- |
| 1.1.33 | 8.85% |
| 1.1.34 (spectrum decoded only in the player) | 3.18% |

In the background (1.1.31, Settings in front, the station heard playing the whole minute) Roveband used 0.4% CPU with
CPU, GPU and display impact at 0.00: the stream is fetched and decoded by the system's media service, not by the app.
Earlier background figures are left out: in 1.1.26–1.1.30 a tuning click could leave the audio session ambient, which
iOS silences in the background, so they may have measured a station that had stopped.

In front, the display is the screen's own cost; the GPU (the globe's and the weather's shaders, the tab bar's and the mini player's glass) is
what is left to work on.

## Simulator measurement

`nsh test --target ios --fps -v`, 20–30 s per scene on an iPhone 17 Pro simulator; the simulator draws nothing on
the GPU in the background, so background gains on a device are larger than these.

| Scene | Before 1.1.28 | After 1.1.29 |
| --- | --- | --- |
| Discover, night, paused | 59 fps, 53% CPU | 17 fps, 7% |
| Discover, night, playing | 59 fps, 50% | 31 fps, 8% |
| Settings, playing | 60 fps, 6.5% | 30 fps, 5.5% |
| Background, playing | 60 fps, about 6% | 0 fps, about 4% |
| Player sheet over Discover | 31 fps, 33% | 30 fps, 8% |

## Measuring it yourself

1. Connect the iPhone with a cable (Instruments drops devices connected over Wi-Fi), unlock it and enable Developer
   Mode.
2. Start a station in Roveband, then record:
   `xcrun xctrace record --template 'Power Profiler' --device "<device name>" --attach Roveband --time-limit 60s --output roveband.trace`
3. Read `ProcessSubsystemPowerImpact` (CPU, GPU, display and networking impact) and `ProcessCPUUsage` from the
   trace, in Instruments or with `xcrun xctrace export`. Some devices report no whole-phone power; compare impacts.
