import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowDown, ArrowRight, LockKeyhole, LoaderCircle, LogOut, Menu, Moon, ScanFace, ShieldCheck, Sun, X } from 'lucide-react'
import { AccountModal, type AccountMode } from './components/AccountModal'
import { PhotoResults } from './components/PhotoResults'
import { PhotoSlot } from './components/PhotoSlot'
import { ReportView } from './components/ReportView'
import { SavedReports } from './components/SavedReports'
import { inspectPhoto } from './lib/face'
import { loadReports, storeReports } from './lib/history'
import { preparePhoto } from './lib/photo'
import { supabase } from './lib/supabase'
import type { Photo, PhotoKind, Report, SavedReport } from './types'

const API_URL = import.meta.env.VITE_API_URL || ''
const THEME_KEY = 'facescore-theme'

const scrollToId = (id: string) => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 40)

function App() {
  const [photos, setPhotos] = useState<Record<PhotoKind, Photo | null>>({ front: null, side: null })
  const [current, setCurrent] = useState<SavedReport | null>(null)
  const [reports, setReports] = useState<SavedReport[]>([])
  const [analysisMessage, setAnalysisMessage] = useState('')
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [reportsAvailable, setReportsAvailable] = useState(true)
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [account, setAccount] = useState<{ mode: AccountMode; message?: string } | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY)
      return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
    } catch {
      return false
    }
  })
  // Counts the photos added to each slot, so a slow check can't overwrite a newer photo
  const latest = useRef<Record<PhotoKind, number>>({ front: 0, side: 0 })
  const userId = session?.user.id

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
  }, [darkMode])

  useEffect(() => {
    if (!supabase) return
    // Also fires once on load with the saved session
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') setAccount({ mode: 'new-password' })
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    setReports(userId ? loadReports(userId) : [])
    setCurrent(null)
  }, [userId])

  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((response) => response.json())
      .then((health: { authConfigured: boolean; analysisConfigured: boolean }) => setReportsAvailable(Boolean(supabase) && health.authConfigured && health.analysisConfigured))
      .catch(() => setReportsAvailable(false))
  }, [])

  const removePhoto = (kind: PhotoKind) => {
    latest.current[kind]++
    const previous = photos[kind]
    if (previous) URL.revokeObjectURL(previous.preview)
    setPhotos((all) => ({ ...all, [kind]: null }))
  }

  const addPhoto = async (kind: PhotoKind, original?: File) => {
    if (!original) return
    setAnalysisMessage('')
    const turn = ++latest.current[kind]
    const isLatest = () => latest.current[kind] === turn
    try {
      const { file, canvas } = await preparePhoto(original)
      if (!isLatest()) return
      const previous = photos[kind]
      if (previous) URL.revokeObjectURL(previous.preview)
      const photo: Photo = { file, preview: URL.createObjectURL(file), width: canvas.width, height: canvas.height, checking: true, checks: [] }
      setPhotos((all) => ({ ...all, [kind]: photo }))
      // Without the model the photo can still be used, only the automatic checks are missing
      const result = await inspectPhoto(kind, canvas).catch(() => ({ checks: [] }))
      if (isLatest()) setPhotos((all) => ({ ...all, [kind]: { ...photo, ...result, checking: false } }))
    } catch {
      if (isLatest()) setAnalysisMessage('This photo could not be opened. Try a JPEG, PNG, or WebP file.')
    }
  }

  const saveReports = (id: string, next: SavedReport[]) => {
    setReports(next)
    storeReports(id, next)
  }

  const generateReport = async () => {
    setAnalysisMessage('')
    const { front, side } = photos
    if (!front || !side) {
      setAnalysisMessage('Add both a front photo and a profile photo first.')
      return
    }
    if (front.checking || side.checking) {
      setAnalysisMessage('Your photos are still being checked. Try again in a moment.')
      return
    }
    if ([...front.checks, ...side.checks].some((check) => check.level === 'bad')) {
      setAnalysisMessage('Replace the photo marked in red first.')
      return
    }
    if (!consentAccepted) {
      setAnalysisMessage('Confirm the age and photo-processing consent to continue.')
      return
    }
    if (!supabase || !reportsAvailable) {
      setAnalysisMessage('AI reports are not available right now. Your photo checks and measurements above still work.')
      return
    }

    const { data, error } = await supabase.auth.getSession()
    if (error) {
      setAnalysisMessage(error.message)
      return
    }
    if (!data.session) {
      setAccount({ mode: 'login', message: 'Sign in to run your report. Your photos stay in this browser until you submit them.' })
      return
    }

    setAnalysisBusy(true)
    try {
      const formData = new FormData()
      formData.append('front', front.file)
      formData.append('side', side.file)
      formData.append('consent', 'true')
      formData.append('adult', 'true')
      const response = await fetch(`${API_URL}/api/analyze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body: formData,
      })
      const result = await response.json().catch(() => ({})) as Report & { error?: string }
      if (!response.ok) throw new Error(result.error || 'Analysis failed. Please try again.')
      const saved: SavedReport = { id: crypto.randomUUID(), date: new Date().toISOString(), report: result, measurements: front.measurements }
      saveReports(data.session.user.id, [saved, ...loadReports(data.session.user.id)].slice(0, 20))
      setCurrent(saved)
      scrollToId('report')
    } catch (error) {
      setAnalysisMessage(error instanceof TypeError ? 'No connection to the server. Check your internet and try again.' : error instanceof Error ? error.message : 'Analysis failed. Please try again.')
    } finally {
      setAnalysisBusy(false)
    }
  }

  const deleteReport = (id: string) => {
    if (!userId) return
    saveReports(userId, reports.filter((saved) => saved.id !== id))
    if (current?.id === id) setCurrent(null)
  }

  const handleAccountAction = async () => {
    setMenuOpen(false)
    if (session && supabase) await supabase.auth.signOut()
    else setAccount({ mode: 'login' })
  }

  const closeAccount = useCallback(() => setAccount(null), [])

  const toggleTheme = () => {
    setDarkMode(!darkMode)
    try {
      window.localStorage.setItem(THEME_KEY, darkMode ? 'light' : 'dark')
    } catch { /* The choice just isn't remembered */ }
  }

  return (
    <main>
      <header className="topbar">
        <a className="wordmark" href="#top" aria-label="FaceScore home"><ScanFace size={23} strokeWidth={1.8} />FaceScore</a>
        <nav className="desktop-nav" aria-label="Main navigation">
          <a href="#upload">Analysis</a>
          {reports.length > 0 && <a href="#saved">Your reports</a>}
          <a href="#how-it-works">Method</a>
          <a href="#privacy">Privacy</a>
          <button className="theme-toggle" onClick={toggleTheme} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={darkMode} title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button className="nav-login" onClick={handleAccountAction}>{session ? <>{session.user.email} <LogOut size={14} /></> : <>Log in <ArrowRight size={14} /></>}</button>
        </nav>
        <div className="mobile-actions">
          <button className="theme-toggle" onClick={toggleTheme} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={darkMode} title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button className="mobile-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
        </div>
        {menuOpen && (
          <nav className="mobile-nav" id="mobile-nav" aria-label="Mobile navigation">
            <a href="#upload" onClick={() => setMenuOpen(false)}>Analysis</a>
            {reports.length > 0 && <a href="#saved" onClick={() => setMenuOpen(false)}>Your reports</a>}
            <a href="#how-it-works" onClick={() => setMenuOpen(false)}>Method</a>
            <a href="#privacy" onClick={() => setMenuOpen(false)}>Privacy</a>
            <button onClick={handleAccountAction}>{session ? <>Log out {session.user.email} <LogOut size={16} /></> : <>Log in <ArrowRight size={16} /></>}</button>
          </nav>
        )}
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> FACESCORE / PORTRAIT TOOLS</div>
          <h1>Face<span className="hero-highlight">Score</span></h1>
          <p className="hero-description">A considered portrait analysis across three visual dimensions. Clear observations, useful context, and no claims of objectivity.</p>
          <div className="hero-actions">
            <a className="button button-dark" href="#upload">Start your analysis <ArrowDown size={15} /></a>
            <span className="hero-note"><ShieldCheck size={15} /> Consent required</span>
          </div>
          <div className="hero-footnote">Images are sent for analysis only after you request a report.</div>
        </div>
        <div className="model-summary">
          <div className="summary-topline"><span>ANALYSIS CONFIGURATION</span><span>01 / INPUT</span></div>
          <h2>Two angles.<br />Three dimensions.</h2>
          <div className="summary-rows">
            <div><span className="summary-index">01</span><span>Frontal view</span><span className="summary-required">REQUIRED</span></div>
            <div><span className="summary-index">02</span><span>Profile view</span><span className="summary-required">REQUIRED</span></div>
          </div>
          <div className="summary-dimensions"><span>HARMONY</span><span>DEFINITION</span><span>PHOTO PRESENCE</span></div>
          <div className="summary-foot"><span className="status-indicator" /> AUTH + CONSENT REQUIRED</div>
        </div>
        <div className="hero-index">01 / 03 <span /> PHOTO INPUT</div>
      </section>

      <section className="upload-section" id="upload">
        <div className="section-heading">
          <div><div className="eyebrow"><span className="eyebrow-dot" /> 01 / PHOTO INPUT</div><h2>Add your photos</h2></div>
          <p className="section-aside">For a more complete read, share one front-facing photo and one profile. Photos are sent for AI processing only after you request a report.</p>
        </div>
        <div className="upload-grid">
          <PhotoSlot title="01 / FRONT" description="Face the camera, relaxed expression" photo={photos.front} onRemove={() => removePhoto('front')} onFile={(file) => addPhoto('front', file)} />
          <PhotoSlot title="02 / PROFILE" description="Turn to the side, eyes forward" photo={photos.side} onRemove={() => removePhoto('side')} onFile={(file) => addPhoto('side', file)} />
          <div className="upload-side-note"><span className="step-number">01—02</span><p>Even, natural light.<br />No filters. No rush.</p><button className="text-link" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}>Photo guide <ArrowRight size={14} /></button></div>
        </div>
        <PhotoResults front={photos.front} side={photos.side} />
        <div className="consent-wrap">
          <label className="consent-row"><input type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} /><span>I am 18 or older and consent to sending these photos to OpenAI for analysis. Photos are not saved by this app.</span></label>
          <div className="upload-footer"><span className="privacy-note"><LockKeyhole size={14} /> Images are processed only when you request analysis</span><button className="button button-outline" onClick={generateReport} disabled={analysisBusy}>{analysisBusy ? <>Analyzing <LoaderCircle className="spin" size={15} /></> : <>Generate my report <ArrowRight size={15} /></>}</button></div>
          {analysisBusy && <p className="integration-note analysis-message" role="status">This usually takes 10 to 30 seconds. Keep this page open.</p>}
          {analysisMessage && <p className="integration-note analysis-message" role="status">{analysisMessage}</p>}
        </div>
      </section>

      <section className="method-section" id="how-it-works">
        <div className="method-top"><div className="eyebrow"><span className="eyebrow-dot" /> 02 / SCORING FRAMEWORK</div><span className="method-caption">MODEL OUTPUT / SUBJECTIVE</span></div>
        <div className="method-grid">
          <h2>Scoring<br />dimensions</h2>
          <article className="method-item"><span>01</span><h3>Three perspectives</h3><p>Harmony, feature definition, and photo presence are considered separately, not flattened into a single verdict.</p></article>
          <article className="method-item"><span>02</span><h3>Useful, not absolute</h3><p>Any score reflects a model's interpretation. It is not an objective measure of beauty, health, or personal value.</p></article>
          <article className="method-item"><span>03</span><h3>Your next steps</h3><p>Every report ends with tips you can control: lighting, expression, grooming, and camera angle.</p></article>
        </div>
      </section>

      {current && <ReportView key={current.id} saved={current} />}
      <SavedReports reports={reports} currentId={current?.id} onOpen={(saved) => { setCurrent(saved); scrollToId('report') }} onDelete={deleteReport} />

      <section className="privacy-section" id="privacy"><div className="privacy-mark"><ShieldCheck size={23} /></div><div><div className="eyebrow"><span className="eyebrow-dot" /> 03 / DATA HANDLING</div><h2>Image processing<br />and privacy</h2></div><p>Photo checks and measurements run on your device. Photos leave it only when you request a report and consent. They are reduced in size, stripped of location data, processed in memory by this app and sent to OpenAI; review OpenAI's current privacy and retention terms.</p><button className="text-link" onClick={handleAccountAction}>{session ? 'Log out' : 'Account access'} <ArrowRight size={14} /></button></section>

      <footer className="footer"><a className="wordmark" href="#top"><ScanFace size={21} strokeWidth={1.8} />FaceScore</a><span>PORTRAIT ANALYSIS / VISION MODEL</span><span>© 2026 FACESCORE</span><a href="#privacy">Data handling</a></footer>

      {account && <AccountModal key={account.mode} initialMode={account.mode} initialMessage={account.message} onClose={closeAccount} />}
    </main>
  )
}

export default App
