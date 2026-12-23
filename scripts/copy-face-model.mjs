// Copies the face model into public/ so the browser loads it from this site, not a third party.
import { cp, mkdir } from 'node:fs/promises'

const from = new URL('../node_modules/@mediapipe/face_mesh/', import.meta.url)
const to = new URL('../public/face-model/', import.meta.url)
const files = [
  'face_mesh.js',
  'face_mesh.binarypb',
  'face_mesh_solution_packed_assets.data',
  'face_mesh_solution_packed_assets_loader.js',
  'face_mesh_solution_simd_wasm_bin.js',
  'face_mesh_solution_simd_wasm_bin.wasm',
  'face_mesh_solution_wasm_bin.js',
  'face_mesh_solution_wasm_bin.wasm',
]

await mkdir(to, { recursive: true })
await Promise.all(files.map((file) => cp(new URL(file, from), new URL(file, to))))
