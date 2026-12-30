# The side-photo model

The face model from MediaPipe does not see full side views. The outline of the head gives most side points exactly, but it can't show the ear or the jaw corner, and glasses, collars and beards lead it astray. So a small network of our own looks first.

## What it was trained on

No photos. `tools/side-model` draws random heads from the open 3D head model [ICT-FaceKit](https://github.com/ICT-VGL/ICT-FaceKit) (MIT license, University of Southern California), where every point is known exactly. Each head gets another shape, ear, skin tone, hair, beard, glasses, collar, light, angle, blur and background.

## How it works

- It reads a picture of 128 by 128 pixels and gives a heat map for each of 26 points. The file has about 360 thousand weights, one byte each.
- `src/face/sidenet.ts` runs it as plain TypeScript, without a library. The photo stays on the device.
- It looks at the whole head once, turned both ways to see where the face points, and then four times closer at the face, the ear and the jaw.
- `src/face/profile.ts` joins both: where outline and network agree, the outline is used because it is sharper. Where they don't, the network decides.

## How good it is

It was checked by eye on 17 side views that were not used for training, with beards, glasses, collars, long hair and light from behind. The ear and the jaw corner were in the right place on 16, and so were the eye, the mouth corner and the outline of the ear. When hair or dark glasses hide one of those, the app says so and does not score it. On the last one the forehead is cut off. People still check every point themselves before the report.

## Train it again

```
cd tools/side-model
git clone --depth 1 https://github.com/ICT-VGL/ICT-FaceKit
gcc -O3 -march=native -shared -fPIC raster.c -o raster.so -lm
pip install numpy opencv-python-headless jax optax
python3 prepare.py
for seed in $(seq 100 119); do python3 heads.py $seed 2000; done
python3 train.py 75 weights.pkl "" 14000
# or go on from older weights: python3 train.py 60 weights.pkl older.pkl 6500
python3 export.py weights.pkl ../../public/models/side_points.bin
```
