# Working on Emulsion

This repository is the app itself, served by GitHub Pages from `main` at https://dannyhumming.github.io/emulsion/ and used from the Home Screen of the owner's iPhone 14 Pro. Whatever lands on `main` reaches that phone by itself.

## After every change

1. If people should notice it, raise `VERSION` in `js/version.js`. `NEWS` is one plain sentence shown once after the update, or empty.
2. `python3 tools/stamp.py`. It writes the fingerprints of all files into `sw.js`. **Without it the change never reaches the phone.**
3. `python3 tools/check.py some-folder` and look at the screenshots.
4. Commit and push to `main`. Pages needs a minute or two. The phone fetches only what changed, in the background. The app on the screen stays as it is, its next start is the new version.

## Never

- Never delete or rename the caches `emulsion-items`, `emulsion-thumbs`, `emulsion-files`, `emulsion-kv` or the private folder `emulsion`. They hold the owner's only copies of his pictures. `sw.js` may only touch caches that begin with `emulsion-app-`.
- Never change the shape of stored items without reading old ones too. `complete()` in `looks.js` fills settings that are missing in older looks.
- Never put anybody's pictures, reports or private looks into this repository. It is public.
- Never throw away an original. Looks are only baked into exported copies.

## What iPhones do (checked December 2026, iOS 26 and 27)

- There is no `apple-mobile-web-app-status-bar-style` on purpose. With `black-translucent`, iOS 27 blurs the top of the app and leaves a dead strip. Instead `#edge`, an opaque fixed strip of 11 px, gives the status bar its colour (WebKit bugs 301994, 313800, 336512). It must stay opaque, wider than 90% of the screen and taller than 10 px. iOS reads this setting only when the icon is added.
- A Home Screen app is asked for the camera at every start (WebKit bug 327237). So the camera is never stopped when the app goes to the background: a muted camera returns without a question, a stopped one asks after a minute. `Finder.nurse()` brings a stuck one back.
- Motion (`js/level.js`) also asks once per start and only after a tap, so it stays off until the owner wants it.
- Under memory pressure a 12 megapixel canvas can come back empty without any error. `takePhoto()` checks for that and takes the frame from the GPU instead.
- The live stream arrives in ordinary video colours, kept originals in Display-P3. `open()` in `shaders.js` undoes the phone's tone curve in the stream's primaries for both, so a kept picture glows exactly like the viewfinder. `check.py` measures it.
- The share sheet needs a fresh tap. `Share.warm` tells whether the last one still counts.
- The owner opens the page with Chrome, so instructions never mention Safari.

## How it renews itself

- A new `sw.js` fetches and checks its files, then takes over at once (`skipWaiting` in `install`). Do not go back to letting it wait for a message from the page: Chrome puts that change off for minutes while the page draws or loads. Tried and measured in December 2026.
- An iPhone that is closed in between starts with the new version without an `activate` event (WebKit stores it as soon as it is installed). So the page sends `tidy` a while after each start, and only copies older than the running one are thrown away. `MADE` tells which one is older.
- If a start fails, `trouble()` in `index.html` opens the app once more. A repaired version still arrives when the page itself is broken, because the browser looks for a new `sw.js` by itself.

## Taste

Deep night indigo, bone text, lamp amber, Fraunces and Instrument Sans, winter nights with warm windows. Elegant and minimal. Few words, all of them plain English, no jargon in anything the owner reads. The colours of the film looks were tuned by eye against stills, so change them only on request.

`tools/check.py` cannot stand in for a real iPhone. When something is wrong there, ask for Settings, Camera report.
