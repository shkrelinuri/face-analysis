# FaceScore

Measures a face from a front and a side photo, compares it with published averages, and gives a harmony score and an overall score. Everything runs in the browser, so photos are never uploaded.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)** (sample result included)

![Result with measurements from the front and the side](docs/report.webp)

## What it measures

| From the front | From the side |
| --- | --- |
| Upper, middle and lower third | Forehead to nose (nasofrontal angle) |
| Face height to width | Nose tip angle |
| Eye spacing and eye tilt | Nose to upper lip (nasolabial angle) |
| Eye gap to nose width | Lower lip to chin (mentolabial angle) |
| Mouth to nose width | Profile convexity, with and without the nose |
| Lip fullness | Midface and lower face height |
| Jaw width | Jaw angle (gonial angle) |
| Neck width* | Chin to neck (cervicomental angle) |
| Left-right difference* | Lower lip to E-line* |

\* Shown but not scored, because I found no usable average.

It also scores how even the skin on the forehead and cheeks is, and the Norwood hair stage the person picks.

## How it works

1. **Front:** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) finds the points, using WebAssembly in the page. The hairline and neck start as a guess. Every point can be dragged, with a magnifier.
2. **Side:** the person places 13 points, guided by an example. The model isn't made for full side views.
3. **Score:** each value is turned into standard deviations from the average for men or women. The average scores 100, one deviation 78, two 37.
4. **Overall:** harmony 70%, skin 20%, hair 10%. If skin or hair can't be scored, its share goes to the rest.

## Where the averages come from

- [Photos of 240 Iranian students](https://pmc.ncbi.nlm.nih.gov/articles/PMC4598381/): facial thirds and most profile angles
- [3D photos of 100 Spanish adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC6714104/): widths and ratios
- [200 South Indian adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC3562989/): eye tilt
- [X-rays of Nepali adults](https://www.nepjol.info/index.php/JCMC/article/view/94179): jaw angle

Some studies give lengths but no ratio. Those ratios and their spread are estimated from the lengths, and marked `derived` in `src/face/measure.ts`.

## Limits

- The score shows how close a face is to average. It can't say how attractive someone is.
- The samples are small and young, and averages differ between populations.
- The weights, and the skin and hair scales, were chosen for this app.
- Close selfies distort a face. Photos from about 2 meters work best.
- The front photo needs WebGL. Without it, only the sample works.

## Privacy

The model and its files are served from the app itself, and a content security policy blocks the page from contacting any other site. MediaPipe is pinned to 0.10.21, because newer releases send usage data to Google.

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
