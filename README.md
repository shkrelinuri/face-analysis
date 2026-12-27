# FaceScore

Checks a portrait photo before you post it. It measures the light, sharpness, framing and head position, tells you what to fix, and picks the best of up to six photos. Everything runs in the browser, so photos are never uploaded.

**[Try it in your browser](https://shkrelinuri.github.io/facescore/)** (sample photos included)

![A photo with uneven light and its result](docs/report.webp)

## How it works

1. [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) finds 478 points on the face, using WebAssembly in the page.
2. `src/analysis/metrics.ts` turns those points and the pixels between them into six checks.
3. The checks are weighted into one score. The weakest check also pulls the total down.

| Check | What it measures | Weight |
| --- | --- | --- |
| Light | Difference between the two sides of the face, lost shadows and highlights | 25% |
| Sharpness | How much the edges change when the photo is blurred again | 25% |
| Framing | Size and position of the face, space above the head | 15% |
| Head position | Tilt, turn and chin height | 15% |
| Eyes | Open, and looking at the camera | 15% |
| Detail | Width of the face in pixels | 5% |

The score is about the photo, not about how someone looks. A test checks that light and dark skin get the same light score.

## Privacy

The model and its files are served from the app itself. A content security policy blocks the page from contacting any other site. MediaPipe is pinned to 0.10.21, because newer releases send usage data to Google.

## Run locally

Needs Node.js 22.18 or newer.

```sh
npm install
npm run dev:web
```

Open http://localhost:5173. No keys or accounts are needed.

```sh
npm test        # scoring tests
npm run build   # static site in dist/
```

## Optional: written feedback

With Supabase and OpenAI set up, signed-in users can also ask for written feedback on a photo. This is the only part that uploads anything, and it asks for consent first.

1. Copy `.env.example` to `.env` and fill it in. `OPENAI_API_KEY` stays on the server.
2. Turn on email login in Supabase and add your site to the redirect URLs.
3. Run `npm run dev` to start the site and the API together.

The API checks the session, accepts one image up to 8 MB, limits requests, and keeps photos in memory only.

## Android

The Capacitor project is in `android/`. Run `npm run mobile:sync` after web changes, then open it with `npm run mobile:android`.

## Limits

- Needs WebGL, which almost every phone and computer has. Without it, only the samples work.
- One person per photo, with the face turned toward the camera.
- The limits are set for profile photos and were tuned on a small set of portraits.

The sample portraits are drawings, not photos of real people.
