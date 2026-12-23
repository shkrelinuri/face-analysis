import type { Measurements } from './lib/measure'

export type PhotoKind = 'front' | 'side'
export type Check = { level: 'good' | 'warn' | 'bad'; text: string }
export type Photo = {
  file: File
  preview: string
  width: number
  height: number
  checking: boolean
  checks: Check[]
  measurements?: Measurements
}
export type Report = {
  overallScore: number
  summary: string
  sections: { title: string; score: number; note: string }[]
  photoNotes: { front: string; side: string }
  tips: { title: string; detail: string }[]
}
export type SavedReport = { id: string; date: string; report: Report; measurements?: Measurements }
