# FaceScore

Measures a face from a front and a side photo, takes 98 measurements of the face and skull, compares them with the averages of real faces, and gives a score out of 10 with four pillars behind it. Everything runs in the browser, and photos stay on the device unless a signed-in person saves them.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)**

![Result with measurements from the front and the side](docs/report.webp)

## What it measures

| Category | Measurements | Scored | Examples |
| --- | --- | --- | --- |
| Proportions | 12 | 12 | facial thirds, face height to width, cheekbones, ears |
| Eyes and brows | 17 | 13 | spacing, tilt, opening, brow height and length, eye depth from the side |
| Nose | 15 | 14 | width, length, bridge, projection, rotation, nasofrontal and nasolabial angles |
| Mouth | 13 | 12 | width, fullness, lip projection, E-line |
| Jaw and chin | 22 | 19 | jaw width, gonial angle, jaw slope, chin width and projection, neck width |
| Profile | 7 | 6 | convexity, Z angle, face depth, midface height |
| Head and skull | 12 | 9 | skull height to length, face compared with skull, ear length and tilt |

Thirteen are shown but not scored, because they say the same as another one or are hard to read from a photo. It also reads how even the skin is, spots, under-eye darkness, left-right difference, and an estimated Norwood hair stage from both photos.

## How it works

1. **Photos:** both the front and the side photo come first. Click a canvas, drop, paste, or use the camera.
2. **Front points:** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) reads the face five more times, slightly zoomed and turned, and the readings are averaged. A hair model finds the hairline and a person model finds the neck and the outer edge of the ears. Ears under hair are left out, not guessed. When a collar covers the neck, it looks for where the skin ends.
3. **Side points:** face models fail at a full side view, so I trained a small network for it (0.4 MB, `src/face/sidenet.ts`). It learned from 40,000 drawings of random 3D heads, no photos, and finds the ear, the eye, the jaw corner and 23 more points. `src/face/profile.ts` then traces the outline of the head for the exact place of every point that lies on it. Where the two disagree, such as a nose tip in front of a busy wall, a third look at the colors decides. [How it was made](docs/side-model.md).
4. **Check:** the page walks through all 80 points one by one, next to an example. Every point can be dragged, with a magnifier. Photos and points are kept in IndexedDB for the tab, so a refresh does not lose them. Points the models only guess, such as the ear and the skull under the hair, are scored only once the person has confirmed them.
5. **Straighten:** `src/face/straight.ts` uses the depth of each point to level a leaning head and to undo the stretch of a close selfie. The camera distance comes from the focal length in the photo or from the person. On a 3D head seen from known positions, the average error fell from 0.55 to 0.35 standard deviations at a 15° tilt, and from 0.76 to 0.42 at 40 cm.
6. **Compare:** each value is turned into standard deviations from the average for men or women. The averages in `src/face/averages.ts` were read by the app itself, with the same points and corrections as a new photo, so its habits cancel out. A background can be picked, and then 18 averages move halfway toward it. The skull is measured as if the head were level, even in a tilted photo.
7. **Hair:** `src/face/hair.ts` compares the hairline at the temples and in the middle, checks for hair along the top and back of the skull, and notices bald heads, thin hair on top and corners that went back. The person can correct it.
8. **Score:** `src/face/pillars.ts` builds four pillars from 0 to 10, where 5 is the average person:

| Pillar | Men | Women | What it uses |
| --- | --- | --- | --- |
| Harmony | 47% | 35% | how close all 85 scored values are to the average, 60% front and 40% side |
| Features | 25% | 25% | the condition of the face: how even the skin is, hair, left-right difference |
| Angularity | 20% | 10% | jaw line, chin and the line under the chin, each rated on its own |
| Dimorphism | 8% | 30% | eight areas, each rated on its own: jaw and brow ridge first, then face shape, nose, lips, eyes and neck. Jaw sharpness counts for men only |

Every pillar is a distance from the average person on a scale that gets flatter past 1.5 and 8.5. Features and Angularity join their parts and are then compared with how far people usually differ in them, because being ahead in several parts at once is rarer. The overall score is the average of the four by weight, so it always lies between the lowest and the highest one. 95 of 100 people are between 3 and 7.5, and close to 9 is about 1 in 20,000. In dimorphism the average woman gets about 2.4 on the scale for men, and the other way round. On 100 rated faces it goes along with how masculine or feminine people found them at 0.66 for men and 0.57 for women. Harmony is the average of a front and a side score in the same way.

**One wrong point:** a point can be part of six measurements, so one mistake used to look like six flaws. Each photo is now also scored without each point, and one point can only cost a little. If it changes a lot, the page asks to check it. A nose that looks too short from the side means the head was turned, and then the side counts less. A single measurement is limited in the same way, and front and side use the same curve.

## Height, build and comparing

Both are optional and never change the face score. `src/face/body.ts` rates height, weight and body fat from studies of what people prefer on average, and joins them with the face (60% for men, 65% for women). Weights below the healthy range are not scored, and leaner is not better inside it.

A report can be compared with a celebrity or an older report. Height and build count for both people or for neither, and only the values both have are used.

## Accounts

