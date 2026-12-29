# FaceScore

Measures a face from a front and a side photo, takes 78 measurements of the face and skull, compares them with published studies, and gives a score out of 10 with four pillars behind it. Everything runs in the browser, and photos stay on the device unless a signed-in person saves them.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)**

![Result with measurements from the front and the side](docs/report.webp)

## What it measures

| Category | Measurements | Scored | Examples |
| --- | --- | --- | --- |
| Proportions | 10 | 7 | facial thirds, face height to width |
| Eyes and brows | 10 | 6 | spacing, tilt, opening, brow height |
| Nose | 12 | 10 | width, length, projection, nasofrontal and nasolabial angles |
| Mouth | 13 | 9 | width, fullness, lip projection, E-line |
| Jaw and chin | 18 | 10 | jaw width, gonial angle, chin projection, neck width |
| Profile | 6 | 5 | convexity, face depth, midface height |
| Head and skull | 9 | 6 | skull height to length, face compared with skull, skull behind the ear |

Twenty-five are shown but not scored, because I found no average that fits how they are measured from a photo. Three skull values are only scored for men, because that survey had no women. It also reads spots on the skin (only small round ones, so hair, lines and glasses do not count), under-eye darkness, left-right difference, and an estimated Norwood hair stage from both photos.

## How it works

1. **Photos:** both the front and the side photo come first. Click a canvas, drop, paste, or use the camera.
2. **Front points:** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) reads the face five more times, slightly zoomed and turned, and the readings are averaged. A hair model finds the hairline and a person model finds the neck.
3. **Side points:** face models fail at a full side view, so I trained a small network for it (0.4 MB, `src/face/sidenet.ts`). It learned from 40,000 drawings of random 3D heads, no photos, and finds the ear, the jaw corner and 17 more points. `src/face/profile.ts` then traces the outline of the head for the exact place of every point that lies on it. [How it was made](docs/side-model.md).
4. **Check:** the page walks through all 61 points one by one, next to an example. Every point can be dragged, with a magnifier. Photos and points are kept in IndexedDB for the tab, so a refresh does not lose them. Points the models only guess, such as the ear and the skull under the hair, are scored only once the person has confirmed them.
5. **Straighten:** `src/face/straight.ts` uses the depth of each point to level a leaning head and to undo the stretch of a close selfie. The camera distance comes from the focal length in the photo or from the person. On a 3D head seen from known positions, the average error fell from 0.55 to 0.35 standard deviations at a 15° tilt, and from 0.76 to 0.42 at 40 cm.
6. **Compare:** each value is turned into standard deviations from the average for men or women. `src/face/photo.ts` first corrects the study averages for photos, because a point on a photo is not what a caliper measures. The skull is measured as if the head were level, even in a tilted photo.
7. **Hair:** `src/face/hair.ts` compares the hairline at the temples and in the middle, and checks for hair along the top and back of the skull. The person can correct it.
8. **Score:** `src/face/pillars.ts` builds four pillars from 0 to 10, where 5 is the average person:

| Pillar | Weight | What it uses |
| --- | --- | --- |
| Harmony | 40% | how close all 53 scored values are to the average, 65% front and 35% side |
| Features | 25% | spots on the skin, hair, left-right difference |
| Angularity | 20% | jaw width and angle, face height to jaw width, chin projection, line under the chin |
| Dimorphism | 15% | the values where adult men and women differ by at least 0.3 standard deviations |

The overall score is a weighted geometric mean, so a weak pillar pulls it down more than a strong one lifts it. The share of people below a score is a rough estimate.

Men and women get their own averages. For the jaw angle, the nose and the lips these come from studies that measured both apart, because averages for everyone together made women's jaws look too open and men's too sharp.

## Height, build and comparing

Both are optional and never change the face score. `src/face/body.ts` rates height, weight and body fat from studies of what people prefer on average, and joins them with the face (60% for men, 65% for women). Weights below the healthy range are not scored, and leaner is not better inside it.

A report can be compared with a celebrity or an older report. Height and build count for both people or for neither, and only the values both have are used.

## Accounts

Signing in is optional. A signed-in person has a profile with their latest score, all reports, progress over time and settings. Finished reports are saved there by themselves, with photos, as numbers only, or only on request. Moving a point later updates the same report. A saved report holds the numbers, and with the photos also a small copy of both and their points, so it opens again exactly as it was. Photos sit in a private Supabase bucket behind row level security, and are deleted with the report or the account. Reports are scored again from their values when they are read, so old and new ones stay comparable.

The Celebs pages are filled by the site owner from the report screen. Anyone else can suggest someone, with or without an account. A suggestion goes through an edge function that checks every value and limits how many can be sent, and waits in a private table until the owner publishes or rejects it. The owner is one account id in the database, so nothing in this code or in the browser can give someone those rights. Someone can be added with a photo from Wikimedia Commons, where the license and the credit are filled in, or with the two measured photos and their source. A cover photo can be changed later without touching the scores, and the measured photos can be taken off the site.

## Where the averages come from

- [US Army survey of 6,066 adults](https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx) (ANSUR II, ages 18 to 58): skull, face and neck ratios, worked out person by person
- [US Air Force survey of 2,420 men](https://github.com/hfelabs-boop/AnthropometricRepo) (1967): positions of ear, brow, chin and crown from the side
- [US government survey of 3,997 workers](https://nap.nationalacademies.org/resource/11815/Anthrotech_report.pdf) (NIOSH): face, jaw, nose and mouth widths and heights
- [3D photos of 369 adults](https://kups.ub.uni-koeln.de/74922/) (University of Cologne): eyes and brows
- [Photos of 240 Iranian students](https://pmc.ncbi.nlm.nih.gov/articles/PMC4598381/): facial thirds and most profile values
- [3D photos of 100 Spanish adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/): ratios between widths and heights
- [200 South Indian adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC3562989/): eye tilt
- [X-rays of Nepali adults](https://www.nepjol.info/index.php/JCMC/article/view/94179), with three more X-ray and CT studies for the difference between men and women: jaw angle
- [Three profile studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC6181845/) from Croatia, Tehran and Shiraz, about 400 people: nose and lip angles for men and women
- [110 Croatian students](https://www.bib.irb.hr/330112): shown as a second average for four profile angles, not scored

Some studies give lengths but no ratio. Those ratios and their spread are estimated from the lengths, and marked `derived` in `src/face/measure.ts`.

## Limits

- The score shows how close a face is to average. It can't say how attractive someone is.
- Most samples are small, and averages differ between populations.
- The studies used calipers, 3D cameras or X-rays, so a value from a photo is not exactly the same thing.
- The Army measured around the neck. The app works out a width from that as if the neck were round, and uses a wider spread to allow for it.
- Hair adds to the skull, so thick hair makes it look bigger. The skull points should sit where the bone is.
- The hair stage is an estimate. A shaved head looks the same as a bald one, and a fringe hides the hairline.
- The weights were chosen for this app. The skin, hair and symmetry scales were set on about 30 test photos, because no study gives an average for them.
- The correction for photos was set on only 22 front and 3 side photos, so the scale can still be off, most of all from the side.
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

The man on the front page is computer-generated, not a real person.

## Example faces

The man and the woman on the front page are AI-generated and don't exist. The front photos are [Portrait of Young Man](https://www.lummi.ai/photo/portrait-of-young-man-4mcls) by Clemara Studio and [Natural Beauty Portrait](https://www.lummi.ai/photo/natural-beauty-portrait-xeyii) by Ananncee Stock from Lummi, free to use. The side views were made from them with an image model.
