# Puzzle Challenge – stopwatch + leaderboard kiosk

A web app for the Android touch screen beside the real jigsaw puzzle.
START → 3-2-1-GO → stopwatch runs → FINISH → player types a name → leaderboard (top 10).
Everything is saved on the screen itself, so it works without internet.

## Your files: drop them in `assets/` with these exact names

| File | Use | Best format |
|---|---|---|
| `assets/brand-logo.png` | Optional small brand logo (bottom-left). Not used now: the video already shows the leaf mark | **PNG transparent**, about 400×400 px |

The "PUZZLE CHALLENGE" title and the "TOP 10" leaderboard heading are drawn by the app itself (text styled in `css/style.css`), not image files.
| `assets/bg.mp4` | Looping background video | **MP4, H.264 video, no audio track**, 1080×1920 portrait (match the screen), 30 fps, 4–8 Mbit/s, ideally under 20 MB, first and last frame matching for a seamless loop |

Without the video, the app shows an animated blue background.
Video is always muted (browsers only autoplay muted video).

## Putting it online (needed once, so the screen can install it)

Any static host works: GitHub Pages, Netlify, or your own domain. Upload **all files and folders** as they are.
It must be served over **https** for offline mode to work.

GitHub Pages: create a repository → upload the folder contents → Settings → Pages → Branch `main`, folder `/` → open the link it gives.

## Setting up the Android touch screen

1. Open the link in **Chrome** while online. Wait about 10 s (it downloads everything, video included).
2. Chrome menu ⋮ → **Add to Home screen / Install app**. Open it from the home-screen icon: it runs fullscreen with no address bar.
3. From now on it works **without internet**. Scores stay on this screen.
4. Recommended Android settings: Display → screen timeout to the longest (the app also asks the screen to stay on), and turn on **Screen pinning** (Settings → Security → App pinning) so players can't leave the app.

Do not clear Chrome's site data on the screen: that deletes the scores. Export a CSV first (see Admin).

## Staff admin

Press and hold the **top-left corner for 3 seconds** → PIN **2580** (change `ADMIN_PIN` in `js/app.js`).
- Delete a single entry (tap DELETE twice)
- Export all players as CSV
- Clear the whole board (tap twice)

## Settings (`js/app.js`, top of the file)

Countdown length, top-N rows, how many players to keep (default 500, top 10 never removed), idle timings, PIN, sound on/off.

## Updating after upload

Change the file, then raise `VERSION` in `sw.js` (e.g. `v1` → `v2`) and upload. The screen picks it up the next time it is online and the app is reopened.

## Test on a computer

```
python -m http.server 8080
```
then open http://localhost:8080 in Chrome (use device toolbar → a portrait size).
