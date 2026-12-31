# ADR 0037: Measuring a wound on its photo

Status: accepted for the private test link; off in production until validated.

## Decision

A photo of a followed wound can be measured in three steps: the person puts a circle around the wound, the server proposes
the edge inside it, the person moves the line where it is wrong, and something of known size in the photo gives the scale.
The result is a measurement (length, width, area, outline, change since the photo before). It is never a diagnosis, a
judgement or a statement about healing.

- **The line is the person's.** The app proposes, the person confirms or corrects. The record says which: `SUGGESTED`,
  `ADJUSTED` or `DRAWN`, and who saved it (`PATIENT_REPORTED`, `PROFESSIONALLY_VERIFIED`).
- **The server computes.** The app sends points and the scale; figures sent by an app are ignored.
- **No trained model.** The edge comes from colours: what is inside the circle is separated from what is around it
  (`apps/api/src/lib/wound-scan.ts`). It runs on our own server, needs no provider, and no photo leaves it.
- **Scale:** the Egyptian one-pound coin (25 mm, [Numista](https://en.numista.com/catalogue/pieces26558.html)), the long
  side of an ID-1 card (85.6 mm, ISO/IEC 7810) or two marks on a ruler.
- **Colours** inside the line (red, yellow, dark) are shown to clinicians only, as colours of the picture, not as tissue.
- Flag `wound.scan` is separate from `ai.wound_assessment`, which stays off: nothing here assesses a wound.
- One scan per person and photo; measuring again replaces it. Every scan and deletion is audited. There is no update path.

## How well the edge is found

Checked on the public Foot Ulcer Segmentation Challenge pictures (used for testing only, not in this repository). Settings
were chosen on 100 training pictures and checked on 125 others, with a deliberately imprecise circle:

| | overlap with the expert's line (Dice) |
| --- | --- |
| mean | 0.82 |
| median | 0.88 |
| when the app calls the edge clear (70 of 125) | 0.90 |
| when it asks for a careful look (55 of 125) | 0.71 |

A circle drawn smaller than the wound (0.8 to 1 times its reach) is a common slip. Colours that spill out of it are no longer
learned as skin, and a shape that is ragged, cut by the circle or far too small is looked for again with a larger circle: mean
0.84 on the same 125 pictures.

On drawings of a known size with a coin, the area is within 4 % and lengths within 3 %.

**Not done:** comparison with a nurse's ruler on real patients, dark skin tones checked separately, photos taken at an
angle, curved places (heel, shin). These come before `wound.scan` is opened for real patients.

## Photos on the test link

The hosting has no object storage. A single staging installation may keep encrypted photos on its own disk
(`OBJECT_STORAGE_ON_DISK`, refused in production). The demo wound is made of drawings (`demo-wound-photo.ts`), and the app
asks for test pictures only.
