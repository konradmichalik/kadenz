# Contributing

## Requirements

- Python 3 (or any static file server)
- Chrome or Edge for Web Bluetooth. Other browsers can run the demo mode.

There is no build step and no dependency install. Unit tests for the pure helpers run with `node --test tests/`.

## Preparation

```sh
git clone https://github.com/konradmichalik/kadenz.git
cd kadenz
python3 -m http.server 8000
```

Open `http://localhost:8000/?demo` to use the simulated bike. Pairing a real bike needs `localhost` or HTTPS.

## Project structure

| Path | Holds |
| --- | --- |
| `js/app.js` | Screens, ride loop, events |
| `js/ftms.js` | FTMS parser, real and simulated bike |
| `js/programs.js` | Phase types, programs, duration and intensity scaling |
| `tests/` | `node --test` unit tests for video link parsing and speed selection |
| `js/video.js` | Optional YouTube video during a ride: link parsing, API loading, cadence-coupled speed |
| `js/fit.js` | FIT encoder |
| `js/store.js` | Settings, ride history and the samples of the last 5 rides in `localStorage` |
| `js/icons.js` | Tabler icons and logo |
| `css/app.css` | Styles for phone and tablet |
| `sw.js` | Offline cache |

## Releasing

Set a new release number with every change to an app file:

```sh
scripts/release.sh 11
```

It updates the `?v=` query on the app files in `index.html`, `js/app.js` and `sw.js`, the service worker cache name and `version.json`. The changed URLs bypass stale caches, and a running app compares itself with `version.json` and offers a reload. Pick a higher number every time; the app shows its number on the connect screen.

## Submit a pull request

Branch from `main` and use `<type>: <description>` commit messages (`feat`, `fix`, `refactor`, `docs`, `chore`). When behaviour changes, update the affected documentation in the same pull request.
