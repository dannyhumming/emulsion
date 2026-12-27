# Emulsion

A film camera that lives in your phone. It shows the world through 1990s cinema film and Technicolor while you frame it, takes photos and 24 fps films, and always keeps the untouched original, so every look can be changed later.

**Open it:** https://dannyhumming.github.io/emulsion/

On an iPhone, open that page in Chrome, tap share in the address bar, choose Add to Home Screen, and start Emulsion from its icon. New versions arrive by themselves.

Everything happens on the phone. No picture is sent anywhere, there is no server, no account and no tracking.

## How it works

The camera picture runs through a small film laboratory on the graphics chip: the phone's own curve is undone, light spreads and glows, a virtual negative is exposed, grain grows in its three dye layers, and a virtual print is made from it. The characteristics of the films were worked out from the curves in Kodak's published data sheets. Emulsion is not made or endorsed by Kodak, Technicolor or any film studio.

There is no build step. The files here are the app.

| Where | What |
| --- | --- |
| `js/finder.js`, `js/camera.js` | viewfinder, lenses, taking pictures and films |
| `js/engine.js`, `js/shaders.js`, `film.json` | the film laboratory |
| `js/looks.js` | the film looks and every adjustable setting |
| `js/roll.js`, `js/dark.js` | gallery and darkroom |
| `js/film.js`, `js/raw.js`, `js/depth.js` | films, RAW files, background blur by distance |
| `js/store.js`, `sw.js`, `js/fresh.js` | what is kept on the phone, and how the app renews itself |
| `tools/` | `stamp.py` after every change, `check.py` for a quick test, `serve.py` to try it on a computer |

Works by other people that Emulsion uses are listed in `LICENSES.txt`.
