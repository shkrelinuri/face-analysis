import type { Scan } from './account'

export const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
export const signed = (value: number, unit = '') => (Math.abs(value) < 0.05 ? 'no change' : `${value > 0 ? '+' : '\u2212'}${unit ? Math.abs(value) : Math.abs(value).toFixed(1)}${unit}`)
export const nameOf = (scan: Scan) => scan.label || day(scan.created_at)
export const amount = (value: number, unit: string) => `${value.toFixed(unit === '×' ? 2 : unit === '°' ? 0 : 1)}${unit === '×' ? '' : unit}`