Signing in is optional. A signed-in person has a profile with their latest score, all reports, progress over time and settings. The profile picture can be any photo, cropped in the browser, or the front photo of a report. Finished reports are saved there by themselves, with photos, as numbers only, or only on request. Moving a point later updates the same report. A saved report holds the numbers, and with the photos also a small copy of both and their points, so it opens again exactly as it was. Photos sit in a private Supabase bucket behind row level security, and are deleted with the report or the account. A background is only saved with the person's own report. Reports are scored again from their values when they are read, so old and new ones stay comparable.

The Celebs pages are filled by the site owner from the report screen. Anyone else can suggest someone, with or without an account. A suggestion goes through an edge function that checks every value and limits how many can be sent, and waits in a private table until the owner publishes or rejects it. The owner is one account id in the database, so nothing in this code or in the browser can give someone those rights. Someone can be added with a photo from Wikimedia Commons, where the license and the credit are filled in, or with the two measured photos and their source. A cover photo can be changed later without touching the scores, and the measured photos can be taken off the site.

## Where the averages come from

**Front:** 237 adults from three photo sets, read by the app: the [Face Research Lab London Set](https://doi.org/10.6084/m9.figshare.5047666) and [Young Adult White Faces](https://doi.org/10.6084/m9.figshare.4220517) by Lisa DeBruine and Benedict Jones (CC BY 4.0), and the [3DSK set](https://doi.org/10.17605/OSF.IO/A3947). None of the photos are in this repository. African, East Asian, European and West Asian faces count the same in the average, and where they differ the range is wider. Average match with the general averages: 85 to 88% for each of the four.

**Side:** 102 adults from the same [London Set](https://doi.org/10.6084/m9.figshare.5047666), photographed exactly from the side and read by the app. The skull comes from the 42 with short hair. Before, the side was compared with 300 drawn heads from [ICT-FaceKit](https://github.com/USC-ICT/ICT-FaceKit), and the spread still takes those into account.

**Studies next to them:**

- [38 profile photo studies](https://doi.org/10.1371/journal.pone.0134525) in one review: differences between men and women and between backgrounds from the side
- [Chinese and European-American adults](https://doi.org/10.1093/ejo/cjq054): how far the lips stand out
- [US Army survey of 6,066 adults](https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx) (ANSUR II): men and women, head and skull
- [Iranian and Croatian profile studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC6181845/) and [Nepali adults](https://www.nepjol.info/index.php/JCMC/article/view/94179): men and women, nose, chin and jaw

**Check:** the 100 faces of the 3DSK set were also rated by people. The front score correlates 0.6 with the ratings of women and 0.3 with those of men.

## Limits

- The score shows how close a face is to average. It can't say how attractive someone is.
- Most of the real faces are European and young, and the groups from other backgrounds are small (9 to 13 people).
- The side averages come from 102 people, fewer than the front. Only 13 of them are Black, 10 Middle Eastern or South Asian and 9 East Asian. Black people still score about one point lower from the side than the others.
- Hair adds to the skull, so thick hair makes it look bigger. The skull points should sit where the bone is.
- The hair stage is an estimate. A shaved head looks the same as a bald one, and a fringe hides the hairline.
- The weights were chosen for this app. The steps for hair were set by eye on test photos.
- Close selfies distort a face. Photos from about 2 meters work best.
- The front photo needs WebGL. If the side outline can't be read, the points are placed by hand.

## Privacy

The models and their files are served from the app itself, and a content security policy blocks the page from contacting any site except the account database. MediaPipe is pinned to 0.10.21, because newer releases send usage data to Google.

## Run locally

Needs Node.js 22.18 or newer.

```sh
npm install
npm run dev:web
```

Open http://localhost:5173. No keys or accounts are needed.

```sh
npm test        # measurement and scoring tests
npm run build   # static site in dist/
```

## Accounts and payments

People can sign in with Google and save reports in Supabase. Payments through Polar are built but off. `docs/accounts.md` has the setup for both, and without it the site works with everything open.

- `supabase/migrations`: tables with row level security, tested in `tests/database`
- `supabase/functions`: opens the payment page, and confirms payments from signed messages
- The report is locked in the browser only, since all measuring happens there. Saving results is protected by the database.

## Optional: written feedback

With Supabase and OpenAI set up, signed-in users can also get written feedback on the front photo: light, focus, framing and expression. This is the only part that uploads anything, and it asks for consent first.

1. Copy `.env.example` to `.env` and fill it in. `OPENAI_API_KEY` stays on the server.
2. Turn on email login in Supabase and add your site to the redirect URLs.
3. Run `npm run dev` to start the site and the API together.

The API checks the session, accepts one image up to 8 MB, limits requests, and keeps photos in memory only.

## Android

The Capacitor project is in `android/`. Run `npm run mobile:sync` after web changes, then open it with `npm run mobile:android`.

## Example faces

The man and the woman on the front page are AI-generated and don't exist. The front photos are [Portrait of Young Man](https://www.lummi.ai/photo/portrait-of-young-man-4mcls) by Clemara Studio and [Natural Beauty Portrait](https://www.lummi.ai/photo/natural-beauty-portrait-xeyii) by Ananncee Stock from Lummi, free to use. The side views were made from them with an image model.

## License

All rights reserved. You are welcome to read the code, but not to copy or reuse it without permission. See [LICENSE](LICENSE).
