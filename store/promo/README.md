# Promo video and photos (Premium free until Jan 15)

Made only from the real app (no AI images), in English or Spanish: set
`PROMO_LANG=es` for every step below (recording and layers).

1. Record the app (from `app/`, after `npm run build`). `promo-media.ts` isn't a
   `.spec`, so point Playwright at it with a config whose `testMatch` takes it:

   ```sh
   PROMO_OUT=/tmp/promo npx playwright test -c <config with testMatch: /.*\.ts$/> --trace off --timeout 500000 e2e/promo-media.ts
   ```

   For each scene it writes `stills/<scene>.png` and a screen recording in
   `frames/<scene>/` (`list.txt` is an ffmpeg concat list). `PROMO_SCENES=home,photo`
   records only those.

2. Layers and photos: `PROMO_OUT=/tmp/promo node store/promo/compose.mjs`
   (set `CHROMIUM=/path/to/chromium` if Playwright's own browser isn't installed).
   Photos go to `photos/` (feed 1080×1350 and stories 1080×1920).

3. Video: `PROMO_OUT=/tmp/promo PROMO_MUSIC30=music30.wav PROMO_MUSIC15=music15.wav python3 store/promo/video.py`
   makes `out/fitness-life-premium-ad-30s.mp4` and `-15s.mp4` (1080×1920, 30 fps).
   The music is an original 128 BPM instrumental, already cut to 30 s and 15 s
   with its hit where the end card is fully in (24.375 s and 11.25 s); every
   cut starts on a beat.

Headlines and the scene order are in `SCENES` in `compose.mjs` and `ORDER` in `video.py`.
After January 15 the end card and photos must not say "Premium free" any more.
