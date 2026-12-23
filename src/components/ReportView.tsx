import { useState } from 'react'
import { Copy, Share2 } from 'lucide-react'
import { reportText, shareReport } from '../lib/share'
import type { SavedReport } from '../types'

export function ReportView({ saved }: { saved: SavedReport }) {
  const [message, setMessage] = useState('')
  const { report } = saved

  const share = async () => {
    setMessage('')
    try {
      await shareReport(saved)
    } catch {
      setMessage('The picture could not be created. Try copying the text instead.')
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportText(saved))
      setMessage('Report copied.')
    } catch {
      setMessage('Your browser blocked copying.')
    }
  }

  return (
    <section className="sample-section" id="report">
      <div className="sample-heading">
        <div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR AI REPORT</div><h2>A useful read,<br /><em>not just a rating.</em></h2></div>
        <div className="report-actions">
          <button className="button button-dark" onClick={share}><Share2 size={15} /> Save as picture</button>
          <button className="button report-copy" onClick={copy}><Copy size={15} /> Copy text</button>
          <span role="status">{message}</span>
        </div>
      </div>
      <div className="report-preview">
        <div className="report-topline"><span>{new Date(saved.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span>AI-GENERATED OPINION</span></div>
        <div className="report-main">
          <div className="report-score"><div className="score-ring"><span>{report.overallScore.toFixed(1)}</span><small>/ 10</small></div><span className="score-caption">OVERALL IMPRESSION</span><span className="score-sample">SUBJECTIVE MODEL ESTIMATE</span></div>
          <div className="report-details">
            <div className="report-title"><span>THE OVERVIEW</span><h3>Your portrait, in context.</h3><p>{report.summary}</p></div>
            <div className="score-list">{report.sections.map((item, index) => (
              <div className="score-row" key={item.title}>
                <span className="score-num">{String(index + 1).padStart(2, '0')}</span>
                <div className="score-row-copy"><div className="score-row-title">{item.title}<span>{item.score.toFixed(1)}</span></div><p>{item.note}</p><div className="score-track"><i style={{ width: `${item.score * 10}%` }} /></div></div>
              </div>
            ))}</div>
          </div>
          <div className="report-extra">
            <h3>Photo by photo</h3>
            <p><strong>Front.</strong> {report.photoNotes.front}</p>
            <p><strong>Profile.</strong> {report.photoNotes.side}</p>
            <h3>For your next photo</h3>
            <ul>{report.tips.map((tip) => <li key={tip.title}><strong>{tip.title}.</strong> {tip.detail}</li>)}</ul>
          </div>
        </div>
        <div className="report-disclaimer">AI-generated and subjective. This score is not an objective measure of attractiveness, health, or personal worth. Photos were sent to the configured AI provider for processing and are not saved by this app.</div>
      </div>
    </section>
  )
}
