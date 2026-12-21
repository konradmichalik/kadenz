# kadenz.

Indoor cycling apps tend to steer by power or resistance. kadenz. steers by **cadence**: a dependency-free PWA for exercise bikes that speak Bluetooth FTMS (Fitness Machine Service), where every phase has a target rpm range. Built against the data layout of a MERACH S26S; other FTMS bikes should work but are untested.

> [!WARNING]
> kadenz. is a private hobby project, built for my own exercise bike. It comes without support, guarantees or a release schedule, and parts of it (like the MERACH vendor channel) are reverse-engineered and may break with other bikes or firmware. Feel free to use or fork it, but at your own risk.

<p align="center">
  <img src="docs/images/home.png" alt="Home screen in demo mode with the programs Intervalle, Pyramide and Grundlage" width="280">
  &nbsp;&nbsp;
  <img src="docs/images/ride.png" alt="Ride screen in the target zone: large cadence of 73 rpm, target range 65 to 75, workout profile, speed, distance and calories" width="280">
</p>

<p align="center">
  <img src="docs/images/ride-landscape.png" alt="Two-column ride screen on a phone in landscape: cadence and target on the left, target gauge, profile and values on the right" width="400">
  &nbsp;&nbsp;
  <img src="docs/images/history-tablet.png" alt="Ride history on a tablet in landscape: list of rides on the left, detail with cadence chart and time in zone per phase on the right" width="300">
</p>

## ✨ Features

- **Cadence programs**: Intervals, Pyramid, Endurance, Tabata, Cadence ladder and free ride. Phases carry a target rpm range and a resistance knob hint.
- **Adjustable**: 15 to 60 minutes for scalable programs, intensity shifts targets by ±5 rpm.
- **Live screen**: the whole screen shows where you are – lime in the target zone, blue when you should pedal faster, orange when you should ease off. Very large cadence, target gauge, workout profile with history, speed, distance, calories.
- **Video** (optional): a YouTube ride next to your values on iPad and in landscape, above them on the iPhone. It plays muted, follows your cadence in coarse speed steps (e.g. 0.75× / 1× / 1.25×) and stops when you pause. Four suggested rides, or paste your own link.
- **Hands-free**: auto-pause when you stop pedalling, phase-change beeps, screen wake lock.
- **After the ride**: time in zone per phase, ride history screen (`localStorage`, last 100 rides), FIT export for Strava, Garmin Connect or intervals.icu.
- **Phone and tablet**: portrait phone layout, a two-column ride screen for a phone in landscape, landscape tablet layout (history as list and detail side by side), installable, offline after the first visit.
- **Demo mode**: simulated bike, no hardware needed.

## 🔥 Installation

### Requirements

| Platform | Browser |
| --- | --- |
| macOS, Windows, Android | Chrome or Edge |
| iPhone, iPad | Safari with the WebBLE extension (iOS 26+), or Bluefy |
| Any other browser | No Web Bluetooth: demo mode only |

Web Bluetooth needs a secure context; `localhost` counts.

### Deploy

No build step. Upload the folder to any static HTTPS host, for example GitHub Pages. Bump `VERSION` in `sw.js` with every release, otherwise installed clients keep the cached files.

## 🚀 Quick start

Open the [live app](https://konradmichalik.github.io/kadenz/) in a supported browser, or [try it with the simulated bike](https://konradmichalik.github.io/kadenz/?demo). To run it locally:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/?demo` to start with the simulated bike, or without `?demo` to pair a real one.

## 📖 How it works

- Connects to the FTMS service `0x1826` and listens to Indoor Bike Data `0x2AD2`. Reads features from `0x2ACC` and firmware from `0x180A/0x2A26`.
- Sends *Request Control* and *Start* to the control point `0x2AD9`, because some bikes only stream afterwards. Failures are ignored.
- Never sets resistance. The S26S has a manual knob, so the app only reads.
- Falls back to `navigator.webble` where `navigator.bluetooth` is missing.
- Uses `writeValue()` where `writeValueWithResponse()` is missing (Bluefy) and retries `startNotifications()` while the bike is busy. Packets shorter than their flags announce are parsed as far as they go.
- Holds the last cadence between packets. The hold window adapts to how often the bike reports a cadence above 0 (2.5 × the typical gap, 4–20 s), so bikes that report only every few seconds, or send cadence 0 in between, don't fall into auto-pause. After the window without cadence the rider counts as stopped and the ride pauses 2 s later.
- MERACH bikes: reads the vendor channel FFF1 next to FTMS and takes the cadence from its crank revolution counter. It reacts within about one crank turn, while the bike's own cadence value (FTMS and vendor alike) is smoothed over 4–10 s. The vendor channel also keeps reporting after the bike resets its session following a few idle minutes, when FTMS only sends zeros; kadenz then sends FTMS "Start" again (at most every 15 s). Without that channel, FTMS is used as before.
- Diagnostics mode (connect screen): logs every Indoor Bike Data packet with timestamps and, when switched on, also subscribes to the other FTMS characteristics and the vendor services FFF0/F8C0. The log can be shared or copied from the "Bluetooth-Protokoll" screen.
- Checks `version.json` when it comes back to the foreground and offers a reload when a newer release is online (not during a ride). The running version is shown on the connect screen.
- Video uses the YouTube IFrame API, loaded only when a ride with video starts, so the device contacts YouTube only then. The picker shows no thumbnails for the same reason. The playback rate is the offered rate closest to cadence ÷ middle of the target range (0.5×–1.75×), changed at most every 3 s. Videos whose channel forbids embedding show a note and the ride continues without video. Selection and own links are stored locally.
- Errors never blank the screen: a failing screen shows an error page with a way back, other errors show a short notice and a running ride keeps counting.

> [!NOTE]
> FIT export works for the last 5 rides; older rides keep their summary but not their samples.

## 🧑‍💻 Contributing

Please have a look at [`CONTRIBUTING.md`](CONTRIBUTING.md).

## 💎 Credits

Icons: [Tabler Icons](https://tabler.io/icons) (MIT). Fonts: Inter Tight and Geist Mono, self-hosted in `fonts/` ([OFL](fonts/OFL-InterTight.txt), [OFL](fonts/OFL-GeistMono.txt)).

## ⭐ License

This project is licensed under the [MIT License](LICENSE). The bundled fonts keep their own OFL licenses.
