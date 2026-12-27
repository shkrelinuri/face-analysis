# FaceScore

Measures a face from a front and a side photo, takes 65 measurements, compares them with published studies, and gives a harmony score and an overall score. Everything runs in the browser, so photos are never uploaded.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)** (sample result included)

![Result with measurements from the front and the side](docs/report.webp)

## What it measures

| Category | Measurements | Scored | Examples |
| --- | --- | --- | --- |
| Proportions | 8 | 6 | facial thirds, face height to width |
| Eyes and brows | 10 | 6 | spacing, tilt, opening, brow height |
| Nose | 12 | 10 | width, length, projection, nasofrontal and nasolabial angles |
| Mouth | 13 | 9 | width, fullness, lip projection, E-line |
| Jaw and chin | 16 | 9 | jaw width, gonial angle, chin projection, neck width |
| Profile | 6 | 5 | convexity, face depth, midface height |

Twenty are shown but not scored, because I found no average that fits how they are measured from a photo. It also reads skin marks, dark and red spots, under-eye darkness and left-right difference, and takes the Norwood hair stage the person picks.

## How it works

1. **Photos:** click a canvas, drop, paste, or use the camera.
2. **Front:** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) reads the face five more times, slightly zoomed and turned, and the readings are averaged. A hair model finds the hairline and a person model finds the neck.
3. **Side:** face models fail at a full side view, so `src/face/profile.ts` traces the outline of the head and finds the nose, lips, chin and throat on it. The ear, jaw corner and nose wing are not on the outline. They start as a guess and are only scored once the person has checked them.
4. **Score:** each value is turned into standard deviations from the average for men or women. The average scores 100, one deviation 78, two 37.
5. **Overall:** harmony is the mean of the six categories. It counts 70%, skin 20%, hair 10%. If skin or hair can't be scored, its share goes to the rest.

Every point can be dragged, with a magnifier. The result can be saved as a picture (with the eyes covered or no photo), a PDF or a table.

## Where the averages come from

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
- The weights, and the skin and hair scales, were chosen for this app.
- Close selfies distort a face. Photos from about 2 meters work best.
- The front photo needs WebGL. Without it, only the sample works. If the side outline can't be read, the points are placed by hand.

## Privacy

The models and their files are served from the app itself, and a content security policy blocks the page from contacting any other site. MediaPipe is pinned to 0.10.21, because newer releases send usage data to Google.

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

## Optional: written feedback

With Supabase and OpenAI set up, signed-in users can also get written feedback on the front photo: light, focus, framing and expression. This is the only part that uploads anything, and it asks for consent first.

1. Copy `.env.example` to `.env` and fill it in. `OPENAI_API_KEY` stays on the server.
2. Turn on email login in Supabase and add your site to the redirect URLs.
3. Run `npm run dev` to start the site and the API together.

The API checks the session, accepts one image up to 8 MB, limits requests, and keeps photos in memory only.

## Android

The Capacitor project is in `android/`. Run `npm run mobile:sync` after web changes, then open it with `npm run mobile:android`.

The sample faces are drawings, not photos of real people.
