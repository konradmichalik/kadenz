# kadenz.

Indoor cycling by cadence — a small, dependency-free Progressive Web App for exercise bikes that speak Bluetooth **FTMS** (Fitness Machine Service). Built for and tested against the data layout of a MERACH S26S, but any FTMS indoor bike should work.

- Programs made of phases with a **target cadence range** (Intervals, Pyramid, Endurance, Tabata, Cadence ladder) plus free ride
- Adjustable duration (15–60 min) and intensity (±5 rpm), knob hints per phase
- Live screen: big cadence number, target gauge, cadence history over the target bands, speed, distance, calories
- Animated landscape with a silhouette cyclist; pedalling and scrolling follow your cadence, the scenery changes with your cadence level
- Auto-pause when you stop pedalling, phase-change beeps, screen wake lock
- Summary with time-in-zone per phase, ride history in `localStorage`
- **FIT export** (Strava, Garmin Connect, intervals.icu …)
- Phone and tablet (landscape) layouts, installable, works offline after the first visit
- Demo mode with a simulated bike — no hardware needed

## Run locally

No build step. Serve the folder over HTTP(S) — Web Bluetooth needs a secure context, `localhost` counts:

```sh
python3 -m http.server 8000
# open http://localhost:8000 (append ?demo to start with the simulated bike)
```

## Deploy

Any static host works, e.g. GitHub Pages: push the folder to a repository and enable Pages for the branch. Bump `VERSION` in `sw.js` when you ship changes so clients pick up the new files.

## Browser support

| Platform | How |
| --- | --- |
| macOS / Windows / Android | Chrome or Edge |
| iPhone / iPad | Safari with the **WebBLE** extension (iOS 26+), or the **Bluefy** browser |
| Safari, Firefox (plain) | no Web Bluetooth — demo mode only |

The app uses `navigator.bluetooth` and falls back to `navigator.webble`.

## Bluetooth details

- Service `0x1826` (FTMS), notifications on Indoor Bike Data `0x2AD2`
- Features from `0x2ACC`, firmware from Device Information `0x180A/0x2A26`
- Sends *Request Control* + *Start* to the control point `0x2AD9` (some bikes only stream after that; failures are ignored)
- Resistance on the S26S is a manual knob, so the app only reads — it never sets resistance

## Structure

```
index.html            app shell
manifest.webmanifest  PWA manifest
sw.js                 offline cache
css/app.css           styles (phone + tablet)
js/app.js             screens, ride logic
js/ftms.js            FTMS parser, real + simulated bike
js/programs.js        phase types, programs, scaling
js/scene.js           animated landscape + cyclist
js/fit.js             FIT encoder
js/store.js           settings + history (localStorage)
js/icons.js           Tabler icons (MIT) + logo
```

Icons: [Tabler Icons](https://tabler.io/icons) (MIT). Font: Bricolage Grotesque (OFL, Google Fonts).
