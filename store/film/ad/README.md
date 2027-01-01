# The story ad

An Arabic (Egyptian) 3D ad of a little over a minute and a half. Uncle Mahmoud gets a small wound on the stairs, the days go by and it
does not get better, he asks who will follow it up; the phone comes down spinning out of a whirl, and the app answers, part by part,
ending with the family at peace. Two shapes from the same source: 1920×1080 and 1080×1920, 30 pictures a second, with motion blur that follows how fast things travel on the picture.

Everything is built in code with [three.js](https://threejs.org) (MIT): the people, the places, the gauze, the phone. The pictures on
the phone are the **real app** with the made-up demo data. Music and effects are made by `sound.py` from numbers; no recordings are used.
The rendered films are not kept in the repository.

## Rules it follows

- The story never says that the app, or a product, healed the wound. It ends with "he knows how his wound is going". No diagnosis, no
  medical advice in the chat bubbles, no claim of approval or endorsement.
- The closing card says: an acted story, made-up names and figures, demo version, no diagnosis and no replacement for a doctor,
  emergencies 123; and, when there is a narrator, that the voice is made by AI.
- **Two swirls, kept apart.** TetraSol's own swirl (`store/assets/official/tetrasol`) is only turned and enlarged: never recoloured,
  mirrored or redrawn, and never inside our name. The roll of gauze at the end of the strip under «غير لي» is part of our own drawing:
  in the ad it is cut free along its own circle and turns, and a whirl of gauze (`Tornado` in `kit.js`) rises from it.
- The packs are the fronts from TetraSol's own pictures, turned upright and nothing more.
- No photographs of people. The clinicians' faces are the drawn ones of the demo data.

## What is where

| File                                  | What it does                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `script.py`                           | the story: shots, what is said, what is written, and when. Writes `www/timeline.js` and `say.json` |
| `www/kit.js`                          | the building parts: cloth ribbons, whirls of gauze, rolls, the phone, people, the 3D name, lights  |
| `www/shots.js`                        | the nineteen shots, one small world each                                                           |
| `www/engine.js`, `www/words.js`       | the camera, blur and cuts; the written words                                                       |
| `sound.py`                            | music and effects, following the timeline; adds the voices in `mix/<id>.wav` when there are any    |
| `shoot.cjs`, `one.sh`                 | single pictures, and the film in pieces                                                            |
| `letters.py`, `unwarp.py`, `grab.cjs` | 3D Arabic words; the packs and the large swirl; close pictures of the app                          |

## Making it again

Needs Node with Playwright's Chromium, ffmpeg, and Python with NumPy, SciPy, Pillow, OpenCV, fontTools, uharfbuzz and skia-pathops.

1. Put in `www/`: the four Alyamama fonts, `loader-swirl.png`, `tetrasol-logo.png` and `tetrasol-wordmark.png` (from
   `apps/mobile/assets/brand`), `brand.js` (made by `../brand.mts`), `faces/` (the demo portraits), `papers/` (from
   `apps/api/src/db/samples`, all stamped SAMPLE), and `three/` (`three.module.js` and `three.core.js` of three 0.188, with
   `RoundedBoxGeometry.js` and `SVGLoader.js` from its examples importing `three`).
2. With the local services, demo data and browser build running: the guide film's recordings (`../README.md`) → `www/shots`, and
   `DEMO_PASSWORD=… node grab.cjs` → `www/ui`.
3. `python3 letters.py`; the two pack pictures in `packs/`, then `python3 unwarp.py`.
4. `python3 script.py`, then `python3 sound.py`.
5. Look first: `node shoot.cjs l still 0.4 st/look 12 40 95`, then `python3 sheet.py st/look st/look.jpg 4`.
6. `one.sh l <piece> 24` and `one.sh p <piece> 24` for pieces 0 to 23 (finished pieces are kept).
7. `join.sh l wide.mp4` and `join.sh p tall.mp4`. Add `calm` at the end for the version without a narrator: a fifth slower, easier to read.
