import { Trash2 } from 'lucide-react'
import type { SavedReport } from '../types'

type Props = { reports: SavedReport[]; currentId?: string; onOpen: (saved: SavedReport) => void; onDelete: (id: string) => void }

export function SavedReports({ reports, currentId, onOpen, onDelete }: Props) {
  if (!reports.length) return null
  return (
    <section className="saved-section" id="saved">
      <h2>Your reports</h2>
      <p>Saved in this browser only, without your photos.</p>
      <ul>{reports.map((saved) => {
        const date = new Date(saved.date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        return (
          <li key={saved.id}>
            <button className="saved-open" onClick={() => onOpen(saved)} aria-current={saved.id === currentId || undefined}><strong>{date}</strong><span>{saved.report.summary}</span></button>
            <button className="saved-delete" onClick={() => onDelete(saved.id)} aria-label={`Delete the report from ${date}`}><Trash2 size={17} /></button>
          </li>
        )
      })}</ul>
    </section>
  )
}
