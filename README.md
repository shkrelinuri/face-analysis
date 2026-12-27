# FaceScore

Measures a face from a front and a side photo, takes 74 measurements of the face and skull, compares them with published studies, and gives a score for the front, one for the side and one for both. Everything runs in the browser, so photos are never uploaded.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)** (sample result included)

![Result with measurements from the front and the side](docs/report.webp)

## What it measures

| Category | Measurements | Scored | Examples |
| --- | --- | --- | --- |
| Proportions | 8 | 6 | facial thirds, face height to width |
| Eyes and brows | 10 | 6 | spacing, tilt, opening, brow height |
| Nose | 12 | 10 | width, length, projection, nasofrontal and nasolabial angles |
| Mouth | 13 | 9 | width, fullness, lip projection, E-line |
| Jaw and chin | 16 | 10 | jaw width, gonial angle, chin projection, neck width |
| Profile | 6 | 5 | convexity, face depth, midface height |
| Head and skull | 9 | 6 | skull height to length, face compared with skull, skull behind the ear |

Twenty-two are shown but not scored, because I found no average that fits how they are measured from a photo. Three skull values are only scored for men, because that survey had no women. It also reads skin marks, dark and red spots, under-eye darkness, left-right difference, and an estimated Norwood hair stage from both photos.

## How it works

1. **Photos:** both the front and the side photo come first. Click a canvas, drop, paste, or use the camera.
2. **Front points:** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) reads the face five more times, slightly zoomed and turned, and the readings are averaged. A hair model finds the hairline and a person model finds the neck.
3. **Side points:** face models fail at a full side view, so `src/face/profile.ts` traces the outline of the head and finds the nose, lips, chin, throat, crown and back of the head on it. The hair tells which way the head looks.
4. **Check:** every point can be dragged, with a magnifier. Points the models only guess, such as the ear and the skull under the hair, are scored only once the person has confirmed them.
5. **Score:** each value is turned into standard deviations from the average for men or women. The average scores 100, one deviation 78, two 37. The skull is measured as if the head were level, even in a tilted photo.
6. **Hair:** `src/face/hair.ts` compares the hairline at the temples and in the middle, and checks for hair along the top and back of the skull. The person can correct it.
7. **Report:** each photo gets its own score, in which every category counts the same. The front score is 75% face shape, 15% skin and 10% hair. The side score is shape only. The overall score is 65% front and 35% side, a choice made for this app. The report lists what lifts and what lowers the score, in points.

The report also shows each half of the face mirrored into a whole one. The result can be saved as a picture (with the eyes covered or no photo), a PDF or a table. Signed-in people can save results, see their score over time, compare two results and download them all.

## Where the averages come from

- [US Army survey of 6,066 adults](https://ph.health.mil/topics/workplacehealth/ergo/Pages/Anthropometric-Database.aspx) (ANSUR II, ages 18 to 58): skull, face and neck ratios, worked out person by person
- [US Air Force survey of 2,420 men](https://github.com/hfelabs-boop/AnthropometricRepo) (1967): positions of ear, brow, chin and crown from the side
- [US government survey of 3,997 workers](https://nap.nationalacademies.org/resource/11815/Anthrotech_report.pdf) (NIOSH): face, jaw, nose and mouth widths and heights
- [3D photos of 369 adults](https://kups.ub.uni-koeln.de/74922/) (University of Cologne): eyes and brows
- [Photos of 240 Iranian students](https://pmc.ncbi.nlm.nih.gov/articles/PMC4598381/): facial thirds and most profile values
- [3D photos of 100 Spanish adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/): ratios between widths and heights
- [200 South Indian adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC3562989/): eye tilt
- [X-rays of Nepali adults](https://www.nepjol.info/index.php/JCMC/article/view/94179): jaw angle
- [110 Croatian students](https://www.bib.irb.hr/330112): shown as a second average for four profile angles, not scored

Some studies give lengths but no ratio. Those ratios and their spread are estimated from the lengths, and marked `derived` in `src/face/measure.ts`.

## Limits

- The score shows how close a face is to average. It can't say how attractive someone is.
- Most samples are small, and averages differ between populations.
- The studies used calipers, 3D cameras or X-rays, so a value from a photo is not exactly the same thing.
- The Army measured around the neck. The app works out a width from that as if the neck were round, and uses a wider spread to allow for it.
- Hair adds to the skull, so thick hair makes it look bigger. The skull points should sit where the bone is.
- The hair stage is an estimate. A shaved head looks the same as a bald one, and a fringe hides the hairline.
- The weights, and the skin and hair scales, were chosen for this app.
- Close selfies distort a face. Photos from about 2 meters work best.
- The front photo needs WebGL. Without it, only the sample works. If the side outline can't be read, the points are placed by hand.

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

People can sign in with Google and save results in Supabase. Only numbers are saved, never photos or points. Payments through Polar are built but off. `docs/accounts.md` has the setup for both, and without it the site works with everything open.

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

The man in the sample is computer-generated, not a real person.
