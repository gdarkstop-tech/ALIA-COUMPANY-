# The app's guide film

An Arabic (Egyptian) film of about two and a half minutes that shows, on a phone, how each part of the app is used: ten numbered
parts from the home page to the clinicians' pages. Two shapes from the same source: 1920×1080 and 1080×1920.

Everything on the phone is the **real app**, recorded from the browser build with the made-up demo data. The rendered films are
not kept in the repository.

## Rules it follows

- The look is formal, like a public-service guide. It carries **no state emblem and no claim of government endorsement or approval**.
  Do not add one.
- "With the support of TetraSol" uses the official artwork unchanged (`store/assets/official/tetrasol`).
- The closing card says: demo version and made-up data, no diagnosis and no replacement for a doctor, emergencies 123, and that the
  narrator's voice is made by AI. The voice belongs to no real person: it was made from a written description.
- The films are presentation material, not store screenshots: those must come from the native builds.

## Making it again

Needs the local services, the demo data and the frozen browser build on :8081, ffmpeg, Playwright's Chromium and Python with Pillow,
NumPy and SciPy. Run from this folder.

1. Data: `db:reset`, `db:demo-day`, `db:open-demo`, `db:demo-wound`, then `filmdata.sql` (local demo database only; its dates are
   those of January 2027).
2. Screens: `SLOW=3 node shots.cjs find|visit|health|ask|store|family|doctor|nurse` (`ONLY=07b,07c` for some of them,
   `NURSE=<user id of the demo nurse>` for the visit). `rec.cjs` slows the page so no frame is missed, and notes every press.
   Then `python3 clock-11c.py`.
3. Voice: `VOXCPM_MODEL=<folder> python say.py voice.json voice` ([VoxCPM2](https://github.com/OpenBMB/VoxCPM), Apache-2.0).
   `voice/narrator.wav` is the reference made by the model from a description; it is not in the repository. Change a line in
   `lines.py` (what is shown) and in `voice.json` (what is said).
4. `npx tsx brand.mts` (the logo and the gauze), and put the fonts and the two TetraSol pictures in `www/`, with `www/shots` → `shots`.
5. `python3 mix.py lines`, `python3 tl.py` (the timeline; prints the length), `python3 music.py <length> bed.wav`, `python3 mix.py film`.
6. `node render.cjs l|p film part0.mp4 0 3` … for each part, join the parts and add `sound.wav`. `node render.cjs l still look 12 40`
   gives single pictures.

`focus.py` says which piece of the screen is enlarged beside the phone, and when.

The 3D story ad is a separate piece of work: see [`ad/`](ad/README.md).
